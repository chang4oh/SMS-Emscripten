-- Channel retention and Realtime isolation
--
-- This follow-up hardens the initial channel rollout in three ways:
--   * an archived channel survives removal of the account that archived it;
--   * archiving atomically suppresses pending AI reply work for that channel;
--   * new channel-aware clients use a dedicated safe Realtime projection, so
--     an already-open pre-channel client can continue to receive only its
--     legacy default-channel timeline instead of mixing sibling channels.

-- ---------------------------------------------------------------------------
-- Retained archive metadata must tolerate account cleanup.
-- ---------------------------------------------------------------------------

alter table public.room_channels
    drop constraint if exists room_channels_archive_shape_check;

alter table public.room_channels
    add constraint room_channels_archive_shape_check check (
        (archived_at is null and archived_by is null)
        or archived_at is not null
    );

create or replace function private.prepare_room_channel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    source_room_kind text;
    existing_channel_id uuid;
begin
    if tg_op = 'UPDATE' then
        if new.room_id is distinct from old.room_id then
            raise exception 'A channel cannot be moved to another room.';
        end if;
        if new.is_default is distinct from old.is_default then
            raise exception 'The default-channel designation is immutable.';
        end if;
        if new.channel_type is distinct from old.channel_type then
            raise exception 'The channel type is immutable.';
        end if;
        -- Once archived, only the referenced actor may be cleared by the
        -- foreign key's ON DELETE SET NULL action. History metadata itself is
        -- otherwise immutable.
        if old.archived_at is not null
           and (
               new.archived_at is distinct from old.archived_at
               or (
                   new.archived_by is distinct from old.archived_by
                   and new.archived_by is not null
               )
               or new.name is distinct from old.name
               or new.position is distinct from old.position
               or new.is_hidden is distinct from old.is_hidden
           ) then
            raise exception 'An archived channel is immutable.';
        end if;
        if new.archived_at is distinct from old.archived_at
           and new.archived_at is null then
            raise exception 'Archived channels cannot be restored in Community Channels v1.';
        end if;
    elsif new.archived_at is not null or new.archived_by is not null then
        raise exception 'A new channel cannot start archived.';
    end if;

    select room.room_kind
      into source_room_kind
      from public.rooms as room
     where room.id = new.room_id
     for update;

    if not found then
        raise exception 'That room is unavailable.';
    end if;

    new.name := btrim(regexp_replace(coalesce(new.name, ''), '\s+', ' ', 'g'));
    new.name_key := lower(new.name);
    new.channel_type := coalesce(new.channel_type, 'text');
    new.position := coalesce(new.position, 0);
    new.updated_at := now();

    if new.archived_at is not null then
        if new.is_default then
            raise exception 'A room default channel cannot be archived.';
        end if;
        if source_room_kind = 'direct' then
            raise exception 'Direct conversation channels cannot be archived.';
        end if;
        -- Require a real registered actor when archival is first performed.
        -- A later account deletion is allowed to clear that optional reference.
        if not (tg_op = 'UPDATE' and old.archived_at is not null)
           and (
               new.archived_by is null
               or not private.is_registered_auth_user(new.archived_by)
           ) then
            raise exception 'An archived channel requires a registered Relay actor.';
        end if;
    end if;

    if source_room_kind = 'direct' then
        if new.is_default is distinct from true
           or new.is_hidden is distinct from true
           or new.position <> 0 then
            raise exception 'Direct conversations require one hidden default channel.';
        end if;

        select channel.id
          into existing_channel_id
          from public.room_channels as channel
         where channel.room_id = new.room_id
           and (tg_op = 'INSERT' or channel.id <> old.id)
         limit 1;

        if existing_channel_id is not null then
            raise exception 'Direct conversations cannot have multiple channels.';
        end if;
    end if;

    return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Archiving is a terminal state for channel AI work as well as new messages.
-- ---------------------------------------------------------------------------

