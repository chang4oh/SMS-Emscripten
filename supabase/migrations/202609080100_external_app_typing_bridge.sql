-- Relay Connect v1: revocable, channel-scoped external app typing.
--
-- The Relay browser receives only a one-time pairing code. A future desktop
-- app exchanges it for its own opaque bearer token, which is returned once
-- directly to that app. This database stores only SHA-256 digests of both
-- secrets and never stores an unsent typing preview or key-by-key history.
--
-- These private tables are service-role-only. The public security-definer
-- functions below are deliberately revoked from browser roles and are used
-- only by the signed Relay API or the narrow relay-bridge Edge Function.

create table if not exists private.external_app_connections (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null references public.profiles(user_id) on delete cascade,
    room_id uuid not null,
    channel_id uuid not null,
    app_name text not null,
    typing_enabled boolean not null default true,
    typing_active boolean not null default false,
    status text not null default 'pending',
    created_at timestamptz not null default now(),
    activated_at timestamptz,
    revoked_at timestamptz,
    last_used_at timestamptz,
    last_typing_at timestamptz,
    constraint external_app_connections_room_channel_fk
        foreign key (room_id, channel_id)
        references public.room_channels (room_id, id)
        on delete cascade,
    constraint external_app_connections_app_name_check
        check (char_length(btrim(app_name)) between 1 and 48),
    constraint external_app_connections_status_check
        check (status in ('pending', 'active', 'revoked')),
    constraint external_app_connections_activation_shape_check
        check (
            (status = 'pending' and activated_at is null and revoked_at is null)
            or (status = 'active' and activated_at is not null and revoked_at is null)
            or (status = 'revoked' and revoked_at is not null)
        )
);

create table if not exists private.external_app_pairings (
    id uuid primary key default gen_random_uuid(),
    connection_id uuid not null references private.external_app_connections(id) on delete cascade,
    pairing_hash text not null unique,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null,
    consumed_at timestamptz,
    constraint external_app_pairings_hash_check
        check (pairing_hash ~ '^[0-9a-f]{64}$'),
    constraint external_app_pairings_expiry_check
        check (expires_at > created_at)
);

create table if not exists private.external_app_tokens (
    id uuid primary key default gen_random_uuid(),
    connection_id uuid not null references private.external_app_connections(id) on delete cascade,
    token_hash text not null unique,
    issued_at timestamptz not null default now(),
    revoked_at timestamptz,
    last_used_at timestamptz,
    constraint external_app_tokens_hash_check
        check (token_hash ~ '^[0-9a-f]{64}$')
);

alter table private.external_app_connections enable row level security;
alter table private.external_app_pairings enable row level security;
alter table private.external_app_tokens enable row level security;

revoke all on table private.external_app_connections from public, anon, authenticated;
revoke all on table private.external_app_pairings from public, anon, authenticated;
revoke all on table private.external_app_tokens from public, anon, authenticated;

-- Match the owner/status and active-token filters used by the privileged RPCs.
create index if not exists external_app_connections_owner_status_created_idx
    on private.external_app_connections (owner_id, status, created_at desc);

create index if not exists external_app_connections_active_room_owner_idx
    on private.external_app_connections (room_id, owner_id)
    where status <> 'revoked';

create index if not exists external_app_connections_active_room_channel_idx
    on private.external_app_connections (room_id, channel_id)
    where status <> 'revoked';

create index if not exists external_app_pairings_connection_expiry_idx
    on private.external_app_pairings (connection_id, expires_at)
    where consumed_at is null;

create index if not exists external_app_tokens_active_connection_idx
    on private.external_app_tokens (connection_id, issued_at desc)
    where revoked_at is null;

-- ---------------------------------------------------------------------------
-- Service-role API for the signed Relay website.
-- ---------------------------------------------------------------------------

create or replace function public.create_external_app_pairing(
    p_owner_id uuid,
    p_room_id uuid,
    p_channel_id uuid,
    p_app_name text,
    p_typing_enabled boolean,
    p_pairing_hash text
)
returns table (
    connection_id uuid,
    app_name text,
    room_id uuid,
    channel_id uuid,
    typing_enabled boolean,
    expires_at timestamptz
)
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    normalized_app_name text := btrim(regexp_replace(coalesce(p_app_name, ''), '\s+', ' ', 'g'));
    marker_at timestamptz := now();
