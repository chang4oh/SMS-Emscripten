-- Community Channels v1
--
-- Ordering is deliberate:
--   1. Create the private channel registry and give every existing room one
--      durable default channel before any foreign keys are introduced.
--   2. Backfill the authoritative message timeline and its deliberately safe
--      Realtime projections from that default channel.
--   3. Enforce room/channel/message triples with composite foreign keys so a
--      backend bug cannot attach a channel from a different room to a message
--      or a published event.
--
-- The browser continues to receive only public.message_events and
-- public.message_reaction_events under their existing RLS policies. The new
-- room_channels registry is deliberately service-role-only; it is not added to
-- the Realtime publication and no browser role receives table privileges.
--
-- Existing room-level read state remains intentionally unchanged in v1. It
-- still powers the current room inbox without changing read semantics during
-- this structural migration; per-channel read markers can be introduced in a
-- later, separately reviewed migration.

-- ---------------------------------------------------------------------------
-- Private room-channel registry.
-- ---------------------------------------------------------------------------

create table if not exists public.room_channels (
    id uuid primary key default gen_random_uuid(),
    room_id uuid not null references public.rooms(id) on delete cascade,
    name text not null,
    name_key text not null,
    channel_type text not null default 'text',
    position integer not null default 0,
    is_default boolean not null default false,
    is_hidden boolean not null default false,
    created_by uuid references public.profiles(user_id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    archived_at timestamptz,
    archived_by uuid references public.profiles(user_id) on delete set null,
    constraint room_channels_channel_type_check check (channel_type = 'text'),
    constraint room_channels_name_length_check check (char_length(name) between 1 and 80),
    constraint room_channels_name_key_length_check check (char_length(name_key) between 1 and 80),
    constraint room_channels_position_check check (position >= 0),
    constraint room_channels_archive_shape_check check (
        (archived_at is null and archived_by is null)
        or (archived_at is not null and archived_by is not null)
    )
);

alter table public.room_channels enable row level security;
revoke all on table public.room_channels from public, anon, authenticated;

-- The composite key is intentionally redundant with id's primary key. It is
-- the referenced key that makes `(room_id, channel_id)` an inseparable pair.
create unique index if not exists room_channels_room_id_id_key
    on public.room_channels (room_id, id);

-- A room must always retain exactly one default. The trigger below protects
-- deletion of it while the room exists, and every newly created room receives
-- it automatically.
create unique index if not exists room_channels_one_default_per_room
    on public.room_channels (room_id)
    where is_default;

create unique index if not exists room_channels_active_room_name_key_unique
    on public.room_channels (room_id, name_key)
    where archived_at is null;

-- Keep the unfiltered foreign-key path and the active sidebar path separate:
-- archived channels retain history, while normal navigation skips them.
create index if not exists room_channels_room_id_idx
    on public.room_channels (room_id);

create index if not exists room_channels_active_room_position_idx
    on public.room_channels (room_id, position, created_at, id)
    where archived_at is null;

create index if not exists room_channels_created_by_idx
    on public.room_channels (created_by)
    where created_by is not null;

create index if not exists room_channels_archived_by_idx
    on public.room_channels (archived_by)
    where archived_by is not null;

-- Locking the parent room serializes channel creation. In particular, two
-- concurrent attempts cannot create a second direct-message channel.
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
        if old.archived_at is not null
           and (
               new.archived_at is distinct from old.archived_at
               or new.archived_by is distinct from old.archived_by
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
        if new.archived_by is null
           or not private.is_registered_auth_user(new.archived_by) then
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

create or replace function private.protect_default_room_channel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    -- A parent-room delete cascades here after the room row is no longer
    -- visible. That is the one valid way a default channel can disappear.
    if old.is_default
       and exists (
           select 1
           from public.rooms as room
           where room.id = old.room_id
       ) then
        raise exception 'A room default channel cannot be deleted.';
    end if;
    return old;
end;
$$;

-- Direct/community is an identity property, not a mutable room setting. Once
-- a room has its default channel, changing the kind could otherwise bypass
-- the direct-conversation shape guarantee.
create or replace function private.prevent_room_kind_change_after_channels()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.room_kind is distinct from old.room_kind
       and exists (
           select 1
           from public.room_channels as channel
           where channel.room_id = old.id
       ) then
        raise exception 'A room cannot change between community and direct.';
    end if;
    return new;
end;
$$;

-- Future rooms receive their default channel in the same transaction. The
-- partial unique index makes a retry harmless without exposing this private
-- table to browser clients.
create or replace function private.create_default_room_channel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    insert into public.room_channels (
        room_id,
        name,
        name_key,
        channel_type,
        position,
        is_default,
        is_hidden,
        created_by,
        created_at,
        updated_at
    )
    values (
        new.id,
        case when new.room_kind = 'direct' then 'direct' else 'general' end,
        case when new.room_kind = 'direct' then 'direct' else 'general' end,
        'text',
        0,
        true,
        new.room_kind = 'direct',
        new.created_by,
        coalesce(new.created_at, now()),
        now()
    )
    on conflict (room_id) where is_default do nothing;

    return new;
end;
$$;

drop trigger if exists room_channels_prepare_shape on public.room_channels;
create trigger room_channels_prepare_shape
before insert or update of room_id, name, channel_type, position, is_default, is_hidden, archived_at, archived_by
on public.room_channels
for each row execute function private.prepare_room_channel();

drop trigger if exists room_channels_protect_default_before_delete on public.room_channels;
create trigger room_channels_protect_default_before_delete
before delete on public.room_channels
for each row execute function private.protect_default_room_channel();

drop trigger if exists rooms_prevent_room_kind_change_after_channels on public.rooms;
create trigger rooms_prevent_room_kind_change_after_channels
before update of room_kind on public.rooms
for each row execute function private.prevent_room_kind_change_after_channels();

drop trigger if exists rooms_create_default_channel_after_insert on public.rooms;
create trigger rooms_create_default_channel_after_insert
after insert on public.rooms
for each row execute function private.create_default_room_channel();

-- Data migration: all rows are included, even archived or soft-deleted rooms,
-- because their retained message history must remain internally consistent.
insert into public.room_channels (
    room_id,
    name,
    name_key,
    channel_type,
    position,
    is_default,
    is_hidden,
    created_by,
    created_at,
    updated_at
)
select
    room.id,
    case when room.room_kind = 'direct' then 'direct' else 'general' end,
    case when room.room_kind = 'direct' then 'direct' else 'general' end,
    'text',
    0,
    true,
    room.room_kind = 'direct',
    room.created_by,
    coalesce(room.created_at, now()),
    now()
from public.rooms as room
where not exists (
    select 1
    from public.room_channels as channel
    where channel.room_id = room.id
      and channel.is_default
)
on conflict (room_id) where is_default do nothing;

-- Service-role-only channel lifecycle RPCs. They repeat the room and role
-- checks so an Edge API regression cannot create, edit, or archive channels
-- outside a live community room. Direct conversations deliberately have no
-- lifecycle surface beyond their hidden default channel.
create or replace function public.create_room_channel(
    p_room_id uuid,
    p_actor_id uuid,
    p_name text
)
returns public.room_channels
language plpgsql
security definer
set search_path = ''
as $$
declare
    source_room_kind text;
    actor_role text;
    next_position integer;
    created_channel public.room_channels%rowtype;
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
        raise exception 'Only a live community room can have named channels.';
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

    select coalesce(max(channel.position) + 1, 0)
      into next_position
      from public.room_channels as channel
     where channel.room_id = p_room_id
       and channel.archived_at is null;

    insert into public.room_channels (
        room_id,
        name,
        name_key,
        channel_type,
        position,
        is_default,
        is_hidden,
        created_by
    )
    values (
        p_room_id,
        p_name,
        lower(coalesce(p_name, '')),
        'text',
        next_position,
        false,
        false,
        p_actor_id
    )
    returning * into created_channel;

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
        'channel_created',
        jsonb_build_object(
            'channel_id', created_channel.id,
            'name', created_channel.name,
            'position', created_channel.position
        )
    );

    return created_channel;
end;
$$;

create or replace function public.update_room_channel(
    p_room_id uuid,
    p_channel_id uuid,
    p_actor_id uuid,
    p_name text,
    p_position integer default null
)
returns public.room_channels
language plpgsql
security definer
set search_path = ''
as $$
declare
    source_room_kind text;
    actor_role text;
    updated_channel public.room_channels%rowtype;
begin
    if not private.is_registered_auth_user(p_actor_id) then
        raise exception 'A registered Relay account is required.';
    end if;
    if p_position is not null and p_position < 0 then
        raise exception 'Channel position cannot be negative.';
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

    update public.room_channels as channel
    set
        name = coalesce(p_name, channel.name),
        position = coalesce(p_position, channel.position)
    where channel.room_id = p_room_id
      and channel.id = p_channel_id
      and channel.archived_at is null
    returning * into updated_channel;

    if not found then
        raise exception 'That channel is unavailable.';
    end if;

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
        'channel_updated',
        jsonb_build_object(
            'channel_id', updated_channel.id,
            'name', updated_channel.name,
            'position', updated_channel.position
        )
    );

    return updated_channel;