create or replace function public.archive_room_channel(
    p_room_id uuid,
    p_channel_id uuid,
    p_actor_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    source_room_kind text;
    actor_role text;
    source_is_default boolean;
begin
    if not private.is_registered_auth_user(p_actor_id) then
        raise exception 'A registered Relay account is required.';
    end if;

    select room.room_kind
      into source_room_kind
      from public.rooms as room
     where room.id = p_room_id
       and room.archived_at is null
       and room.deleted_at is null
     for update;

    if not found or source_room_kind <> 'community' then
        raise exception 'That community room is unavailable.';
    end if;

    select membership.role
      into actor_role
      from public.room_members as membership
     where membership.room_id = p_room_id
       and membership.user_id = p_actor_id
       and membership.left_at is null
     for update;

    if actor_role is null or actor_role not in ('owner', 'moderator') then
        raise exception 'Only the host or a moderator can manage channels.';
    end if;

    select channel.is_default
      into source_is_default
      from public.room_channels as channel
     where channel.room_id = p_room_id
       and channel.id = p_channel_id
       and channel.archived_at is null
     for update;

    if not found then
        return false;
    end if;
    if source_is_default then
        raise exception 'The default channel cannot be archived.';
    end if;

    update public.room_channels
    set
        archived_at = now(),
        archived_by = p_actor_id
    where room_id = p_room_id
      and id = p_channel_id
      and archived_at is null;

    -- A channel archive is definitive: queued or leased helper work must not
    -- later create a surprise reply in an archived timeline.
    update public.ai_reply_jobs as job
    set
        state = 'suppressed',
        completed_at = now(),
        error_code = 'channel_archived',
        lease_token = null,
        lease_expires_at = null
    where job.room_id = p_room_id
      and job.channel_id = p_channel_id
      and job.state in ('pending', 'processing');

    insert into public.room_moderation_events (
        room_id,
        actor_id,
        subject_user_id,
        action,
        metadata
    )
    values (
        p_room_id,
        p_actor_id,
        null,
        'channel_archived',
        jsonb_build_object('channel_id', p_channel_id)
    );

    return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- A channel-safe Realtime projection for channel-aware browser clients.
-- ---------------------------------------------------------------------------

create table if not exists public.channel_message_events (
    id uuid primary key,
    room_id uuid not null,
    channel_id uuid not null,
    sender_unique_id text,
    client_message_id uuid,
    author_display_name text not null,
    author_account_kind text,
    author_color_key text,
    message_kind text not null,
    ai_user_id uuid,
    body text not null,
    created_at timestamptz not null,
    edited_at timestamptz,
    deleted_at timestamptz,
    constraint channel_message_events_source_message_channel_fk
        foreign key (room_id, id, channel_id)
        references public.messages (room_id, id, channel_id)
        on delete cascade
        deferrable initially deferred
);

alter table public.channel_message_events enable row level security;
revoke all on table public.channel_message_events from public, anon, authenticated;
grant select on table public.channel_message_events to authenticated;

drop policy if exists channel_message_events_select_registered_active_membership
    on public.channel_message_events;
create policy channel_message_events_select_registered_active_membership
on public.channel_message_events
for select
to authenticated
using (
    coalesce((select auth.jwt() ->> 'is_anonymous'), 'true') = 'false'
    and exists (
        select 1
        from public.room_members as membership
        where membership.room_id = channel_message_events.room_id
          and membership.user_id = (select auth.uid())
          and membership.left_at is null
    )
);

create index if not exists channel_message_events_room_channel_timeline_idx
    on public.channel_message_events (room_id, channel_id, created_at desc, id desc);

create index if not exists channel_message_events_room_id_id_channel_id_idx
    on public.channel_message_events (room_id, id, channel_id);

alter table public.channel_message_events replica identity full;

do $$
begin
    if exists (
        select 1
        from pg_publication as publication
        where publication.pubname = 'supabase_realtime'
          and not publication.puballtables
    ) and not exists (
        select 1
        from pg_publication as publication
        join pg_publication_rel as publication_relation on publication_relation.prpubid = publication.oid
        join pg_class as relation on relation.oid = publication_relation.prrelid
        join pg_namespace as namespace on namespace.oid = relation.relnamespace
        where publication.pubname = 'supabase_realtime'
          and namespace.nspname = 'public'
          and relation.relname = 'channel_message_events'
    ) then
        execute 'alter publication supabase_realtime add table public.channel_message_events';
    end if;
end;
$$;

-- Populate the safe projection for any messages written before this migration.
insert into public.channel_message_events (
    id,
    room_id,
    channel_id,
    sender_unique_id,
    client_message_id,
    author_display_name,
    author_account_kind,
    author_color_key,
    message_kind,
    ai_user_id,
    body,
    created_at,
    edited_at,
    deleted_at
)
select
    message.id,
    message.room_id,
    message.channel_id,
    profile.unique_id,
    message.client_message_id,
    message.author_display_name,
    case
        when message.message_kind = 'user'
            then case when profile.account_kind = 'registered' then 'registered' else 'archived' end
        else null
    end,
    message.author_color_key,
    message.message_kind,
    message.ai_user_id,
    case when message.deleted_at is null then message.body else 'Message removed.' end,
    message.created_at,
    message.edited_at,
    message.deleted_at
from public.messages as message
left join public.profiles as profile on profile.user_id = message.sender_id
on conflict (id) do nothing;

-- If an early API caller created a non-default channel during the rolling
-- upgrade, retire its old projection row now. The full safe copy above keeps
-- that history available to the channel-aware client, while old open tabs
-- remain on their default-channel-only stream. Mark the legacy rows deleted
-- before removing them: the previous browser release understands an UPDATE
-- with deleted_at, but intentionally ignores a raw Realtime DELETE event.
-- This redaction is only for the old projection, never for the message itself.
update public.message_events as event
set
    body = 'Message removed.',
    deleted_at = coalesce(event.deleted_at, now())
from public.room_channels as channel
where channel.room_id = event.room_id
  and channel.id = event.channel_id
  and not channel.is_default
  and event.deleted_at is null;

delete from public.message_events as event
using public.room_channels as channel
where channel.room_id = event.room_id
  and channel.id = event.channel_id
  and not channel.is_default;

-- New channel-aware clients subscribe to channel_message_events. Keep the
-- legacy projection active only for each room's default channel so open tabs
-- from the pre-channel UI never mix sibling timelines.
create or replace function private.capture_message_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if tg_op = 'UPDATE' then
        update public.channel_message_events
        set
            body = case when new.deleted_at is null then new.body else 'Message removed.' end,
            edited_at = new.edited_at,
            deleted_at = new.deleted_at
        where id = new.id;

        if exists (
            select 1
            from public.room_channels as channel
            where channel.room_id = new.room_id
              and channel.id = new.channel_id
              and channel.is_default
        ) then
            update public.message_events
            set
                body = case when new.deleted_at is null then new.body else 'Message removed.' end,
                edited_at = new.edited_at,
                deleted_at = new.deleted_at
            where id = new.id;
        end if;

        return new;
    end if;

    insert into public.channel_message_events (
        id,
        room_id,
        channel_id,
        sender_unique_id,
        client_message_id,
        author_display_name,
        author_account_kind,
        author_color_key,
        message_kind,
        ai_user_id,
        body,
        created_at,
        edited_at,
        deleted_at
    )
    select
        new.id,
        new.room_id,
        new.channel_id,
        profile.unique_id,
        new.client_message_id,
        new.author_display_name,
        case
            when new.message_kind = 'user'
                then case when profile.account_kind = 'registered' then 'registered' else 'archived' end
            else null
        end,
        new.author_color_key,
        new.message_kind,
        new.ai_user_id,
        case when new.deleted_at is null then new.body else 'Message removed.' end,
        new.created_at,
        new.edited_at,
        new.deleted_at
    from (values (1)) as source(value)
    left join public.profiles as profile on profile.user_id = new.sender_id
    on conflict (id) do nothing;

    if exists (
        select 1
        from public.room_channels as channel
        where channel.room_id = new.room_id
          and channel.id = new.channel_id
          and channel.is_default
    ) then
        insert into public.message_events (
            id,
            room_id,
            channel_id,
            sender_unique_id,
            client_message_id,
            author_display_name,
            author_account_kind,
            author_color_key,
            message_kind,
            ai_user_id,
            body,
            created_at,
            edited_at,
            deleted_at
        )
        select
            new.id,
            new.room_id,
            new.channel_id,
            profile.unique_id,
            new.client_message_id,
            new.author_display_name,
            case
                when new.message_kind = 'user'
                    then case when profile.account_kind = 'registered' then 'registered' else 'archived' end
                else null
            end,
            new.author_color_key,
            new.message_kind,
            new.ai_user_id,
            case when new.deleted_at is null then new.body else 'Message removed.' end,
            new.created_at,
            new.edited_at,
            new.deleted_at
        from (values (1)) as source(value)
        left join public.profiles as profile on profile.user_id = new.sender_id
        on conflict (id) do nothing;
    end if;

    return new;
end;
$$;

-- Reactions receive the same split projection. The raw reaction table still
-- never reaches browsers; both projections contain only aggregate counts.
create table if not exists public.channel_message_reaction_events (
    message_id uuid not null,
    room_id uuid not null,
    channel_id uuid not null,
    emoji text not null,
    reaction_count integer not null default 0,
    updated_at timestamptz not null,
    primary key (message_id, emoji),
    constraint channel_message_reaction_events_source_message_channel_fk
        foreign key (room_id, message_id, channel_id)
        references public.messages (room_id, id, channel_id)
        on delete cascade
        deferrable initially deferred
);

alter table public.channel_message_reaction_events enable row level security;
revoke all on table public.channel_message_reaction_events from public, anon, authenticated;
grant select on table public.channel_message_reaction_events to authenticated;

drop policy if exists channel_message_reaction_events_select_registered_active_membership
    on public.channel_message_reaction_events;
create policy channel_message_reaction_events_select_registered_active_membership
on public.channel_message_reaction_events
for select
to authenticated
using (
    coalesce((select auth.jwt() ->> 'is_anonymous'), 'true') = 'false'
    and exists (
        select 1
        from public.room_members as membership
        where membership.room_id = channel_message_reaction_events.room_id
          and membership.user_id = (select auth.uid())
          and membership.left_at is null
    )
);

create index if not exists channel_message_reaction_events_room_channel_updated_idx
    on public.channel_message_reaction_events (room_id, channel_id, updated_at desc);

create index if not exists channel_message_reaction_events_room_message_channel_idx
    on public.channel_message_reaction_events (room_id, message_id, channel_id);

alter table public.channel_message_reaction_events replica identity full;

do $$
begin
    if exists (
        select 1
        from pg_publication as publication
        where publication.pubname = 'supabase_realtime'
          and not publication.puballtables
    ) and not exists (
        select 1
        from pg_publication as publication
        join pg_publication_rel as publication_relation on publication_relation.prpubid = publication.oid
        join pg_class as relation on relation.oid = publication_relation.prrelid
        join pg_namespace as namespace on namespace.oid = relation.relnamespace
        where publication.pubname = 'supabase_realtime'
          and namespace.nspname = 'public'
          and relation.relname = 'channel_message_reaction_events'
    ) then
        execute 'alter publication supabase_realtime add table public.channel_message_reaction_events';
    end if;
end;
$$;

insert into public.channel_message_reaction_events (
    message_id,
    room_id,
    channel_id,
    emoji,
    reaction_count,
    updated_at
)
select
    event.message_id,
    event.room_id,
    event.channel_id,
    event.emoji,
    event.reaction_count,
    event.updated_at
from public.message_reaction_events as event
on conflict (message_id, emoji) do nothing;

delete from public.message_reaction_events as event
using public.room_channels as channel
where channel.room_id = event.room_id
  and channel.id = event.channel_id
  and not channel.is_default;

create or replace function private.capture_message_reaction_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    source_message_id uuid;
    source_emoji text;
    source_room_id uuid;
    source_channel_id uuid;
    source_is_default boolean;
    reaction_delta integer;
begin
    if tg_op = 'DELETE' then
        source_message_id := old.message_id;
        source_emoji := old.emoji;
        reaction_delta := case when old.active then -1 else 0 end;
    else
        source_message_id := new.message_id;
        source_emoji := new.emoji;
        reaction_delta := case
            when tg_op = 'INSERT' then case when new.active then 1 else 0 end
            else (case when new.active then 1 else 0 end)
                 - (case when old.active then 1 else 0 end)
        end;
    end if;

    select message.room_id, message.channel_id, channel.is_default
      into source_room_id, source_channel_id, source_is_default
      from public.messages as message
      join public.room_channels as channel
        on channel.room_id = message.room_id
       and channel.id = message.channel_id
     where message.id = source_message_id;

    if source_room_id is null then
        if tg_op = 'DELETE' then return old; end if;
        return new;
    end if;

    if reaction_delta <> 0 then
        insert into public.channel_message_reaction_events (
            message_id,
            room_id,
            channel_id,
            emoji,
            reaction_count,
            updated_at
        ) values (
            source_message_id,
            source_room_id,
            source_channel_id,
            source_emoji,
            greatest(reaction_delta, 0),
            now()
        )
        on conflict (message_id, emoji) do update
        set
            room_id = excluded.room_id,
            channel_id = excluded.channel_id,
            reaction_count = greatest(
                0,
                public.channel_message_reaction_events.reaction_count + reaction_delta
            ),
            updated_at = excluded.updated_at;

        if source_is_default then
            insert into public.message_reaction_events (
                message_id,
                room_id,
                channel_id,
                emoji,
                reaction_count,
                updated_at
            ) values (
                source_message_id,
                source_room_id,
                source_channel_id,
                source_emoji,
                greatest(reaction_delta, 0),
                now()
            )
            on conflict (message_id, emoji) do update
            set
                room_id = excluded.room_id,
                channel_id = excluded.channel_id,
                reaction_count = greatest(
                    0,
                    public.message_reaction_events.reaction_count + reaction_delta
                ),
                updated_at = excluded.updated_at;
        end if;
    end if;

    if tg_op = 'DELETE' then return old; end if;
    return new;
end;
$$;

revoke all on function private.prepare_room_channel() from public, anon, authenticated;
revoke all on function private.capture_message_event() from public, anon, authenticated;
revoke all on function private.capture_message_reaction_event() from public, anon, authenticated;
revoke all on function public.archive_room_channel(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.archive_room_channel(uuid, uuid, uuid) to service_role;