begin
    if not private.is_registered_auth_user(p_owner_id) then
        raise exception 'A registered Relay account is required.';
    end if;
    if coalesce(p_pairing_hash, '') !~ '^[0-9a-f]{64}$' then
        raise exception 'The pairing code is invalid.';
    end if;
    if char_length(normalized_app_name) not between 1 and 48 then
        raise exception 'App name must be between 1 and 48 characters.';
    end if;

    -- Serialize the modest per-owner credential cap. This also makes cleanup
    -- of expired pairing attempts deterministic under concurrent requests.
    perform pg_advisory_xact_lock(hashtextextended(p_owner_id::text, 76321));

    update private.external_app_connections as app_connection
       set status = 'revoked',
           revoked_at = marker_at,
           typing_active = false
     where app_connection.owner_id = p_owner_id
       and app_connection.status = 'pending'
       and not exists (
           select 1
             from private.external_app_pairings as pairing
            where pairing.connection_id = app_connection.id
              and pairing.consumed_at is null
              and pairing.expires_at > marker_at
       );

    if not exists (
        select 1
          from public.room_members as membership
          join public.rooms as room
            on room.id = membership.room_id
           and room.archived_at is null
           and room.deleted_at is null
           and room.room_kind = 'community'
          join public.room_channels as channel
            on channel.room_id = membership.room_id
           and channel.id = p_channel_id
           and channel.archived_at is null
           and channel.is_hidden is false
         where membership.room_id = p_room_id
           and membership.user_id = p_owner_id
           and membership.left_at is null
           and not exists (
               select 1
                 from public.room_bans as ban
                where ban.room_id = membership.room_id
                  and ban.user_id = membership.user_id
                  and ban.revoked_at is null
                  and (ban.expires_at is null or ban.expires_at > marker_at)
           )
    ) then
        raise exception 'Choose an active community channel you currently belong to.';
    end if;

    if (
        select count(*)
          from private.external_app_connections as app_connection
         where app_connection.owner_id = p_owner_id
           and app_connection.status in ('pending', 'active')
    ) >= 8 then
        raise exception 'Revoke an existing app connection before creating another.';
    end if;

    return query
    with inserted_connection as (
        insert into private.external_app_connections (
            owner_id,
            room_id,
            channel_id,
            app_name,
            typing_enabled
        )
        values (
            p_owner_id,
            p_room_id,
            p_channel_id,
            normalized_app_name,
            coalesce(p_typing_enabled, true)
        )
        returning id, app_name, room_id, channel_id, typing_enabled
    ),
    inserted_pairing as (
        insert into private.external_app_pairings (
            connection_id,
            pairing_hash,
            expires_at
        )
        select
            inserted_connection.id,
            p_pairing_hash,
            marker_at + interval '10 minutes'
          from inserted_connection
        returning connection_id, expires_at
    )
    select
        inserted_connection.id,
        inserted_connection.app_name,
        inserted_connection.room_id,
        inserted_connection.channel_id,
        inserted_connection.typing_enabled,
        inserted_pairing.expires_at
      from inserted_connection
      join inserted_pairing
        on inserted_pairing.connection_id = inserted_connection.id;
end;
$$;

create or replace function public.list_external_app_connections(p_owner_id uuid)
returns table (
    connection_id uuid,
    app_name text,
    room_id uuid,
    room_name text,
    channel_id uuid,
    channel_name text,
    typing_enabled boolean,
    status text,
    created_at timestamptz,
    activated_at timestamptz,
    last_used_at timestamptz,
    pairing_expires_at timestamptz,
    revoked_at timestamptz
)
language plpgsql
stable
security definer
set search_path to pg_catalog, pg_temp
as $$
begin
    if not private.is_registered_auth_user(p_owner_id) then
        raise exception 'A registered Relay account is required.';
    end if;

    return query
    select
        app_connection.id,
        app_connection.app_name,
        app_connection.room_id,
        room.name,
        app_connection.channel_id,
        channel.name,
        app_connection.typing_enabled,
        app_connection.status,
        app_connection.created_at,
        app_connection.activated_at,
        app_connection.last_used_at,
        pairing.expires_at,
        app_connection.revoked_at
      from private.external_app_connections as app_connection
      join public.rooms as room
        on room.id = app_connection.room_id
      join public.room_channels as channel
        on channel.room_id = app_connection.room_id
       and channel.id = app_connection.channel_id
      left join lateral (
          select candidate.expires_at
            from private.external_app_pairings as candidate
           where candidate.connection_id = app_connection.id
             and candidate.consumed_at is null
           order by candidate.created_at desc
           limit 1
      ) as pairing on true
     where app_connection.owner_id = p_owner_id
     order by
         case app_connection.status when 'active' then 0 when 'pending' then 1 else 2 end,
         app_connection.created_at desc;
