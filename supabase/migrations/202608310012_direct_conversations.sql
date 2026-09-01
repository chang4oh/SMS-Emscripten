-- One-to-one conversations reuse the encrypted-at-rest Relay room/message
-- path, but are never discoverable or joinable by a room name. A direct
-- conversation can only be opened between accepted friends.

alter table public.rooms
    add column if not exists room_kind text not null default 'community';

do $$
begin
    if not exists (
        select 1
        from pg_constraint
        where conname = 'rooms_room_kind_check'
          and conrelid = 'public.rooms'::regclass
    ) then
        alter table public.rooms
            add constraint rooms_room_kind_check
            check (room_kind in ('community', 'direct'));
    end if;
end;
$$;

create index if not exists rooms_active_community_updated_idx
    on public.rooms (updated_at desc, id desc)
    where room_kind = 'community'
      and archived_at is null
      and deleted_at is null;

create table if not exists public.direct_conversations (
    room_id uuid primary key references public.rooms(id) on delete cascade,
    user_low uuid not null references public.profiles(user_id) on delete cascade,
    user_high uuid not null references public.profiles(user_id) on delete cascade,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    check (user_low <> user_high),
    check (user_low::text < user_high::text),
    unique (user_low, user_high)
);

create index if not exists direct_conversations_user_low_idx
    on public.direct_conversations (user_low, updated_at desc);

create index if not exists direct_conversations_user_high_idx
    on public.direct_conversations (user_high, updated_at desc);

alter table public.direct_conversations enable row level security;
revoke all on table public.direct_conversations from anon, authenticated;

-- This function is service-role-only. It repeats the friendship and account
-- checks so an Edge Function regression cannot create arbitrary direct rooms.
create or replace function public.create_direct_conversation(
    p_user_id uuid,
    p_peer_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    low_user_id uuid;
    high_user_id uuid;
    pair_key text;
    existing_room_id uuid;
    new_room_id uuid;
begin
    if p_user_id = p_peer_id then
        raise exception 'Choose another Relay account.';
    end if;

    if p_user_id::text < p_peer_id::text then
        low_user_id := p_user_id;
        high_user_id := p_peer_id;
    else
        low_user_id := p_peer_id;
        high_user_id := p_user_id;
    end if;

    if not private.is_registered_auth_user(low_user_id)
       or not private.is_registered_auth_user(high_user_id) then
        raise exception 'Direct conversations require registered Relay accounts.';
    end if;

    if not exists (
        select 1
        from public.friendships as friendship
        where friendship.user_low = low_user_id
          and friendship.user_high = high_user_id
          and friendship.status = 'accepted'
    ) then
        raise exception 'Become friends before starting a direct conversation.';
    end if;

    -- Serialize first creation for this pair without making unrelated direct
    -- conversations wait for each other.
    pair_key := low_user_id::text || ':' || high_user_id::text;
    perform pg_advisory_xact_lock(hashtextextended(pair_key, 0));

    select conversation.room_id
    into existing_room_id
    from public.direct_conversations as conversation
    where conversation.user_low = low_user_id
      and conversation.user_high = high_user_id;

    if found then
        if not exists (
            select 1
            from public.rooms
            where id = existing_room_id
              and archived_at is null
              and deleted_at is null
        ) then
            raise exception 'This direct conversation has been closed.';
        end if;
        update public.direct_conversations
        set updated_at = now()
        where room_id = existing_room_id;
        return existing_room_id;
    end if;

    insert into public.rooms (
        name,
        access_mode,
        assistant_enabled,
        ai_user_enabled,
        allow_author_colors,
        created_by,
        room_kind
    )
    values (
        'direct-' || replace(gen_random_uuid()::text, '-', ''),
        'private',
        false,
        false,
        true,
        p_user_id,
        'direct'
    )
    returning id into new_room_id;

    insert into public.direct_conversations (room_id, user_low, user_high)
    values (new_room_id, low_user_id, high_user_id);

    insert into public.room_members (room_id, user_id, role)
    values
        (new_room_id, low_user_id, 'member'),
        (new_room_id, high_user_id, 'member');

    return new_room_id;
end;
$$;

revoke all on function public.create_direct_conversation(uuid, uuid)
    from public, anon, authenticated;
grant execute on function public.create_direct_conversation(uuid, uuid)
    to service_role;