end;
$$;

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
-- Authoritative messages and safe Realtime projections.
-- ---------------------------------------------------------------------------

alter table public.messages
    add column if not exists channel_id uuid;

alter table public.message_events
    add column if not exists channel_id uuid;

alter table public.message_reaction_events
    add column if not exists channel_id uuid;

-- The durable AI job records the source channel as well. Room AI users remain
-- room-scoped, but a reply must land in the channel where it was mentioned.
alter table public.ai_reply_jobs
    add column if not exists channel_id uuid;

update public.messages as message
set channel_id = channel.id
from public.room_channels as channel
where channel.room_id = message.room_id
  and channel.is_default
  and message.channel_id is null;

update public.message_events as event
set channel_id = message.channel_id
from public.messages as message
where event.id = message.id
  and event.channel_id is null;

update public.message_reaction_events as event
set channel_id = message.channel_id
from public.messages as message
where event.message_id = message.id
  and event.channel_id is null;

update public.ai_reply_jobs as job
set channel_id = message.channel_id
from public.messages as message
where job.trigger_message_id = message.id
  and job.channel_id is null;

-- Fail before adding NOT NULL constraints if historical data could not be
-- mapped. A partial migration must never silently route history to a channel
-- in another room.
do $$
begin
    if exists (select 1 from public.messages where channel_id is null) then
        raise exception 'Every message must map to its room default channel.';
    end if;
    if exists (select 1 from public.message_events where channel_id is null) then
        raise exception 'Every safe message event must map to its source channel.';
    end if;
    if exists (select 1 from public.message_reaction_events where channel_id is null) then
        raise exception 'Every safe reaction event must map to its source channel.';
    end if;
    if exists (select 1 from public.ai_reply_jobs where channel_id is null) then
        raise exception 'Every AI reply job must map to its trigger channel.';
    end if;