end;
$$;

create or replace function public.set_external_app_connection_typing(
    p_owner_id uuid,
    p_connection_id uuid,
    p_typing_enabled boolean
)
returns boolean
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
begin
    if not private.is_registered_auth_user(p_owner_id) then
        raise exception 'A registered Relay account is required.';
    end if;

    update private.external_app_connections as app_connection
       set typing_enabled = coalesce(p_typing_enabled, true),
           typing_active = case
               when coalesce(p_typing_enabled, true) then app_connection.typing_active
               else false
           end
     where app_connection.id = p_connection_id
       and app_connection.owner_id = p_owner_id
       and app_connection.status in ('pending', 'active');
    return found;
end;
$$;

create or replace function public.revoke_external_app_connection(
    p_owner_id uuid,
    p_connection_id uuid
)
returns boolean
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    did_revoke boolean;
begin
    if not private.is_registered_auth_user(p_owner_id) then
        raise exception 'A registered Relay account is required.';
    end if;

    update private.external_app_connections as app_connection
       set status = 'revoked',
           revoked_at = now(),
           typing_active = false
     where app_connection.id = p_connection_id
       and app_connection.owner_id = p_owner_id
       and app_connection.status <> 'revoked';
    did_revoke := found;

    if did_revoke then
        update private.external_app_tokens as token
           set revoked_at = coalesce(token.revoked_at, now())
         where token.connection_id = p_connection_id
           and token.revoked_at is null;
    end if;

    return did_revoke;
end;
$$;

-- ---------------------------------------------------------------------------
-- Service-role API for the bearer-token Relay bridge.
-- ---------------------------------------------------------------------------

create or replace function public.exchange_external_app_pairing(
    p_pairing_hash text,
    p_token_hash text
)
returns table (
    connection_id uuid,
    room_id uuid,
    channel_id uuid,
    app_name text,
    sender_unique_id text,
    typing_enabled boolean
)
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    pairing private.external_app_pairings%rowtype;
    app_connection private.external_app_connections%rowtype;
    marker_at timestamptz := now();
    sender_id text;
begin
    if coalesce(p_pairing_hash, '') !~ '^[0-9a-f]{64}$'
       or coalesce(p_token_hash, '') !~ '^[0-9a-f]{64}$' then
        return;
    end if;

    select *
      into pairing
      from private.external_app_pairings as candidate
     where candidate.pairing_hash = p_pairing_hash
       and candidate.consumed_at is null
       and candidate.expires_at > marker_at
     for update;

    if not found then
        return;
    end if;

    select *
      into app_connection
      from private.external_app_connections as candidate
     where candidate.id = pairing.connection_id
       and candidate.status = 'pending'
     for update;

    if not found then
        return;
    end if;

    if not private.is_registered_auth_user(app_connection.owner_id)
       or not exists (
           select 1
             from public.room_members as membership
             join public.rooms as room
               on room.id = membership.room_id
              and room.archived_at is null
              and room.deleted_at is null
              and room.room_kind = 'community'
             join public.room_channels as channel
               on channel.room_id = membership.room_id
              and channel.id = app_connection.channel_id
              and channel.archived_at is null
              and channel.is_hidden is false
            where membership.room_id = app_connection.room_id
              and membership.user_id = app_connection.owner_id
              and membership.left_at is null
              and not exists (
                  select 1
                    from public.room_bans as ban
                   where ban.room_id = membership.room_id
                     and ban.user_id = membership.user_id
                     and ban.revoked_at is null
                     and (ban.expires_at is null or ban.expires_at > marker_at)
              )
       ) then
        update private.external_app_connections
           set status = 'revoked',
               revoked_at = marker_at,
               typing_active = false
         where id = app_connection.id
           and status <> 'revoked';
        return;
    end if;

    select profile.unique_id
      into sender_id
      from public.profiles as profile
     where profile.user_id = app_connection.owner_id;

    if sender_id is null then
        update private.external_app_connections
           set status = 'revoked',
               revoked_at = marker_at,
               typing_active = false
         where id = app_connection.id
           and status <> 'revoked';
        return;
    end if;

    update private.external_app_pairings
       set consumed_at = marker_at
     where id = pairing.id
       and consumed_at is null;

    update private.external_app_tokens
       set revoked_at = coalesce(revoked_at, marker_at)
     where connection_id = app_connection.id
       and revoked_at is null;

    insert into private.external_app_tokens (
        connection_id,
        token_hash
    )
    values (
        app_connection.id,
        p_token_hash
    );

    update private.external_app_connections
       set status = 'active',
           activated_at = marker_at,
           typing_active = false
     where id = app_connection.id
       and status = 'pending';

    return query
    select
        app_connection.id,
        app_connection.room_id,
        app_connection.channel_id,
        app_connection.app_name,
        sender_id,
        app_connection.typing_enabled;
