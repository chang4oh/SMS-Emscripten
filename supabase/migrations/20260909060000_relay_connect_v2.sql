-- Relay Connect v2: a revocable Connected Apps foundation.
--
-- This is intentionally separate from Relay Connect v1 (the narrow legacy
-- typing bridge). Connected apps may read only the community/channel data a
-- current host or moderator explicitly installs for them. They may also
-- receive a short-lived, polling-safe typing state and opt-in draft text; no
-- key-by-key history is stored. Connected apps cannot write Relay messages.
-- Pairing codes and bearer tokens are SHA-256 digests at rest; raw credentials
-- are returned exactly once by the Edge Function.
--
-- The SQL API returns app-scoped pseudonymous IDs for people, AI users,
-- communities, channels, messages, and installations. It never returns an
-- auth UUID, Relay Unique ID, email address, password, or Supabase key.

-- ---------------------------------------------------------------------------
-- Private credential and installation registry.
-- ---------------------------------------------------------------------------

-- Relay no longer exposes raw typing previews to ordinary community members.
-- Basic typing indicators remain, while unsent text is available only through
-- an explicitly scoped Connected App installation.
update public.rooms
   set typing_preview_enabled = false
 where typing_preview_enabled is distinct from false;

create table if not exists private.relay_connect_installations (
    id uuid primary key default gen_random_uuid(),
    room_id uuid not null references public.rooms(id) on delete cascade,
    installed_by uuid not null references public.profiles(user_id) on delete cascade,
    -- An app label belongs to this installation only. Relay does not claim to
    -- verify third-party publishers, so one community cannot rename or
    -- impersonate a label in another community.
    app_name text not null,
    app_name_key text not null,
    -- Each installation gets its own stable pseudonym namespace.  A trusted
    -- app can correlate data inside one approved installation, but it cannot
    -- use Relay's identifiers to link people across unrelated communities.
    identity_salt uuid not null default gen_random_uuid(),
    -- community = all current visible text channels; channels = an explicit
    -- allow-list in relay_connect_installation_channels.
    access_mode text not null,
    -- The first five scopes are read-only. `typing` permits temporary typing
    -- state delivery; `live_drafts` is an explicit host/mod opt-in for draft
    -- text and is never inferred from any legacy room setting.
    scopes text[] not null default array['status', 'context', 'history', 'messages', 'members']::text[],
    status text not null default 'pending',
    created_at timestamptz not null default now(),
    activated_at timestamptz,
    revoked_at timestamptz,
    last_activity_at timestamptz,
    -- This cursor is installation-local so an external app cannot infer
    -- unrelated Relay traffic from gaps in a platform-wide sequence.
    next_event_cursor bigint not null default 0,
    constraint relay_connect_installations_access_mode_check
        check (access_mode in ('community', 'channels')),
    constraint relay_connect_installations_app_name_length_check
        check (char_length(btrim(app_name)) between 1 and 80),
    constraint relay_connect_installations_app_name_key_length_check
        check (char_length(btrim(app_name_key)) between 1 and 80),
    constraint relay_connect_installations_status_check
        check (status in ('pending', 'active', 'revoked')),
    constraint relay_connect_installations_status_shape_check
        check (
            (status = 'pending' and activated_at is null and revoked_at is null)
            or (status = 'active' and activated_at is not null and revoked_at is null)
            or (status = 'revoked' and revoked_at is not null)
        ),
    constraint relay_connect_installations_scopes_check
        check (
            cardinality(scopes) between 1 and 7
            and scopes <@ array['status', 'context', 'history', 'messages', 'members', 'typing', 'live_drafts']::text[]
        ),
    unique (id, room_id)
);

-- One live installation per local app label/community prevents a duplicate
-- client from silently gaining a second independent credential for the same
-- scope without coupling labels across unrelated communities.
create unique index if not exists relay_connect_installations_one_live_label_room_unique
    on private.relay_connect_installations (room_id, app_name_key)
    where status in ('pending', 'active');

create index if not exists relay_connect_installations_room_status_idx
    on private.relay_connect_installations (room_id, status, created_at desc);

create index if not exists relay_connect_installations_installer_room_idx
    on private.relay_connect_installations (installed_by, room_id)
    where status <> 'revoked';

create table if not exists private.relay_connect_installation_channels (
    installation_id uuid not null,
    room_id uuid not null,
    channel_id uuid not null,
    granted_at timestamptz not null default now(),
    revoked_at timestamptz,
    primary key (installation_id, channel_id),
    constraint relay_connect_installation_channels_installation_room_fk
        foreign key (installation_id, room_id)
        references private.relay_connect_installations (id, room_id)
        on delete cascade,
    constraint relay_connect_installation_channels_room_channel_fk
        foreign key (room_id, channel_id)
        references public.room_channels (room_id, id)
        on delete cascade
);

create index if not exists relay_connect_installation_channels_active_channel_idx
    on private.relay_connect_installation_channels (room_id, channel_id)
    where revoked_at is null;

create table if not exists private.relay_connect_pairings (
    id uuid primary key default gen_random_uuid(),
    installation_id uuid not null references private.relay_connect_installations(id) on delete cascade,
    pairing_hash text not null unique,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null,
    consumed_at timestamptz,
    constraint relay_connect_pairings_hash_check
        check (pairing_hash ~ '^[0-9a-f]{64}$'),
    constraint relay_connect_pairings_expiry_check
        check (expires_at > created_at)
);

create index if not exists relay_connect_pairings_pending_expiry_idx
    on private.relay_connect_pairings (installation_id, expires_at)
    where consumed_at is null;

create table if not exists private.relay_connect_tokens (
    id uuid primary key default gen_random_uuid(),
    installation_id uuid not null references private.relay_connect_installations(id) on delete cascade,
    token_hash text not null unique,
    issued_at timestamptz not null default now(),
    expires_at timestamptz not null,
    revoked_at timestamptz,
    last_used_at timestamptz,
    constraint relay_connect_tokens_hash_check
        check (token_hash ~ '^[0-9a-f]{64}$'),
    constraint relay_connect_tokens_expiry_check
        check (expires_at > issued_at)
);

create index if not exists relay_connect_tokens_active_installation_idx
    on private.relay_connect_tokens (installation_id, issued_at desc)
    where revoked_at is null;

-- A polling-safe, short-retention current-state queue. It deliberately stores
-- no key-by-key history: each actor has one replaceable state per connected
-- installation/channel. The cursor is installation-local and changes on each
-- update so an app can poll incrementally without learning global volume.

create table if not exists private.relay_connect_events (
    installation_id uuid not null references private.relay_connect_installations(id) on delete cascade,
    room_id uuid not null,
    channel_id uuid not null,
    actor_kind text not null,
    actor_id uuid not null,
    typing boolean not null,
    draft_text text,
    event_cursor bigint not null,
    updated_at timestamptz not null default now(),
    expires_at timestamptz not null,
    primary key (installation_id, channel_id, actor_kind, actor_id),
    constraint relay_connect_events_installation_room_fk
        foreign key (installation_id, room_id)
        references private.relay_connect_installations (id, room_id)
        on delete cascade,
    constraint relay_connect_events_room_channel_fk
        foreign key (room_id, channel_id)
        references public.room_channels (room_id, id)
        on delete cascade,
    constraint relay_connect_events_actor_kind_check
        check (actor_kind in ('member', 'ai_user', 'connected_app')),
    constraint relay_connect_events_draft_length_check
        check (draft_text is null or char_length(draft_text) <= 240),
    constraint relay_connect_events_expiry_check
        check (expires_at > updated_at)
);

create index if not exists relay_connect_events_poll_idx
    on private.relay_connect_events (installation_id, event_cursor);

create index if not exists relay_connect_events_expiry_idx
    on private.relay_connect_events (expires_at);

alter table private.relay_connect_installations enable row level security;
alter table private.relay_connect_installation_channels enable row level security;
alter table private.relay_connect_pairings enable row level security;
alter table private.relay_connect_tokens enable row level security;
alter table private.relay_connect_events enable row level security;