end;
$$;

-- These indexes support both the new foreign keys and the channel timeline.
-- The full message index covers soft-deleted rows too, which is important for
-- foreign-key checks during archival and account-cleanup work.
create unique index if not exists messages_room_id_id_channel_id_key
    on public.messages (room_id, id, channel_id);

create index if not exists messages_room_channel_id_idx
    on public.messages (room_id, channel_id);

create index if not exists messages_room_channel_timeline_idx
    on public.messages (room_id, channel_id, created_at desc, id desc)
    where deleted_at is null;

create index if not exists message_events_room_channel_timeline_idx
    on public.message_events (room_id, channel_id, created_at desc, id desc);

create index if not exists message_reaction_events_room_channel_updated_idx
    on public.message_reaction_events (room_id, channel_id, updated_at desc);

create index if not exists ai_reply_jobs_room_channel_pending_idx
    on public.ai_reply_jobs (room_id, channel_id, created_at)
    where state in ('pending', 'processing');

alter table public.messages
    alter column channel_id set not null;

alter table public.message_events
    alter column channel_id set not null;

alter table public.message_reaction_events
    alter column channel_id set not null;

alter table public.ai_reply_jobs
    alter column channel_id set not null;

-- The default-channel fallback retains compatibility with older Edge Function
-- code during a rolling deployment. Explicit channel IDs are still checked
-- against the authoritative room/channel pair, and message placement is
-- immutable after insertion.
create or replace function private.assign_and_validate_message_channel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    source_room_kind text;
    source_channel_archived boolean;