end;
$$;

create or replace function public.claim_external_app_typing(
    p_token_hash text,
    p_typing boolean
)
returns table (
    connection_id uuid,
    room_id uuid,
    channel_id uuid,
    app_name text,
    sender_unique_id text,
    accepted boolean
)
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    token private.external_app_tokens%rowtype;
    app_connection private.external_app_connections%rowtype;
    marker_at timestamptz := now();
    sender_id text;
begin
    if coalesce(p_token_hash, '') !~ '^[0-9a-f]{64}$' then
        return;
    end if;

    select *
      into token
      from private.external_app_tokens as candidate
     where candidate.token_hash = p_token_hash
       and candidate.revoked_at is null
     for update;

    if not found then
        return;
    end if;

    select *
      into app_connection
      from private.external_app_connections as candidate
     where candidate.id = token.connection_id
       and candidate.status = 'active'
       and candidate.typing_enabled is true
     for update;

    if not found then
        return;
    end if;

    if not private.is_registered_auth_user(app_connection.owner_id)
       or not exists (
           select 1
             from public.room_members as membership
             join public.rooms as room
               on room.id = membership.room_id
              and room.archived_at is null
              and room.deleted_at is null
              and room.room_kind = 'community'
             join public.room_channels as channel
               on channel.room_id = membership.room_id
              and channel.id = app_connection.channel_id
              and channel.archived_at is null
              and channel.is_hidden is false
            where membership.room_id = app_connection.room_id
              and membership.user_id = app_connection.owner_id
              and membership.left_at is null
              and not exists (
                  select 1
                    from public.room_bans as ban
                   where ban.room_id = membership.room_id
                     and ban.user_id = membership.user_id
                     and ban.revoked_at is null
                     and (ban.expires_at is null or ban.expires_at > marker_at)
              )
       ) then
        update private.external_app_connections
           set status = 'revoked',
               revoked_at = marker_at,
               typing_active = false
         where id = app_connection.id
           and status <> 'revoked';
        update private.external_app_tokens
           set revoked_at = coalesce(revoked_at, marker_at)
         where connection_id = app_connection.id
           and revoked_at is null;
        return;
    end if;

    select profile.unique_id
      into sender_id
      from public.profiles as profile
     where profile.user_id = app_connection.owner_id;

    if sender_id is null then
        return;
    end if;

    -- A fresh start is emitted immediately, then bounded to four true events
    -- per second. Repeated stop events are harmless no-ops, so a noisy client
    -- cannot turn each physical keypress into durable database work.
    if (p_typing is true
        and app_connection.typing_active is true
        and app_connection.last_typing_at is not null
        and app_connection.last_typing_at > marker_at - interval '250 milliseconds')
       or (p_typing is false and app_connection.typing_active is false) then
        return query
        select
            app_connection.id,
            app_connection.room_id,
            app_connection.channel_id,
            app_connection.app_name,
            sender_id,
            false;
        return;
    end if;

    update private.external_app_connections as current_connection
       set typing_active = coalesce(p_typing, false),
           last_used_at = marker_at,
           last_typing_at = case
               when p_typing is true then marker_at
               else current_connection.last_typing_at
           end
     where current_connection.id = app_connection.id;

    update private.external_app_tokens
       set last_used_at = marker_at
     where id = token.id;

    return query
    select
        app_connection.id,
        app_connection.room_id,
        app_connection.channel_id,
        app_connection.app_name,
        sender_id,
        true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Automatic credential revocation for loss of room/channel availability.
