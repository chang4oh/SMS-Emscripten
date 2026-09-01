-- Durable per-room read state backs Relay's account inbox without exposing
-- message bodies or read markers to the browser database roles.

create table if not exists public.room_read_states (
    room_id uuid not null references public.rooms(id) on delete cascade,
    user_id uuid not null references public.profiles(user_id) on delete cascade,
    last_read_at timestamptz not null default now(),
    primary key (room_id, user_id)
);

alter table public.room_read_states enable row level security;
revoke all on table public.room_read_states from public, anon, authenticated;

-- The inbox starts with the current user's active memberships, then joins a
-- room timeline. This index keeps that first lookup selective as accounts and
-- rooms grow.
create index if not exists room_members_active_user_room_inbox_idx
    on public.room_members (user_id, room_id, joined_at)
    where left_at is null;

-- The primary key already covers the room foreign key. This reverse index
-- keeps a profile deletion from scanning every room read marker.
create index if not exists room_read_states_user_id_idx
    on public.room_read_states (user_id, room_id);

create or replace function public.room_inbox_summary(p_user_id uuid)
returns table (
    room_id uuid,
    unread_count bigint,
    last_message_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
    select
        membership.room_id,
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
    left join public.room_read_states as read_state
      on read_state.room_id = membership.room_id
     and read_state.user_id = membership.user_id
    left join public.messages as message
      on message.room_id = membership.room_id
     and message.deleted_at is null
     and message.created_at >= membership.joined_at
    where membership.user_id = p_user_id
      and membership.left_at is null
    group by membership.room_id;
$$;

create or replace function public.mark_room_read(
    p_user_id uuid,
    p_room_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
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

    insert into public.room_read_states (room_id, user_id, last_read_at)
    values (p_room_id, p_user_id, now())
    on conflict (room_id, user_id) do update
    set last_read_at = greatest(public.room_read_states.last_read_at, excluded.last_read_at);
end;
$$;

revoke execute on function public.room_inbox_summary(uuid) from public, anon, authenticated;
revoke execute on function public.mark_room_read(uuid, uuid) from public, anon, authenticated;
grant execute on function public.room_inbox_summary(uuid) to service_role;
grant execute on function public.mark_room_read(uuid, uuid) to service_role;