begin
    if tg_op = 'UPDATE' then
        if new.room_id is distinct from old.room_id
           or new.channel_id is distinct from old.channel_id then
            raise exception 'A saved message cannot move between rooms or channels.';
        end if;
        return new;
    end if;

    select room.room_kind
      into source_room_kind
      from public.rooms as room
     where room.id = new.room_id
     for key share;

    if not found then
        raise exception 'That room is unavailable.';
    end if;

    if new.channel_id is null then
        select channel.id
          into new.channel_id
          from public.room_channels as channel
         where channel.room_id = new.room_id
           and channel.is_default
         for key share;
    end if;

    select channel.archived_at is not null
      into source_channel_archived
      from public.room_channels as channel
     where channel.room_id = new.room_id
       and channel.id = new.channel_id
     for key share;

    if not found then
        raise exception 'That channel does not belong to this room.';
    end if;
    if source_channel_archived then
        raise exception 'That channel is archived.';
    end if;

    if source_room_kind = 'direct' then
        perform 1
        from public.room_channels as channel
        where channel.room_id = new.room_id
          and channel.id = new.channel_id
          and channel.is_default
          and channel.is_hidden;

        if not found then
            raise exception 'Direct conversations require their hidden default channel.';
        end if;
    end if;

    return new;
end;
$$;

drop trigger if exists messages_assign_and_validate_channel on public.messages;
create trigger messages_assign_and_validate_channel
before insert or update of room_id, channel_id on public.messages
for each row execute function private.assign_and_validate_message_channel();

-- Composite foreign keys prevent room/channel spoofing in every durable path.
-- They are added NOT VALID first so new writes are protected immediately;
-- validation then verifies the completed backfill without a long exclusive
-- write lock. They are deferrable so an eventual hard room delete can cascade
-- its room, channels, messages, and projections in one transaction.
do $$
begin
    if not exists (
        select 1
        from pg_constraint
        where conname = 'messages_room_channel_fk'
          and conrelid = 'public.messages'::regclass
    ) then
        alter table public.messages
            add constraint messages_room_channel_fk
            foreign key (room_id, channel_id)
            references public.room_channels (room_id, id)
            deferrable initially deferred not valid;
    end if;

    if not exists (
        select 1
        from pg_constraint
        where conname = 'message_events_source_message_channel_fk'
          and conrelid = 'public.message_events'::regclass
    ) then
        alter table public.message_events
            add constraint message_events_source_message_channel_fk
            foreign key (room_id, id, channel_id)
            references public.messages (room_id, id, channel_id)
            deferrable initially deferred not valid;
    end if;

    if not exists (
        select 1
        from pg_constraint
        where conname = 'message_reaction_events_source_message_channel_fk'
          and conrelid = 'public.message_reaction_events'::regclass
    ) then
        alter table public.message_reaction_events
            add constraint message_reaction_events_source_message_channel_fk
            foreign key (room_id, message_id, channel_id)
            references public.messages (room_id, id, channel_id)
            deferrable initially deferred not valid;
    end if;

    if not exists (
        select 1
        from pg_constraint
        where conname = 'ai_reply_jobs_trigger_message_channel_fk'
          and conrelid = 'public.ai_reply_jobs'::regclass
    ) then
        alter table public.ai_reply_jobs
            add constraint ai_reply_jobs_trigger_message_channel_fk
            foreign key (room_id, trigger_message_id, channel_id)
            references public.messages (room_id, id, channel_id)
            deferrable initially deferred not valid;
    end if;