-- ---------------------------------------------------------------------------

create or replace function private.revoke_external_app_connections_on_member_leave()
returns trigger
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
begin
    if old.left_at is null and new.left_at is not null then
        with revoked as (
            update private.external_app_connections as app_connection
               set status = 'revoked',
                   revoked_at = now(),
                   typing_active = false
             where app_connection.owner_id = new.user_id
               and app_connection.room_id = new.room_id
               and app_connection.status <> 'revoked'
            returning app_connection.id
        )
        update private.external_app_tokens as token
           set revoked_at = coalesce(token.revoked_at, now())
         where token.connection_id in (select id from revoked)
           and token.revoked_at is null;
    end if;
    return new;
end;
$$;

create or replace function private.revoke_external_app_connections_on_channel_archive()
returns trigger
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
begin
    if old.archived_at is null and new.archived_at is not null then
        with revoked as (
            update private.external_app_connections as app_connection
               set status = 'revoked',
                   revoked_at = now(),
                   typing_active = false
             where app_connection.room_id = new.room_id
               and app_connection.channel_id = new.id
               and app_connection.status <> 'revoked'
            returning app_connection.id
        )
        update private.external_app_tokens as token
           set revoked_at = coalesce(token.revoked_at, now())
         where token.connection_id in (select id from revoked)
           and token.revoked_at is null;
    end if;
    return new;
end;
$$;

create or replace function private.revoke_external_app_connections_on_room_close()
returns trigger
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
begin
    if (old.archived_at is null and new.archived_at is not null)
       or (old.deleted_at is null and new.deleted_at is not null) then
        with revoked as (
            update private.external_app_connections as app_connection
               set status = 'revoked',
                   revoked_at = now(),
                   typing_active = false
             where app_connection.room_id = new.id
               and app_connection.status <> 'revoked'
            returning app_connection.id
        )
        update private.external_app_tokens as token
           set revoked_at = coalesce(token.revoked_at, now())
         where token.connection_id in (select id from revoked)
           and token.revoked_at is null;
    end if;
    return new;
end;
$$;

drop trigger if exists room_members_revoke_external_app_connections on public.room_members;
create trigger room_members_revoke_external_app_connections
after update of left_at on public.room_members
for each row execute function private.revoke_external_app_connections_on_member_leave();

drop trigger if exists room_channels_revoke_external_app_connections on public.room_channels;
create trigger room_channels_revoke_external_app_connections
after update of archived_at on public.room_channels
for each row execute function private.revoke_external_app_connections_on_channel_archive();

drop trigger if exists rooms_revoke_external_app_connections on public.rooms;
create trigger rooms_revoke_external_app_connections
after update of archived_at, deleted_at on public.rooms
for each row execute function private.revoke_external_app_connections_on_room_close();

-- SECURITY DEFINER functions are not browser endpoints. Service-role Edge
-- Functions are the only callers, and each still performs its own user or
-- bearer credential validation before invoking these RPCs.
revoke all on function public.create_external_app_pairing(uuid, uuid, uuid, text, boolean, text) from public, anon, authenticated;
revoke all on function public.list_external_app_connections(uuid) from public, anon, authenticated;
revoke all on function public.set_external_app_connection_typing(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function public.revoke_external_app_connection(uuid, uuid) from public, anon, authenticated;
revoke all on function public.exchange_external_app_pairing(text, text) from public, anon, authenticated;
revoke all on function public.claim_external_app_typing(text, boolean) from public, anon, authenticated;
revoke all on function private.revoke_external_app_connections_on_member_leave() from public, anon, authenticated;
revoke all on function private.revoke_external_app_connections_on_channel_archive() from public, anon, authenticated;
revoke all on function private.revoke_external_app_connections_on_room_close() from public, anon, authenticated;

grant execute on function public.create_external_app_pairing(uuid, uuid, uuid, text, boolean, text) to service_role;
grant execute on function public.list_external_app_connections(uuid) to service_role;
grant execute on function public.set_external_app_connection_typing(uuid, uuid, boolean) to service_role;
grant execute on function public.revoke_external_app_connection(uuid, uuid) to service_role;
grant execute on function public.exchange_external_app_pairing(text, text) to service_role;
grant execute on function public.claim_external_app_typing(text, boolean) to service_role;