revoke all on table private.relay_connect_installations from public, anon, authenticated;
revoke all on table private.relay_connect_installation_channels from public, anon, authenticated;
revoke all on table private.relay_connect_pairings from public, anon, authenticated;
revoke all on table private.relay_connect_tokens from public, anon, authenticated;
revoke all on table private.relay_connect_events from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Internal security helpers. These are never browser RPCs.
-- ---------------------------------------------------------------------------

create or replace function private.relay_connect_external_id(
    p_identity_salt uuid,
    p_prefix text,
    p_source_id uuid
)
returns text
language sql
immutable
security definer
set search_path to pg_catalog, pg_temp
as $$
    select p_prefix || '_' || substr(
        encode(
            extensions.digest(
                p_identity_salt::text || ':' || p_prefix || ':' || p_source_id::text,
                'sha256'
            ),
            'hex'
        ),
        1,
        32
    );
$$;

create or replace function private.revoke_relay_connect_installation(
    p_installation_id uuid,
    p_marker_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    did_revoke boolean;
begin
    update private.relay_connect_installations as installation
       set status = 'revoked',
           revoked_at = coalesce(installation.revoked_at, p_marker_at),
           last_activity_at = greatest(
               coalesce(installation.last_activity_at, '-infinity'::timestamptz),
               p_marker_at
           )
     where installation.id = p_installation_id
       and installation.status <> 'revoked';
    did_revoke := found;

    if did_revoke then
        update private.relay_connect_tokens as token
           set revoked_at = coalesce(token.revoked_at, p_marker_at)
         where token.installation_id = p_installation_id
           and token.revoked_at is null;
    end if;

    return did_revoke;
end;
$$;

create or replace function private.relay_connect_installation_authorized(
    p_installation_id uuid,
    p_marker_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    is_authorized boolean;
begin
    select exists (
        select 1
          from private.relay_connect_installations as installation
          join public.rooms as room
            on room.id = installation.room_id
           and room.room_kind = 'community'
           and room.archived_at is null
           and room.deleted_at is null
           and room.closed_at is null
          join public.room_members as membership
            on membership.room_id = installation.room_id
           and membership.user_id = installation.installed_by
           and membership.left_at is null
           and membership.role in ('owner', 'moderator')
         where installation.id = p_installation_id
           and installation.status in ('pending', 'active')
           and private.is_registered_auth_user(installation.installed_by)
           and not exists (
               select 1
                 from public.room_bans as ban
                where ban.room_id = installation.room_id
                  and ban.user_id = installation.installed_by
                  and ban.revoked_at is null
                  and (ban.expires_at is null or ban.expires_at > p_marker_at)
           )
           and (
               installation.access_mode = 'community'
               and exists (
                   select 1
                     from public.room_channels as channel
                    where channel.room_id = installation.room_id
                      and channel.archived_at is null
                      and channel.is_hidden is false
               )
               or installation.access_mode = 'channels'
               and exists (
                   select 1
                     from private.relay_connect_installation_channels as grant_row
                     join public.room_channels as channel
                       on channel.room_id = grant_row.room_id
                      and channel.id = grant_row.channel_id
                      and channel.archived_at is null
                      and channel.is_hidden is false
                    where grant_row.installation_id = installation.id
                      and grant_row.revoked_at is null
               )
           )
    )
      into is_authorized;

    if not coalesce(is_authorized, false) then
        perform private.revoke_relay_connect_installation(p_installation_id, p_marker_at);
        return false;
    end if;

    return true;
end;
$$;

create or replace function private.relay_connect_resolve_token(
    p_token_hash text,
    p_required_scope text
)
returns table (
    installation_id uuid,
    app_name text,
    identity_salt uuid,
    room_id uuid,
    access_mode text,
    scopes text[],
    installed_by uuid,
    installed_by_display_name text,
    created_at timestamptz,
    activated_at timestamptz,
    last_activity_at timestamptz,
    token_expires_at timestamptz
)
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    token_row private.relay_connect_tokens%rowtype;
    installation_row private.relay_connect_installations%rowtype;
    profile_name text;
    marker_at timestamptz := now();
begin
    if coalesce(p_token_hash, '') !~ '^[0-9a-f]{64}$'
       or coalesce(p_required_scope, '') !~ '^(status|context|history|messages|members|typing|live_drafts)$' then
        return;
    end if;

    -- Polling must stay cheap: this intentionally takes no row lock. A token
    -- is rechecked against its active installation and authority on every
    -- call, while activity writes are coalesced to at most once a minute.
    -- Revocation is authoritative at commit; a request racing that commit can
    -- at most complete one already-authorized read.
    select *
      into token_row
      from private.relay_connect_tokens as token
     where token.token_hash = p_token_hash
       and token.revoked_at is null;
    if not found then
        return;
    end if;

    select *
      into installation_row
     from private.relay_connect_installations as installation
     where installation.id = token_row.installation_id
       and installation.status = 'active';

    if not found
       or token_row.expires_at <= marker_at then
        if found and token_row.expires_at <= marker_at then
            perform private.revoke_relay_connect_installation(installation_row.id, marker_at);
        end if;
        return;
    end if;

    if not private.relay_connect_installation_authorized(installation_row.id, marker_at)
       or not (p_required_scope = any (installation_row.scopes)) then
        return;
    end if;

    select profile.display_name
      into profile_name
      from public.profiles as profile
     where profile.user_id = installation_row.installed_by;

    if profile_name is null then
        perform private.revoke_relay_connect_installation(installation_row.id, marker_at);
        return;
    end if;

    update private.relay_connect_installations as installation
       set last_activity_at = marker_at
     where installation.id = installation_row.id
       and installation.status = 'active'
       and (
           installation.last_activity_at is null
           or installation.last_activity_at < marker_at - interval '1 minute'
       );

    update private.relay_connect_tokens as token
       set last_used_at = marker_at
     where token.id = token_row.id
       and token.revoked_at is null
       and token.expires_at > marker_at
       and (
           token.last_used_at is null
           or token.last_used_at < marker_at - interval '1 minute'
       );

    return query
    select
        installation_row.id,
        installation_row.app_name,
        installation_row.identity_salt,
        installation_row.room_id,
        installation_row.access_mode,
        installation_row.scopes,
        installation_row.installed_by,
        profile_name,
        installation_row.created_at,
        installation_row.activated_at,
        marker_at,
        token_row.expires_at;
end;
$$;

create or replace function private.relay_connect_channel_for_installation(
    p_installation_id uuid,
    p_identity_salt uuid,
    p_channel_external_id text
)
returns table (
    channel_id uuid,
    channel_name text
)
language sql
stable
security definer
set search_path to pg_catalog, pg_temp
as $$
    select
        channel.id,
        channel.name
      from private.relay_connect_installations as installation
      join public.room_channels as channel
        on channel.room_id = installation.room_id
       and channel.archived_at is null
       and channel.is_hidden is false
     where installation.id = p_installation_id
       and private.relay_connect_external_id(p_identity_salt, 'rch', channel.id) = p_channel_external_id
       and (
           installation.access_mode = 'community'
           or exists (
               select 1
                 from private.relay_connect_installation_channels as grant_row
                where grant_row.installation_id = installation.id
                  and grant_row.room_id = channel.room_id
                  and grant_row.channel_id = channel.id
                  and grant_row.revoked_at is null
           )
       );
$$;

-- ---------------------------------------------------------------------------
-- Service-role management API used by the signed Relay website.
-- ---------------------------------------------------------------------------

create or replace function public.create_relay_connect_installation(
    p_actor_id uuid,
    p_room_id uuid,
    p_app_name text,
    p_access_mode text,
    p_channel_ids uuid[],
    p_scopes text[],
    p_pairing_hash text
)
returns table (
    installation_id uuid,
    app_name text,
    access_mode text,
    scopes text[],
    pairing_expires_at timestamptz
)
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    normalized_app_name text := btrim(regexp_replace(coalesce(p_app_name, ''), '\s+', ' ', 'g'));
    normalized_app_key text;
    requested_scopes text[] := coalesce(
        p_scopes,
        array['status', 'context', 'history', 'messages', 'members']::text[]
    );
    requested_channels uuid[] := coalesce(p_channel_ids, array[]::uuid[]);
    new_installation_id uuid;
    expired_installation record;
    marker_at timestamptz := now();
begin
    if not private.is_registered_auth_user(p_actor_id) then
        raise exception 'A registered Relay account is required.';
    end if;
    if coalesce(p_pairing_hash, '') !~ '^[0-9a-f]{64}$' then
        raise exception 'The pairing code is invalid.';
    end if;
    if char_length(normalized_app_name) not between 1 and 80 then
        raise exception 'App name must be between 1 and 80 characters.';
    end if;
    if p_access_mode not in ('community', 'channels') then
        raise exception 'Choose a community or selected-channel connection.';
    end if;
    if cardinality(requested_scopes) not between 1 and 7
       or not (requested_scopes <@ array['status', 'context', 'history', 'messages', 'members', 'typing', 'live_drafts']::text[]) then
        raise exception 'The requested Relay Connect scopes are invalid.';
    end if;
    if 'live_drafts' = any (requested_scopes)
       and not ('typing' = any (requested_scopes)) then
        raise exception 'Live drafts require the typing scope.';
    end if;
    if exists (
        select 1
          from unnest(requested_scopes) as requested(scope)
         group by requested.scope
        having count(*) > 1
    ) then
        raise exception 'Choose each Relay Connect permission only once.';
    end if;
    if cardinality(requested_channels) > 25 then
        raise exception 'Choose at most 25 channels for one connection.';
    end if;
    if exists (
        select 1
          from unnest(requested_channels) as requested(channel_id)
         group by requested.channel_id
        having count(*) > 1
    ) then
        raise exception 'Choose each channel only once.';
    end if;
    if p_access_mode = 'community' and cardinality(requested_channels) <> 0 then
        raise exception 'A community connection cannot include a channel allow-list.';
    end if;
    if p_access_mode = 'channels' and cardinality(requested_channels) = 0 then
        raise exception 'Choose at least one channel for this connection.';
    end if;

    -- Serializes live-installation limits and keeps the local app-label
    -- invariant clear for this community.
    perform pg_advisory_xact_lock(hashtextextended(p_room_id::text, 927011));

    -- Do not make a host wait for the once-per-minute maintenance job before
    -- re-pairing an expired install in this same community.
    for expired_installation in
        select installation.id
          from private.relay_connect_installations as installation
         where installation.room_id = p_room_id
           and (
               (
                   installation.status = 'pending'
                   and not exists (
                       select 1
                         from private.relay_connect_pairings as pairing
                        where pairing.installation_id = installation.id
                          and pairing.consumed_at is null
                          and pairing.expires_at > marker_at
                   )
               )
               or (
                   installation.status = 'active'
                   and not exists (
                       select 1
                         from private.relay_connect_tokens as token
                        where token.installation_id = installation.id
                          and token.revoked_at is null
                          and token.expires_at > marker_at
                   )
               )
           )
    loop
        perform private.revoke_relay_connect_installation(expired_installation.id, marker_at);
    end loop;

    if not exists (
        select 1
          from public.rooms as room
          join public.room_members as membership
            on membership.room_id = room.id
           and membership.user_id = p_actor_id
           and membership.left_at is null
           and membership.role in ('owner', 'moderator')
         where room.id = p_room_id
           and room.room_kind = 'community'
           and room.archived_at is null
           and room.deleted_at is null
           and room.closed_at is null
           and not exists (
               select 1
                 from public.room_bans as ban
                where ban.room_id = room.id
                  and ban.user_id = p_actor_id
                  and ban.revoked_at is null
                  and (ban.expires_at is null or ban.expires_at > marker_at)
           )
    ) then
        raise exception 'Only an active community host or moderator can connect an app.';
    end if;

    if p_access_mode = 'channels' and (
        select count(*)
          from public.room_channels as channel
         where channel.room_id = p_room_id
           and channel.id = any (requested_channels)
           and channel.archived_at is null
           and channel.is_hidden is false
    ) <> cardinality(requested_channels) then
        raise exception 'Choose active visible channels in this community.';
    end if;

    if p_access_mode = 'community' and not exists (
        select 1
          from public.room_channels as channel
         where channel.room_id = p_room_id
           and channel.archived_at is null
           and channel.is_hidden is false
    ) then
        raise exception 'This community has no active visible text channel to connect.';
    end if;

    if (
        select count(*)
          from private.relay_connect_installations as installation
         where installation.room_id = p_room_id
           and installation.status in ('pending', 'active')
    ) >= 12 then
        raise exception 'Revoke an existing app connection before adding another.';
    end if;

    normalized_app_key := lower(normalized_app_name);
    if exists (
        select 1
          from private.relay_connect_installations as installation
         where installation.room_id = p_room_id
           and installation.app_name_key = normalized_app_key
           and installation.status in ('pending', 'active')
    ) then
        raise exception 'That app is already connected to this community.';
    end if;

    insert into private.relay_connect_installations (
        room_id,
        installed_by,
        app_name,
        app_name_key,
        access_mode,
        scopes
    )
    values (
        p_room_id,
        p_actor_id,
        normalized_app_name,
        normalized_app_key,
        p_access_mode,
        requested_scopes
    )
    returning id into new_installation_id;

    if p_access_mode = 'channels' then
        insert into private.relay_connect_installation_channels (
            installation_id,
            room_id,
            channel_id
        )
        select
            new_installation_id,
            p_room_id,
            requested.channel_id
          from unnest(requested_channels) as requested(channel_id);
    end if;

    insert into private.relay_connect_pairings (
        installation_id,
        pairing_hash,
        expires_at
    )
    values (
        new_installation_id,
        p_pairing_hash,
        marker_at + interval '10 minutes'
    );

    return query
    select
        new_installation_id,
        normalized_app_name,
        p_access_mode,
        requested_scopes,
        marker_at + interval '10 minutes';
end;
$$;

create or replace function public.list_relay_connect_installations(
    p_actor_id uuid,
    p_room_id uuid
)
returns table (
    installation_id uuid,
    app_name text,
    access_mode text,
    scopes text[],
    status text,
    channel_count integer,
    channel_ids uuid[],
    created_at timestamptz,
    activated_at timestamptz,
    last_activity_at timestamptz,
    pairing_expires_at timestamptz,
    revoked_at timestamptz
)
language plpgsql
stable
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    is_manager boolean := false;
begin
    if not private.is_registered_auth_user(p_actor_id) then
        raise exception 'A registered Relay account is required.';
    end if;
    if not exists (
        select 1
          from public.room_members as membership
          join public.rooms as room
            on room.id = membership.room_id
         where membership.room_id = p_room_id
           and membership.user_id = p_actor_id
           and membership.left_at is null
           and room.room_kind = 'community'
    ) then
        raise exception 'Join this community before viewing Connected Apps.';
    end if;

    select exists (
        select 1
          from public.room_members as membership
         where membership.room_id = p_room_id
           and membership.user_id = p_actor_id
           and membership.left_at is null
           and membership.role in ('owner', 'moderator')
    ) into is_manager;

    return query
    select
        installation.id,
        installation.app_name,
        installation.access_mode,
        installation.scopes,
        installation.status,
        case
            when installation.access_mode = 'community' then (
                select count(*)::integer
                  from public.room_channels as channel
                 where channel.room_id = installation.room_id
                   and channel.archived_at is null
                   and channel.is_hidden is false
            )
            else (
                select count(*)::integer
                  from private.relay_connect_installation_channels as grant_row
                  join public.room_channels as channel
                    on channel.room_id = grant_row.room_id
                   and channel.id = grant_row.channel_id
                   and channel.archived_at is null
                   and channel.is_hidden is false
                 where grant_row.installation_id = installation.id
                   and grant_row.revoked_at is null
            )
        end,
        case
            when installation.access_mode = 'community' then (
                select coalesce(array_agg(channel.id order by channel.position, channel.id), array[]::uuid[])
                  from public.room_channels as channel
                 where channel.room_id = installation.room_id
                   and channel.archived_at is null
                   and channel.is_hidden is false
            )
            else (
                select coalesce(array_agg(grant_row.channel_id order by grant_row.channel_id), array[]::uuid[])
                  from private.relay_connect_installation_channels as grant_row
                  join public.room_channels as channel
                    on channel.room_id = grant_row.room_id
                   and channel.id = grant_row.channel_id
                   and channel.archived_at is null
                   and channel.is_hidden is false
                 where grant_row.installation_id = installation.id
                   and grant_row.revoked_at is null
            )
        end,
        installation.created_at,
        installation.activated_at,
        installation.last_activity_at,
        case when is_manager then pairing.expires_at else null end,
        installation.revoked_at
      from private.relay_connect_installations as installation
      left join lateral (
          select candidate.expires_at
            from private.relay_connect_pairings as candidate
           where candidate.installation_id = installation.id
             and candidate.consumed_at is null
           order by candidate.created_at desc
           limit 1
      ) as pairing on true
     where installation.room_id = p_room_id
       -- Everyone in the community can see an active connection. Pending
       -- pairing state and revoked history remain manager-only so members
       -- never receive a pairing lifecycle they cannot act on.
       and (is_manager or installation.status = 'active')
     order by
        case installation.status when 'active' then 0 when 'pending' then 1 else 2 end,
        installation.created_at desc;
end;
$$;

create or replace function public.revoke_relay_connect_installation(
    p_actor_id uuid,
    p_installation_id uuid
)
returns boolean
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    installation_row private.relay_connect_installations%rowtype;
begin
    if not private.is_registered_auth_user(p_actor_id) then
        raise exception 'A registered Relay account is required.';
    end if;

    select *
      into installation_row
      from private.relay_connect_installations as installation
     where installation.id = p_installation_id
     for update;

    if not found then
        return false;
    end if;
    if not exists (
        select 1
          from public.room_members as membership
          join public.rooms as room
            on room.id = membership.room_id
         where membership.room_id = installation_row.room_id
           and membership.user_id = p_actor_id
           and membership.left_at is null
           and membership.role in ('owner', 'moderator')
           and room.room_kind = 'community'
    ) then
        raise exception 'Only a community host or moderator can disconnect this app.';
    end if;

    return private.revoke_relay_connect_installation(p_installation_id, now());
end;
$$;

-- ---------------------------------------------------------------------------
-- Service-role bearer-token API used by the external connected app.
-- ---------------------------------------------------------------------------

create or replace function public.exchange_relay_connect_pairing(
    p_pairing_hash text,
    p_token_hash text
)
returns table (
    connection_id text,
    app_name text,
    access_mode text,
    scopes text[],
    activated_at timestamptz,
    token_expires_at timestamptz
)
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    pairing_row private.relay_connect_pairings%rowtype;
    installation_row private.relay_connect_installations%rowtype;
    marker_at timestamptz := now();
begin
    if coalesce(p_pairing_hash, '') !~ '^[0-9a-f]{64}$'
       or coalesce(p_token_hash, '') !~ '^[0-9a-f]{64}$' then
        return;
    end if;

    select *
      into pairing_row
      from private.relay_connect_pairings as pairing
     where pairing.pairing_hash = p_pairing_hash
       and pairing.consumed_at is null
     for update;

    if not found then
        return;
    end if;

    select *
      into installation_row
      from private.relay_connect_installations as installation
     where installation.id = pairing_row.installation_id
       and installation.status = 'pending'
     for update;

    if not found then
        return;
    end if;

    if pairing_row.expires_at <= marker_at then
        perform private.revoke_relay_connect_installation(installation_row.id, marker_at);
        return;
    end if;

    if not private.relay_connect_installation_authorized(installation_row.id, marker_at) then
        return;
    end if;

    update private.relay_connect_pairings as pairing
       set consumed_at = marker_at
     where pairing.id = pairing_row.id
       and pairing.consumed_at is null;

    -- Pairing rotates the single app credential for this installation.
    update private.relay_connect_tokens as token
       set revoked_at = coalesce(token.revoked_at, marker_at)
     where token.installation_id = installation_row.id
       and token.revoked_at is null;

    insert into private.relay_connect_tokens (
        installation_id,
        token_hash,
        expires_at
    )
    values (
        installation_row.id,
        p_token_hash,
        marker_at + interval '90 days'
    );

    update private.relay_connect_installations as installation
       set status = 'active',
           activated_at = marker_at,
           last_activity_at = marker_at
     where installation.id = installation_row.id
       and installation.status = 'pending';

    return query
    select
        private.relay_connect_external_id(installation_row.identity_salt, 'rci', installation_row.id),
        installation_row.app_name,
        installation_row.access_mode,
        installation_row.scopes,
        marker_at,
        marker_at + interval '90 days';
end;
$$;

create or replace function public.relay_connect_read_status(
    p_token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    connection_row record;
    community_name text;
    marker_at timestamptz := now();
begin
    select *
      into connection_row
      from private.relay_connect_resolve_token(p_token_hash, 'status');
    if not found then
        return null;
    end if;

    select room.name
      into community_name
      from public.rooms as room
     where room.id = connection_row.room_id;

    return jsonb_build_object(
        'connection', jsonb_build_object(
            'id', private.relay_connect_external_id(connection_row.identity_salt, 'rci', connection_row.installation_id),
            'status', 'active',
            'connected_at', connection_row.activated_at,
            'connected_for_seconds', greatest(
                0,
                floor(extract(epoch from marker_at - connection_row.activated_at))::bigint
            ),
            'last_activity_at', connection_row.last_activity_at,
            'token_expires_at', connection_row.token_expires_at,
            'access_mode', connection_row.access_mode,
            'scopes', connection_row.scopes
        ),
        'app', jsonb_build_object('name', connection_row.app_name),
        'community', jsonb_build_object(
            'id', private.relay_connect_external_id(connection_row.identity_salt, 'rcc', connection_row.room_id),
            'name', community_name
        ),
        'connected_by', jsonb_build_object(
            'id', case
                when 'members' = any (connection_row.scopes)
                    then private.relay_connect_external_id(connection_row.identity_salt, 'rcu', connection_row.installed_by)
                else null
            end,
            'display_name', case
                when 'members' = any (connection_row.scopes)
                    then connection_row.installed_by_display_name
                else null
            end
        )
    );
end;
$$;

create or replace function public.relay_connect_read_context(
    p_token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    connection_row record;
    community_name text;
    channels_json jsonb;
begin
    select *
      into connection_row
      from private.relay_connect_resolve_token(p_token_hash, 'context');
    if not found then
        return null;
    end if;

    select room.name
      into community_name
      from public.rooms as room
     where room.id = connection_row.room_id;

    select coalesce(
        jsonb_agg(
            jsonb_build_object(
                'id', private.relay_connect_external_id(connection_row.identity_salt, 'rch', channel.id),
                'name', channel.name,
                'position', channel.position,
                'is_default', channel.is_default
            )
            order by channel.position, channel.created_at, channel.id
        ),
        '[]'::jsonb
    )
      into channels_json
      from public.room_channels as channel
     where channel.room_id = connection_row.room_id
       and channel.archived_at is null
       and channel.is_hidden is false
       and (
           connection_row.access_mode = 'community'
           or exists (
               select 1
                 from private.relay_connect_installation_channels as grant_row
                where grant_row.installation_id = connection_row.installation_id
                  and grant_row.room_id = channel.room_id
                  and grant_row.channel_id = channel.id
                  and grant_row.revoked_at is null
           )
       );

    return jsonb_build_object(
        'connection', jsonb_build_object(
            'id', private.relay_connect_external_id(connection_row.identity_salt, 'rci', connection_row.installation_id),
            'status', 'active',
            'access_mode', connection_row.access_mode,
            'scopes', connection_row.scopes,
            'connected_at', connection_row.activated_at,
            'last_activity_at', connection_row.last_activity_at
        ),
        'community', jsonb_build_object(
            'id', private.relay_connect_external_id(connection_row.identity_salt, 'rcc', connection_row.room_id),
            'name', community_name
        ),
        'channels', channels_json
    );
end;
$$;

drop function if exists public.relay_connect_read_history(text, text, timestamptz, integer);

create function public.relay_connect_read_history(
    p_token_hash text,
    p_channel_external_id text,
    p_before timestamptz,
    p_before_message_external_id text,
    p_limit integer
)
returns jsonb
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    connection_row record;
    channel_row record;
    community_name text;
    page_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
    messages_json jsonb;
    next_before jsonb;
begin
    if (p_before is null) <> (p_before_message_external_id is null)
       or (
           p_before_message_external_id is not null
           and p_before_message_external_id !~ '^rcm_[0-9a-f]{32}$'
       ) then
        return null;
    end if;

    select *
      into connection_row
      from private.relay_connect_resolve_token(p_token_hash, 'history');
    if not found then
        return null;
    end if;

    select *
      into channel_row
      from private.relay_connect_channel_for_installation(
          connection_row.installation_id,
          connection_row.identity_salt,
          p_channel_external_id
      );
    if not found then
        return null;
    end if;

    select room.name
      into community_name
      from public.rooms as room
     where room.id = connection_row.room_id;

    with page as (
        select
            message.id,
            message.sender_id,
            message.body,
            message.author_display_name,
            message.author_color_key,
            message.message_kind,
            message.ai_user_id,
            message.reply_to_message_id,
            message.ai_provider,
            message.ai_model,
            message.created_at,
            message.edited_at,
            private.relay_connect_external_id(connection_row.identity_salt, 'rcm', message.id) as external_id
          from public.messages as message
         where message.room_id = connection_row.room_id
           and message.channel_id = channel_row.channel_id
           and message.deleted_at is null
           and (
               p_before is null
               or message.created_at < p_before
               or (
                   message.created_at = p_before
                   and private.relay_connect_external_id(connection_row.identity_salt, 'rcm', message.id) < p_before_message_external_id
               )
           )
         order by message.created_at desc, private.relay_connect_external_id(connection_row.identity_salt, 'rcm', message.id) desc
         limit page_limit
    )
    select
        coalesce(
            jsonb_agg(
                jsonb_build_object(
                    'id', page.external_id,
                    'community_id', private.relay_connect_external_id(connection_row.identity_salt, 'rcc', connection_row.room_id),
                    'channel_id', private.relay_connect_external_id(connection_row.identity_salt, 'rch', channel_row.channel_id),
                    'author', case
                        when page.ai_user_id is not null then jsonb_build_object(
                            'id', private.relay_connect_external_id(connection_row.identity_salt, 'rcai', page.ai_user_id),
                            'kind', 'ai_user',
                            'display_name', case when 'members' = any (connection_row.scopes) then page.author_display_name else 'AI user' end
                        )
                        when page.sender_id is not null then jsonb_build_object(
                            'id', private.relay_connect_external_id(connection_row.identity_salt, 'rcu', page.sender_id),
                            'kind', 'member',
                            'display_name', case when 'members' = any (connection_row.scopes) then page.author_display_name else 'Member' end
                        )
                        else jsonb_build_object(
                            'id', null,
                            'kind', 'unknown',
                            'display_name', 'Unknown'
                        )
                    end,
                    'body', page.body,
                    'message_kind', page.message_kind,
                    'author_color', page.author_color_key,
                    'reply_to_message_id', case
                        when page.reply_to_message_id is null then null
                        else private.relay_connect_external_id(connection_row.identity_salt, 'rcm', page.reply_to_message_id)
                    end,
                    'ai_provenance', case
                        when page.message_kind = 'ai_user'
                             and page.ai_provider is not null
                             and page.ai_model is not null
                            then jsonb_build_object('provider', page.ai_provider, 'model', page.ai_model)
                        else null
                    end,
                    'created_at', page.created_at,
                    'edited_at', page.edited_at
                )
                order by page.created_at asc, page.external_id asc
            ),
            '[]'::jsonb
        ),
        (
            select jsonb_build_object(
                'timestamp', cursor_row.created_at,
                'message_id', cursor_row.external_id
            )
            from (
                select candidate.created_at, candidate.external_id
                  from page as candidate
                 order by candidate.created_at asc, candidate.external_id asc
                 limit 1
            ) as cursor_row
        )
      into messages_json, next_before
      from page;

    return jsonb_build_object(
        'community', jsonb_build_object(
            'id', private.relay_connect_external_id(connection_row.identity_salt, 'rcc', connection_row.room_id),
            'name', community_name
        ),
        'channel', jsonb_build_object(
            'id', private.relay_connect_external_id(connection_row.identity_salt, 'rch', channel_row.channel_id),
            'name', channel_row.channel_name
        ),
        'messages', messages_json,
        'next_before', next_before
    );
end;
$$;

drop function if exists public.relay_connect_read_messages(text, text, timestamptz, integer);

create function public.relay_connect_read_messages(
    p_token_hash text,
    p_channel_external_id text,
    p_after timestamptz,
    p_after_message_external_id text,
    p_limit integer
)
returns jsonb
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    connection_row record;
    channel_row record;
    community_name text;
    page_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
    messages_json jsonb;
    next_after jsonb;
begin
    if (p_after is null) <> (p_after_message_external_id is null)
       or (
           p_after_message_external_id is not null
           and p_after_message_external_id !~ '^rcm_[0-9a-f]{32}$'
       ) then
        return null;
    end if;

    select *
      into connection_row
      from private.relay_connect_resolve_token(p_token_hash, 'messages');
    if not found then
        return null;
    end if;

    select *
      into channel_row
      from private.relay_connect_channel_for_installation(
          connection_row.installation_id,
          connection_row.identity_salt,
          p_channel_external_id
      );
    if not found then
        return null;
    end if;

    select room.name
      into community_name
      from public.rooms as room
     where room.id = connection_row.room_id;

    with page as (
        select
            message.id,
            message.sender_id,
            event.body,
            event.author_display_name,
            event.author_color_key,
            event.message_kind,
            event.ai_user_id,
            event.reply_to_message_id,
            event.ai_provider,
            event.ai_model,
            event.created_at,
            event.edited_at,
            event.deleted_at,
            coalesce(event.deleted_at, event.edited_at, event.created_at) as mutation_at,
            private.relay_connect_external_id(connection_row.identity_salt, 'rcm', message.id) as external_id
          from public.channel_message_events as event
          join public.messages as message
            on message.id = event.id
           and message.room_id = event.room_id
           and message.channel_id = event.channel_id
         where event.room_id = connection_row.room_id
           and event.channel_id = channel_row.channel_id
           and (
               p_after is null
               or coalesce(event.deleted_at, event.edited_at, event.created_at) > p_after
               or (
                   coalesce(event.deleted_at, event.edited_at, event.created_at) = p_after
                   and private.relay_connect_external_id(connection_row.identity_salt, 'rcm', message.id) > p_after_message_external_id
               )
           )
         order by
            coalesce(event.deleted_at, event.edited_at, event.created_at) asc,
            private.relay_connect_external_id(connection_row.identity_salt, 'rcm', message.id) asc
         limit page_limit
    )
    select
        coalesce(
            jsonb_agg(
                jsonb_build_object(
                    'id', page.external_id,
                    'community_id', private.relay_connect_external_id(connection_row.identity_salt, 'rcc', connection_row.room_id),
                    'channel_id', private.relay_connect_external_id(connection_row.identity_salt, 'rch', channel_row.channel_id),
                    'author', case
                        when page.ai_user_id is not null then jsonb_build_object(
                            'id', private.relay_connect_external_id(connection_row.identity_salt, 'rcai', page.ai_user_id),
                            'kind', 'ai_user',
                            'display_name', case when 'members' = any (connection_row.scopes) then page.author_display_name else 'AI user' end
                        )
                        when page.sender_id is not null then jsonb_build_object(
                            'id', private.relay_connect_external_id(connection_row.identity_salt, 'rcu', page.sender_id),
                            'kind', 'member',
                            'display_name', case when 'members' = any (connection_row.scopes) then page.author_display_name else 'Member' end
                        )
                        else jsonb_build_object(
                            'id', null,
                            'kind', 'unknown',
                            'display_name', 'Unknown'
                        )
                    end,
                    'body', page.body,
                    'message_kind', page.message_kind,
                    'author_color', page.author_color_key,
                    'reply_to_message_id', case
                        when page.reply_to_message_id is null then null
                        else private.relay_connect_external_id(connection_row.identity_salt, 'rcm', page.reply_to_message_id)
                    end,
                    'ai_provenance', case
                        when page.message_kind = 'ai_user'
                             and page.ai_provider is not null
                             and page.ai_model is not null
                            then jsonb_build_object('provider', page.ai_provider, 'model', page.ai_model)
                        else null
                    end,
                    'created_at', page.created_at,
                    'edited_at', page.edited_at,
                    'deleted_at', page.deleted_at,
                    'mutation_at', page.mutation_at
                )
                order by page.mutation_at asc, page.external_id asc
            ),
            '[]'::jsonb
        ),
        (
            select jsonb_build_object(
                'timestamp', cursor_row.mutation_at,
                'message_id', cursor_row.external_id
            )
            from (
                select candidate.mutation_at, candidate.external_id
                  from page as candidate
                 order by candidate.mutation_at desc, candidate.external_id desc
                 limit 1
            ) as cursor_row
        )
      into messages_json, next_after
      from page;

    return jsonb_build_object(
        'community', jsonb_build_object(
            'id', private.relay_connect_external_id(connection_row.identity_salt, 'rcc', connection_row.room_id),
            'name', community_name
        ),
        'channel', jsonb_build_object(
            'id', private.relay_connect_external_id(connection_row.identity_salt, 'rch', channel_row.channel_id),
            'name', channel_row.channel_name
        ),
        'messages', messages_json,
        'next_after', next_after
    );
end;
$$;

create or replace function public.relay_connect_read_members(
    p_token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    connection_row record;
    community_name text;
    members_json jsonb;
begin
    select *
      into connection_row
      from private.relay_connect_resolve_token(p_token_hash, 'members');
    if not found then
        return null;
    end if;

    select room.name
      into community_name
      from public.rooms as room
     where room.id = connection_row.room_id;

    select coalesce(
        jsonb_agg(
            jsonb_build_object(
                'id', private.relay_connect_external_id(connection_row.identity_salt, 'rcu', profile.user_id),
                'display_name', profile.display_name,
                'role', membership.role,
                'joined_at', membership.joined_at
            )
            order by lower(profile.display_name), profile.user_id
        ),
        '[]'::jsonb
    )
      into members_json
      from public.room_members as membership
      join public.profiles as profile
        on profile.user_id = membership.user_id
     where membership.room_id = connection_row.room_id
       and membership.left_at is null;

    return jsonb_build_object(
        'community', jsonb_build_object(
            'id', private.relay_connect_external_id(connection_row.identity_salt, 'rcc', connection_row.room_id),
            'name', community_name
        ),
        'members', members_json
    );
end;
$$;

-- ---------------------------------------------------------------------------
-- Ephemeral Connected App typing and draft-event bridge.
--
-- These helpers never expose a raw Relay ID.  They keep only a replaceable
-- state per actor/install/channel, throttle starts to four per second, and
-- expire quickly.  An app gets draft text only when its host/mod explicitly
-- granted both typing and live_drafts.
-- ---------------------------------------------------------------------------

create or replace function private.relay_connect_emit_typing_state(
    p_actor_kind text,
    p_actor_id uuid,
    p_room_id uuid,
    p_channel_id uuid,
    p_typing boolean,
    p_draft_text text
)
returns integer
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    marker_at timestamptz := now();
    normalized_draft text := case
        when coalesce(p_typing, false) then left(
            btrim(regexp_replace(coalesce(p_draft_text, ''), '\s+', ' ', 'g')),
            240
        )
        else null
    end;
    emitted_count integer := 0;
begin
    if p_actor_kind not in ('member', 'ai_user', 'connected_app')
       or p_actor_id is null
       or p_room_id is null
       or p_channel_id is null then
        return 0;
    end if;

    -- A true state is coalesced before it reaches every installed app. Stops
    -- are never coalesced so a stale indicator is cleared promptly.
    if coalesce(p_typing, false) and exists (
        select 1
          from private.relay_connect_events as event_row
         where event_row.room_id = p_room_id
           and event_row.channel_id = p_channel_id
           and event_row.actor_kind = p_actor_kind
           and event_row.actor_id = p_actor_id
           and event_row.typing is true
           and event_row.updated_at > marker_at - interval '250 milliseconds'
    ) then
        return 0;
    end if;

    with eligible_installations as (
        select installation.id, installation.scopes
          from private.relay_connect_installations as installation
         where installation.room_id = p_room_id
           and installation.status = 'active'
           and 'typing' = any (installation.scopes)
           and private.relay_connect_installation_authorized(installation.id, marker_at)
           and (
               installation.access_mode = 'community'
               or exists (
                   select 1
                     from private.relay_connect_installation_channels as grant_row
                    where grant_row.installation_id = installation.id
                      and grant_row.room_id = p_room_id
                      and grant_row.channel_id = p_channel_id
                      and grant_row.revoked_at is null
               )
           )
    ),
    allocated as (
        update private.relay_connect_installations as installation
           set next_event_cursor = installation.next_event_cursor + 1
          from eligible_installations as eligible
         where installation.id = eligible.id
           and installation.status = 'active'
        returning installation.id, installation.next_event_cursor as event_cursor
    ),
    emitted as (
        insert into private.relay_connect_events (
            installation_id,
            room_id,
            channel_id,
            actor_kind,
            actor_id,
            typing,
            draft_text,
            event_cursor,
            updated_at,
            expires_at
        )
        select
            installation.id,
            p_room_id,
            p_channel_id,
            p_actor_kind,
            p_actor_id,
            coalesce(p_typing, false),
            case
                when coalesce(p_typing, false)
                     and 'live_drafts' = any (eligible.scopes)
                     and normalized_draft <> '' then normalized_draft
                else null
            end,
            installation.event_cursor,
            marker_at,
            marker_at + case
                when coalesce(p_typing, false) then interval '2 seconds'
                else interval '15 seconds'
            end
          from allocated as installation
          join eligible_installations as eligible
            on eligible.id = installation.id
        on conflict (installation_id, channel_id, actor_kind, actor_id)
        do update set
            typing = excluded.typing,
            draft_text = excluded.draft_text,
            event_cursor = excluded.event_cursor,
            updated_at = marker_at,
            expires_at = excluded.expires_at
        returning 1
    )
    select count(*)::integer into emitted_count from emitted;

    return emitted_count;
end;
$$;

create or replace function public.relay_connect_publish_member_typing(
    p_member_id uuid,
    p_room_id uuid,
    p_channel_id uuid,
    p_typing boolean,
    p_draft_text text default null
)
returns integer
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    is_current_member boolean := false;
begin
    if p_member_id is null
       or p_room_id is null
       or p_channel_id is null
       or not private.is_registered_auth_user(p_member_id) then
        return 0;
    end if;

    select exists (
        select 1
          from public.profiles as profile
          join public.room_members as membership
            on membership.user_id = profile.user_id
           and membership.room_id = p_room_id
           and membership.left_at is null
          join public.rooms as room
            on room.id = membership.room_id
           and room.room_kind = 'community'
           and room.archived_at is null
           and room.deleted_at is null
           and room.closed_at is null
          join public.room_channels as channel
            on channel.room_id = room.id
           and channel.id = p_channel_id
           and channel.archived_at is null
           and channel.is_hidden is false
         where profile.user_id = p_member_id
           and profile.account_kind = 'registered'
           and not exists (
               select 1
                 from public.room_bans as ban
                where ban.room_id = room.id
                  and ban.user_id = p_member_id
                  and ban.revoked_at is null
                  and (ban.expires_at is null or ban.expires_at > now())
           )
    ) into is_current_member;

    if not is_current_member then
        return 0;
    end if;

    return private.relay_connect_emit_typing_state(
        'member',
        p_member_id,
        p_room_id,
        p_channel_id,
        coalesce(p_typing, false),
        p_draft_text
    );
end;
$$;

create or replace function public.relay_connect_publish_ai_typing(
    p_ai_user_id uuid,
    p_room_id uuid,
    p_channel_id uuid,
    p_typing boolean
)
returns integer
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    is_current_ai_user boolean := false;
begin
    if p_ai_user_id is null or p_room_id is null or p_channel_id is null then
        return 0;
    end if;

    select exists (
        select 1
          from public.room_ai_users as ai_user
          join public.rooms as room
            on room.id = ai_user.room_id
           and room.room_kind = 'community'
           and room.ai_user_enabled is true
           and room.archived_at is null
           and room.deleted_at is null
           and room.closed_at is null
          join public.room_channels as channel
            on channel.room_id = room.id
           and channel.id = p_channel_id
           and channel.archived_at is null
           and channel.is_hidden is false
         where ai_user.id = p_ai_user_id
           and ai_user.room_id = p_room_id
           and ai_user.enabled is true
    ) into is_current_ai_user;

    if not is_current_ai_user then
        return 0;
    end if;

    return private.relay_connect_emit_typing_state(
        'ai_user',
        p_ai_user_id,
        p_room_id,
        p_channel_id,
        coalesce(p_typing, false),
        null
    );
end;
$$;

create or replace function public.relay_connect_claim_app_typing(
    p_token_hash text,
    p_channel_external_id text,
    p_typing boolean,
    p_draft_text text default null
)
returns table (
    room_id uuid,
    channel_id uuid,
    actor_external_id text,
    app_name text,
    accepted boolean
)
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    connection_row record;
    channel_row record;
    emitted_count integer := 0;
begin
    select *
      into connection_row
      from private.relay_connect_resolve_token(p_token_hash, 'typing');
    if not found then
        return;
    end if;

    select *
      into channel_row
      from private.relay_connect_channel_for_installation(
          connection_row.installation_id,
          connection_row.identity_salt,
          p_channel_external_id
      );
    if not found then
        return;
    end if;

    emitted_count := private.relay_connect_emit_typing_state(
        'connected_app',
        connection_row.installation_id,
        connection_row.room_id,
        channel_row.channel_id,
        coalesce(p_typing, false),
        case
            when 'live_drafts' = any (connection_row.scopes) then p_draft_text
            else null
        end
    );

    return query
    select
        connection_row.room_id,
        channel_row.channel_id,
        private.relay_connect_external_id(connection_row.identity_salt, 'rci', connection_row.installation_id),
        connection_row.app_name,
        emitted_count > 0;
end;
$$;

create or replace function public.relay_connect_read_events(
    p_token_hash text,
    p_after_cursor bigint default 0,
    p_limit integer default 50
)
returns jsonb
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    connection_row record;
    page_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
    marker_at timestamptz := now();
    events_json jsonb;
    next_after bigint;
begin
    select *
      into connection_row
      from private.relay_connect_resolve_token(p_token_hash, 'typing');
    if not found then
        return null;
    end if;

    with page as (
        select event_row.*
          from private.relay_connect_events as event_row
          join public.room_channels as channel
            on channel.room_id = event_row.room_id
           and channel.id = event_row.channel_id
           and channel.archived_at is null
           and channel.is_hidden is false
         where event_row.installation_id = connection_row.installation_id
           and event_row.event_cursor > greatest(coalesce(p_after_cursor, 0), 0)
           and event_row.expires_at > marker_at
           and (
               connection_row.access_mode = 'community'
               or exists (
                   select 1
                     from private.relay_connect_installation_channels as grant_row
                    where grant_row.installation_id = connection_row.installation_id
                      and grant_row.room_id = event_row.room_id
                      and grant_row.channel_id = event_row.channel_id
                      and grant_row.revoked_at is null
               )
           )
         order by event_row.event_cursor
         limit page_limit
    )
    select
        coalesce(
            jsonb_agg(
                jsonb_build_object(
                    'cursor', page.event_cursor,
                    'type', 'typing',
                    'community_id', private.relay_connect_external_id(connection_row.identity_salt, 'rcc', connection_row.room_id),
                    'channel_id', private.relay_connect_external_id(connection_row.identity_salt, 'rch', page.channel_id),
                    'actor', jsonb_build_object(
                        'id', case page.actor_kind
                            when 'member' then private.relay_connect_external_id(connection_row.identity_salt, 'rcu', page.actor_id)
                            when 'ai_user' then private.relay_connect_external_id(connection_row.identity_salt, 'rcai', page.actor_id)
                            else private.relay_connect_external_id(connection_row.identity_salt, 'rci', page.actor_id)
                        end,
                        'kind', page.actor_kind,
                        'display_name', case page.actor_kind
                            when 'member' then case when 'members' = any (connection_row.scopes) then member_profile.display_name else 'Member' end
                            when 'ai_user' then case when 'members' = any (connection_row.scopes) then ai_user.display_name else 'AI user' end
                            else coalesce(source_app.app_name, 'Connected App')
                        end
                    ),
                    'typing', page.typing,
                    'draft', case
                        when 'live_drafts' = any (connection_row.scopes) then page.draft_text
                        else null
                    end,
                    'updated_at', page.updated_at,
                    'expires_at', page.expires_at
                )
                order by page.event_cursor
            ),
            '[]'::jsonb
        ),
        max(page.event_cursor)
      into events_json, next_after
      from page
      left join public.profiles as member_profile
        on page.actor_kind = 'member'
       and member_profile.user_id = page.actor_id
      left join public.room_ai_users as ai_user
        on page.actor_kind = 'ai_user'
       and ai_user.id = page.actor_id
      left join private.relay_connect_installations as source_app
        on page.actor_kind = 'connected_app'
       and source_app.id = page.actor_id
       and source_app.room_id = connection_row.room_id;

    return jsonb_build_object(
        'connection', jsonb_build_object(
            'id', private.relay_connect_external_id(connection_row.identity_salt, 'rci', connection_row.installation_id),
            'connected_at', connection_row.activated_at,
            'last_activity_at', connection_row.last_activity_at
        ),
        'events', events_json,
        'next_after', coalesce(next_after, greatest(coalesce(p_after_cursor, 0), 0))
    );
end;
$$;

-- Expired pairings and tokens must not occupy an installation slot forever.
-- This one-minute maintenance job also bounds any opt-in draft retention to a
-- minute beyond its short event expiry, even if an app stops polling.
create or replace function private.expire_relay_connect_state()
returns integer
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    marker_at timestamptz := now();
    candidate record;
    removed_count integer := 0;
    expired_event_count integer := 0;
begin
    for candidate in
        select installation.id
          from private.relay_connect_installations as installation
         where (
             installation.status = 'pending'
             and not exists (
                 select 1
                   from private.relay_connect_pairings as pairing
                  where pairing.installation_id = installation.id
                    and pairing.consumed_at is null
                    and pairing.expires_at > marker_at
             )
         )
            or (
                installation.status = 'active'
                and not exists (
                    select 1
                      from private.relay_connect_tokens as token
                     where token.installation_id = installation.id
                       and token.revoked_at is null
                       and token.expires_at > marker_at
                )
            )
    loop
        if private.revoke_relay_connect_installation(candidate.id, marker_at) then
            removed_count := removed_count + 1;
        end if;
    end loop;

    delete from private.relay_connect_events
     where expires_at <= marker_at;
    get diagnostics expired_event_count = row_count;

    return removed_count + expired_event_count;
end;
$$;

do $$
declare
    existing_job record;
begin
    for existing_job in
        select jobid
          from cron.job
         where jobname = 'relay-expire-connected-app-state'
    loop
        perform cron.unschedule(existing_job.jobid);
    end loop;

    perform cron.schedule(
        'relay-expire-connected-app-state',
        '* * * * *',
        $cron$select private.expire_relay_connect_state();$cron$
    );
end;
$$;

-- ---------------------------------------------------------------------------
-- Automatic revocation when the installation loses authority or its target
-- community closes. This supplements the checks on every bearer-token call.
-- ---------------------------------------------------------------------------

create or replace function private.revoke_relay_connect_on_member_authority_loss()
returns trigger
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
begin
    if (old.left_at is null and new.left_at is not null)
       or (old.role in ('owner', 'moderator') and new.role not in ('owner', 'moderator')) then
        perform private.revoke_relay_connect_installation(installation.id, now())
          from private.relay_connect_installations as installation
         where installation.room_id = new.room_id
           and installation.installed_by = new.user_id
           and installation.status <> 'revoked';
    end if;
    return new;
end;
$$;

create or replace function private.revoke_relay_connect_on_channel_archive()
returns trigger
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
begin
    if (old.archived_at is null and new.archived_at is not null)
       or (coalesce(old.is_hidden, false) is false and coalesce(new.is_hidden, false) is true) then
        update private.relay_connect_installation_channels as grant_row
           set revoked_at = coalesce(grant_row.revoked_at, now())
         where grant_row.room_id = new.room_id
           and grant_row.channel_id = new.id
           and grant_row.revoked_at is null;

        -- A hidden or archived channel is an immediate privacy boundary, not
        -- merely a future-access change. Remove any still-live draft/typing
        -- state before a Connected App can poll it again.
        delete from private.relay_connect_events as event_row
         where event_row.room_id = new.room_id
           and event_row.channel_id = new.id;

        perform private.revoke_relay_connect_installation(installation.id, now())
          from private.relay_connect_installations as installation
         where installation.room_id = new.room_id
           and installation.access_mode = 'channels'
           and installation.status <> 'revoked'
           and not exists (
               select 1
                 from private.relay_connect_installation_channels as grant_row
                 join public.room_channels as channel
                   on channel.room_id = grant_row.room_id
                  and channel.id = grant_row.channel_id
                  and channel.archived_at is null
                  and channel.is_hidden is false
                where grant_row.installation_id = installation.id
                  and grant_row.revoked_at is null
           );
    end if;
    return new;
end;
$$;

create or replace function private.revoke_relay_connect_on_room_close()
returns trigger
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
begin
    if (old.archived_at is null and new.archived_at is not null)
       or (old.deleted_at is null and new.deleted_at is not null)
       or (old.closed_at is null and new.closed_at is not null) then
        perform private.revoke_relay_connect_installation(installation.id, now())
          from private.relay_connect_installations as installation
         where installation.room_id = new.id
           and installation.status <> 'revoked';
    end if;
    return new;
end;
$$;

drop trigger if exists room_members_revoke_relay_connect_on_authority_loss on public.room_members;
create trigger room_members_revoke_relay_connect_on_authority_loss
after update of left_at, role on public.room_members
for each row execute function private.revoke_relay_connect_on_member_authority_loss();

drop trigger if exists room_channels_revoke_relay_connect_on_archive on public.room_channels;
create trigger room_channels_revoke_relay_connect_on_archive
after update of archived_at, is_hidden on public.room_channels
for each row execute function private.revoke_relay_connect_on_channel_archive();

drop trigger if exists rooms_revoke_relay_connect_on_close on public.rooms;
create trigger rooms_revoke_relay_connect_on_close
after update of archived_at, deleted_at, closed_at on public.rooms
for each row execute function private.revoke_relay_connect_on_room_close();

-- SECURITY DEFINER functions are only for the service-role Edge Function.
-- Browser roles cannot call them directly and private helper functions have no
-- grants at all. The Edge Function validates a signed-in actor for management
-- actions and a separate opaque bearer token for app read actions.
revoke all on function private.relay_connect_external_id(uuid, text, uuid) from public, anon, authenticated;
revoke all on function private.revoke_relay_connect_installation(uuid, timestamptz) from public, anon, authenticated;
revoke all on function private.relay_connect_installation_authorized(uuid, timestamptz) from public, anon, authenticated;
revoke all on function private.relay_connect_resolve_token(text, text) from public, anon, authenticated;
revoke all on function private.relay_connect_channel_for_installation(uuid, uuid, text) from public, anon, authenticated;
revoke all on function private.relay_connect_emit_typing_state(text, uuid, uuid, uuid, boolean, text) from public, anon, authenticated;
revoke all on function private.expire_relay_connect_state() from public, anon, authenticated;
revoke all on function private.revoke_relay_connect_on_member_authority_loss() from public, anon, authenticated;
revoke all on function private.revoke_relay_connect_on_channel_archive() from public, anon, authenticated;
revoke all on function private.revoke_relay_connect_on_room_close() from public, anon, authenticated;

revoke all on function public.create_relay_connect_installation(uuid, uuid, text, text, uuid[], text[], text) from public, anon, authenticated;
revoke all on function public.list_relay_connect_installations(uuid, uuid) from public, anon, authenticated;
revoke all on function public.revoke_relay_connect_installation(uuid, uuid) from public, anon, authenticated;
revoke all on function public.exchange_relay_connect_pairing(text, text) from public, anon, authenticated;
revoke all on function public.relay_connect_read_status(text) from public, anon, authenticated;
revoke all on function public.relay_connect_read_context(text) from public, anon, authenticated;
revoke all on function public.relay_connect_read_history(text, text, timestamptz, text, integer) from public, anon, authenticated;
revoke all on function public.relay_connect_read_messages(text, text, timestamptz, text, integer) from public, anon, authenticated;
revoke all on function public.relay_connect_read_members(text) from public, anon, authenticated;
revoke all on function public.relay_connect_publish_member_typing(uuid, uuid, uuid, boolean, text) from public, anon, authenticated;
revoke all on function public.relay_connect_publish_ai_typing(uuid, uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function public.relay_connect_claim_app_typing(text, text, boolean, text) from public, anon, authenticated;
revoke all on function public.relay_connect_read_events(text, bigint, integer) from public, anon, authenticated;

grant execute on function public.create_relay_connect_installation(uuid, uuid, text, text, uuid[], text[], text) to service_role;
grant execute on function public.list_relay_connect_installations(uuid, uuid) to service_role;
grant execute on function public.revoke_relay_connect_installation(uuid, uuid) to service_role;
grant execute on function public.exchange_relay_connect_pairing(text, text) to service_role;
grant execute on function public.relay_connect_read_status(text) to service_role;
grant execute on function public.relay_connect_read_context(text) to service_role;
grant execute on function public.relay_connect_read_history(text, text, timestamptz, text, integer) to service_role;
grant execute on function public.relay_connect_read_messages(text, text, timestamptz, text, integer) to service_role;
grant execute on function public.relay_connect_read_members(text) to service_role;
grant execute on function public.relay_connect_publish_member_typing(uuid, uuid, uuid, boolean, text) to service_role;
grant execute on function public.relay_connect_publish_ai_typing(uuid, uuid, uuid, boolean) to service_role;
grant execute on function public.relay_connect_claim_app_typing(text, text, boolean, text) to service_role;
grant execute on function public.relay_connect_read_events(text, bigint, integer) to service_role;