end;
$$;

alter table public.messages
    validate constraint messages_room_channel_fk;

alter table public.message_events
    validate constraint message_events_source_message_channel_fk;

alter table public.message_reaction_events
    validate constraint message_reaction_events_source_message_channel_fk;

alter table public.ai_reply_jobs
    validate constraint ai_reply_jobs_trigger_message_channel_fk;

-- Keep the browser-safe message projection channel-aware without publishing
-- any profile Auth UUID or granting access to the source messages table.
create or replace function private.capture_message_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if tg_op = 'UPDATE' then
        update public.message_events
        set
            body = case when new.deleted_at is null then new.body else 'Message removed.' end,
            edited_at = new.edited_at,
            deleted_at = new.deleted_at
        where id = new.id;

        return new;
    end if;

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
                then case when profile.account_kind = 'registered' then 'registered' else 'guest' end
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

    return new;
end;
$$;

-- The raw reaction table continues to contain the actor identity and stays
-- browser-inaccessible. Only its aggregate projection gains channel_id.
-- An archived channel keeps old aggregate history readable to active members,
-- but cannot receive a newly active reaction.
create or replace function private.validate_message_reaction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if tg_op = 'UPDATE'
       and (
           new.message_id is distinct from old.message_id
           or new.user_id is distinct from old.user_id
           or new.emoji is distinct from old.emoji
       ) then
        raise exception 'Reaction identity cannot change.';
    end if;

    if not private.is_registered_auth_user(new.user_id) then
        raise exception 'A registered Relay account is required to react.';
    end if;

    if new.active and exists (
        select 1
        from public.messages as message
        join public.room_channels as channel
          on channel.id = message.channel_id
         and channel.room_id = message.room_id
        where message.id = new.message_id
          and channel.archived_at is not null
    ) then
        raise exception 'That channel is archived.';
    end if;

    if not exists (
        select 1
        from public.messages as message
        join public.rooms as room on room.id = message.room_id
        join public.room_channels as channel
          on channel.id = message.channel_id
         and channel.room_id = message.room_id
        join public.room_members as membership
          on membership.room_id = message.room_id
         and membership.user_id = new.user_id
        where message.id = new.message_id
          and message.deleted_at is null
          and room.archived_at is null
          and room.deleted_at is null
          and membership.left_at is null
    ) then
        raise exception 'Join this active room before reacting.';
    end if;

    if exists (
        select 1
        from public.room_bans as ban
        join public.messages as message on message.room_id = ban.room_id
        where message.id = new.message_id
          and ban.user_id = new.user_id
          and ban.revoked_at is null
          and (ban.expires_at is null or ban.expires_at > now())
    ) then
        raise exception 'You no longer have access to this room.';
    end if;

    return new;
end;
$$;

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

    -- A physical message deletion cascades the raw reactions. The source
    -- message may already be gone, so there is no aggregate row to update.
    select message.room_id, message.channel_id
      into source_room_id, source_channel_id
      from public.messages as message
     where message.id = source_message_id;

    if source_room_id is null then
        if tg_op = 'DELETE' then return old; end if;
        return new;
    end if;

    -- Incrementing the stored aggregate remains atomic under concurrent
    -- reactions; no count/rewrite race is introduced by channel support.
    if reaction_delta <> 0 then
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

    if tg_op = 'DELETE' then return old; end if;
    return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Channel-aware deterministic room helpers.
-- ---------------------------------------------------------------------------

