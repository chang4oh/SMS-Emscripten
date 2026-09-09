-- Durable per-channel read state
--
-- A room is the permission boundary, but every community channel is a
-- separate conversation. Keep a read marker per channel so opening #general
-- never clears unread messages in a sibling channel. Direct messages have a
-- single hidden default channel and naturally keep their one-conversation
-- behavior.

create table if not exists public.channel_read_states (
    room_id uuid not null,
    channel_id uuid not null,
    user_id uuid not null references public.profiles(user_id) on delete cascade,
    last_read_at timestamptz not null default now(),
    primary key (room_id, channel_id, user_id),
    constraint channel_read_states_room_channel_fk
        foreign key (room_id, channel_id)
        references public.room_channels (room_id, id)
        on delete cascade
);

alter table public.channel_read_states enable row level security;
revoke all on table public.channel_read_states from public, anon, authenticated;

-- The primary key covers the room/channel foreign key. This reverse index
-- keeps profile cleanup and any account-scoped operational lookup selective.
create index if not exists channel_read_states_user_room_channel_idx
    on public.channel_read_states (user_id, room_id, channel_id)
    include (last_read_at);

-- Preserve the old room-wide read position as the initial state for every
-- existing channel. That avoids showing a misleading burst of historical
-- unread messages when this migration first reaches production. From this
-- point on, each channel advances independently.
insert into public.channel_read_states (
    room_id,
    channel_id,
    user_id,
    last_read_at
)
select
    membership.room_id,
    channel.id,
    membership.user_id,
    greatest(room_state.last_read_at, membership.joined_at)
from public.room_read_states as room_state
join public.room_members as membership
  on membership.room_id = room_state.room_id
 and membership.user_id = room_state.user_id
 and membership.left_at is null
join public.room_channels as channel
  on channel.room_id = membership.room_id
on conflict (room_id, channel_id, user_id) do update
set last_read_at = greatest(
    public.channel_read_states.last_read_at,
    excluded.last_read_at
);

create or replace function public.channel_inbox_summary(p_user_id uuid)
returns table (
    room_id uuid,
    channel_id uuid,
    unread_count bigint,
    last_message_at timestamptz
)
language sql
stable
security definer
set search_path to pg_catalog, pg_temp
as $$
    select
        membership.room_id,
        channel.id as channel_id,
        count(message.id) filter (
            where message.sender_id is distinct from p_user_id
              and message.created_at > greatest(
                  coalesce(read_state.last_read_at, membership.joined_at),
                  membership.joined_at
              )
        )::bigint as unread_count,
        max(message.created_at) as last_message_at
    from public.room_members as membership
    join public.rooms as room
      on room.id = membership.room_id
     and room.archived_at is null
     and room.deleted_at is null
    join public.room_channels as channel
      on channel.room_id = membership.room_id
     and channel.archived_at is null
    left join public.channel_read_states as read_state
      on read_state.room_id = membership.room_id
     and read_state.channel_id = channel.id
     and read_state.user_id = membership.user_id
    left join public.messages as message
      on message.room_id = membership.room_id
     and message.channel_id = channel.id
     and message.deleted_at is null
     and message.created_at >= membership.joined_at
    where membership.user_id = p_user_id
      and membership.left_at is null
      and private.is_registered_auth_user(p_user_id)
    group by membership.room_id, channel.id;
$$;

-- Keep the legacy room-shaped function valid for older browser tabs. It now
-- derives its badge from the authoritative channel-level markers.
create or replace function public.room_inbox_summary(p_user_id uuid)
returns table (
    room_id uuid,
    unread_count bigint,
    last_message_at timestamptz
)
language sql
stable
security definer
set search_path to pg_catalog, pg_temp
as $$
    select
        channel_summary.room_id,
        sum(channel_summary.unread_count)::bigint as unread_count,
        max(channel_summary.last_message_at) as last_message_at
    from public.channel_inbox_summary(p_user_id) as channel_summary
    group by channel_summary.room_id;
$$;

create or replace function public.mark_channel_read(
    p_user_id uuid,
    p_room_id uuid,
    p_channel_id uuid
)
returns void
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    marker_at timestamptz := now();
begin
    if not private.is_registered_auth_user(p_user_id) then
        raise exception 'A registered Relay account is required.';
    end if;

    if not exists (
        select 1
        from public.room_members as membership
        join public.rooms as room
          on room.id = membership.room_id
        join public.room_channels as channel
          on channel.room_id = membership.room_id
         and channel.id = p_channel_id
        where membership.room_id = p_room_id
          and membership.user_id = p_user_id
          and membership.left_at is null
          and room.archived_at is null
          and room.deleted_at is null
    ) then
        raise exception 'That channel is unavailable.';
    end if;

    insert into public.channel_read_states (
        room_id,
        channel_id,
        user_id,
        last_read_at
    )
    values (p_room_id, p_channel_id, p_user_id, marker_at)
    on conflict (room_id, channel_id, user_id) do update
    set last_read_at = greatest(
        public.channel_read_states.last_read_at,
        excluded.last_read_at
    );
end;
$$;

-- Old browser tabs know only about rooms. Marking every channel read preserves
-- their prior room-wide behavior without weakening the new channel-scoped API.
create or replace function public.mark_room_read(
    p_user_id uuid,
    p_room_id uuid
)
returns void
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    marker_at timestamptz := now();
begin
    if not private.is_registered_auth_user(p_user_id) then
        raise exception 'A registered Relay account is required.';
    end if;

    if not exists (
        select 1
        from public.room_members as membership
        join public.rooms as room on room.id = membership.room_id
        where membership.room_id = p_room_id
          and membership.user_id = p_user_id
          and membership.left_at is null
          and room.archived_at is null
          and room.deleted_at is null
    ) then
        raise exception 'That room is unavailable.';
    end if;

    insert into public.room_read_states (
        room_id,
        user_id,
        last_read_at
    )
    values (p_room_id, p_user_id, marker_at)
    on conflict (room_id, user_id) do update
    set last_read_at = greatest(
        public.room_read_states.last_read_at,
        excluded.last_read_at
    );

    insert into public.channel_read_states (
        room_id,
        channel_id,
        user_id,
        last_read_at
    )
    select
        p_room_id,
        channel.id,
        p_user_id,
        marker_at
    from public.room_channels as channel
    where channel.room_id = p_room_id
    on conflict (room_id, channel_id, user_id) do update
    set last_read_at = greatest(
        public.channel_read_states.last_read_at,
        excluded.last_read_at
    );
end;
$$;

revoke all on function public.channel_inbox_summary(uuid) from public, anon, authenticated;
revoke all on function public.mark_channel_read(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.room_inbox_summary(uuid) from public, anon, authenticated;
revoke all on function public.mark_room_read(uuid, uuid) from public, anon, authenticated;

grant execute on function public.channel_inbox_summary(uuid) to service_role;
grant execute on function public.mark_channel_read(uuid, uuid, uuid) to service_role;
grant execute on function public.room_inbox_summary(uuid) to service_role;
grant execute on function public.mark_room_read(uuid, uuid) to service_role;