create or replace function private.enqueue_mentioned_room_helpers()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.message_kind <> 'user' or new.deleted_at is not null then
        return new;
    end if;

    insert into public.ai_reply_jobs (
        room_id,
        channel_id,
        trigger_message_id,
        ai_user_id,
        requested_by
    )
    select
        new.room_id,
        new.channel_id,
        new.id,
        bot.id,
        new.sender_id
    from public.rooms as room
    join public.room_ai_users as bot
      on bot.room_id = room.id
     and bot.enabled is true
    where room.id = new.room_id
      and room.archived_at is null
      and room.deleted_at is null
      and room.ai_user_enabled is true
      and new.body ~* ('(^|[^[:alnum:]_])@' || bot.handle || '($|[^[:alnum:]_])')
    on conflict (trigger_message_id, ai_user_id) do nothing;

    return new;
end;
$$;

create or replace function public.claim_ai_reply_job(
    p_room_id uuid,
    p_trigger_message_id uuid,
    p_lease_token uuid
)
returns table (
    job_id uuid,
    ai_user_id uuid,
    ai_display_name text,
    ai_handle text,
    trigger_body text,
    trigger_author_display_name text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
    -- A disabled/deleted helper must never be revived by a stale job. The
    -- channel match is explicit even though the composite foreign key already
    -- enforces it, keeping the worker's intent legible.
    update public.ai_reply_jobs as job
    set
        state = 'suppressed',
        completed_at = now(),
        error_code = 'helper_disabled'
    where job.room_id = p_room_id
      and job.trigger_message_id = p_trigger_message_id
      and job.state in ('pending', 'processing')
      and not exists (
          select 1
          from public.rooms as room
          join public.room_channels as channel
            on channel.id = job.channel_id
           and channel.room_id = room.id
           and channel.archived_at is null
          join public.room_ai_users as bot
            on bot.id = job.ai_user_id
           and bot.room_id = room.id
          join public.messages as source
            on source.id = job.trigger_message_id
           and source.room_id = room.id
           and source.channel_id = job.channel_id
           and source.message_kind = 'user'
           and source.deleted_at is null
          where room.id = job.room_id
            and room.archived_at is null
            and room.deleted_at is null
            and room.ai_user_enabled is true
            and bot.enabled is true
      );

    update public.ai_reply_jobs as job
    set
        state = 'failed',
        completed_at = now(),
        error_code = 'retry_limit'
    where job.room_id = p_room_id
      and job.trigger_message_id = p_trigger_message_id
      and job.state in ('pending', 'processing')
      and job.attempts >= 3;

    return query
    with candidate as (
        select job.id
        from public.ai_reply_jobs as job
        join public.rooms as room
          on room.id = job.room_id
        join public.room_channels as channel
          on channel.id = job.channel_id
         and channel.room_id = room.id
         and channel.archived_at is null
        join public.room_ai_users as bot
          on bot.id = job.ai_user_id
         and bot.room_id = room.id
        join public.messages as source
          on source.id = job.trigger_message_id
         and source.room_id = room.id
         and source.channel_id = job.channel_id
        where job.room_id = p_room_id
          and job.trigger_message_id = p_trigger_message_id
          and (
              job.state = 'pending'
              or (job.state = 'processing' and job.lease_expires_at <= now())
          )
          and job.attempts < 3
          and room.archived_at is null
          and room.deleted_at is null
          and room.ai_user_enabled is true
          and bot.enabled is true
          and source.message_kind = 'user'
          and source.deleted_at is null
        order by job.created_at, job.id
        limit 1
        for update of job skip locked
    ), claimed as (
        update public.ai_reply_jobs as job
        set
            state = 'processing',
            lease_token = p_lease_token,
            lease_expires_at = now() + interval '20 seconds',
            attempts = job.attempts + 1
        from candidate
        where job.id = candidate.id
        returning job.id, job.ai_user_id, job.trigger_message_id
    )
    select
        claimed.id,
        bot.id,
        bot.display_name,
        bot.handle,
        source.body,
        source.author_display_name
    from claimed
    join public.room_ai_users as bot on bot.id = claimed.ai_user_id
    join public.messages as source on source.id = claimed.trigger_message_id;
end;
$$;

create or replace function public.complete_ai_reply_job(
    p_job_id uuid,
    p_lease_token uuid,
    p_body text
)
returns table (
    completion_state text,
    message_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
    job public.ai_reply_jobs%rowtype;
    bot record;
    inserted_message_id uuid;
begin
    if p_body is null
       or char_length(btrim(p_body)) < 1
       or char_length(btrim(p_body)) > 2000 then
        raise exception 'Room helper response is invalid.';
    end if;

    select *
    into job
    from public.ai_reply_jobs
    where id = p_job_id
    for update;

    if not found
       or job.state <> 'processing'
       or job.lease_token is distinct from p_lease_token
       or job.lease_expires_at is null
       or job.lease_expires_at <= now() then
        return;
    end if;

    select
        room.id as room_id,
        bot.id as ai_user_id,
        bot.display_name,
        room.allow_author_colors
    into bot
    from public.rooms as room
    join public.room_channels as channel
      on channel.id = job.channel_id
     and channel.room_id = room.id
     and channel.archived_at is null
    join public.room_ai_users as bot
      on bot.id = job.ai_user_id
     and bot.room_id = room.id
    where room.id = job.room_id
      and room.archived_at is null
      and room.deleted_at is null
      and room.ai_user_enabled is true
      and bot.enabled is true;

    if not found then
        update public.ai_reply_jobs
        set
            state = 'suppressed',
            completed_at = now(),
            error_code = 'helper_disabled',
            lease_token = null,
            lease_expires_at = null
        where id = job.id;
        return query select 'suppressed'::text, null::uuid;
        return;
    end if;

    insert into public.messages (
        room_id,
        channel_id,
        sender_id,
        client_message_id,
        body,
        author_display_name,
        author_color_key,
        message_kind,
        ai_user_id
    )
    values (
        job.room_id,
        job.channel_id,
        null,
        job.reply_client_message_id,
        btrim(p_body),
        bot.display_name,
        case when bot.allow_author_colors then 'violet' else 'slate' end,
        'ai_user',
        bot.ai_user_id
    )
    on conflict (room_id, ai_user_id, client_message_id)
        where message_kind = 'ai_user'
    do nothing
    returning id into inserted_message_id;

    if inserted_message_id is null then
        select message.id
        into inserted_message_id
        from public.messages as message
        where message.room_id = job.room_id
          and message.channel_id = job.channel_id
          and message.ai_user_id = bot.ai_user_id
          and message.client_message_id = job.reply_client_message_id
          and message.message_kind = 'ai_user';
    end if;

    update public.ai_reply_jobs
    set
        state = 'completed',
        reply_message_id = inserted_message_id,
        completed_at = now(),
        error_code = null,
        lease_token = null,
        lease_expires_at = null
    where id = job.id;

    return query select 'completed'::text, inserted_message_id;
end;
$$;

-- All new helpers are private implementation details. Their only caller is
-- the service-role Edge Function; browser accounts keep their existing narrow
-- grants to the safe projection tables and receive no raw channel/job access.
revoke all on function
    private.prepare_room_channel(),
    private.protect_default_room_channel(),
    private.prevent_room_kind_change_after_channels(),
    private.create_default_room_channel(),
    private.assign_and_validate_message_channel(),
    private.capture_message_event(),
    private.capture_message_reaction_event(),
    private.enqueue_mentioned_room_helpers(),
    public.create_room_channel(uuid, uuid, text),
    public.update_room_channel(uuid, uuid, uuid, text, integer),
    public.archive_room_channel(uuid, uuid, uuid),
    public.claim_ai_reply_job(uuid, uuid, uuid),
    public.complete_ai_reply_job(uuid, uuid, text)
from public, anon, authenticated;

grant execute on function
    public.create_room_channel(uuid, uuid, text),
    public.update_room_channel(uuid, uuid, uuid, text, integer),
    public.archive_room_channel(uuid, uuid, uuid),
    public.claim_ai_reply_job(uuid, uuid, uuid),
    public.complete_ai_reply_job(uuid, uuid, text)
to service_role;
