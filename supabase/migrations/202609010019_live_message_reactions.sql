-- Reactions keep the actor's Auth identity in a backend-only table. The
-- browser receives only an aggregate projection (message + emoji + count),
-- never another member's Auth UUID or reaction record.

create table if not exists public.message_reactions (
    message_id uuid not null references public.messages(id) on delete cascade,
    user_id uuid not null references public.profiles(user_id) on delete cascade,
    emoji text not null check (emoji in ('👍', '❤️', '😂', '🎉', '👀')),
    active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (message_id, user_id, emoji)
);

-- Serves aggregate rebuilds after a reaction mutation.
create index if not exists message_reactions_active_message_idx
    on public.message_reactions (message_id, emoji)
    where active;

-- Covers the complete profile foreign-key lifecycle, including inactive rows.
create index if not exists message_reactions_user_id_idx
    on public.message_reactions (user_id, message_id);

-- This is the only reaction table published to Realtime. One row per emoji
-- keeps subscription payloads small even when many people react to a message.
create table if not exists public.message_reaction_events (
    message_id uuid not null references public.messages(id) on delete cascade,
    room_id uuid not null references public.rooms(id) on delete cascade,
    emoji text not null check (emoji in ('👍', '❤️', '😂', '🎉', '👀')),
    reaction_count integer not null default 0 check (reaction_count >= 0),
    updated_at timestamptz not null default now(),
    primary key (message_id, emoji)
);

create index if not exists message_reaction_events_room_updated_idx
    on public.message_reaction_events (room_id, updated_at desc);

alter table public.message_reactions enable row level security;
alter table public.message_reaction_events enable row level security;
revoke all on table public.message_reactions from public, anon, authenticated;
revoke all on table public.message_reaction_events from public, anon, authenticated;

-- Defense in depth for the service-role function: even an accidental future
-- backend call cannot attach an anonymous, non-member, banned, deleted-room,
-- or deleted-message reaction.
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

    if not exists (
        select 1
        from public.messages as message
        join public.rooms as room on room.id = message.room_id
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

drop trigger if exists message_reactions_validate_access on public.message_reactions;
create trigger message_reactions_validate_access
before insert or update of message_id, user_id, emoji, active on public.message_reactions
for each row
execute function private.validate_message_reaction();

drop policy if exists message_reaction_events_select_registered_active_membership on public.message_reaction_events;
create policy message_reaction_events_select_registered_active_membership
on public.message_reaction_events
for select
to authenticated
using (
    coalesce(((select auth.jwt()) ->> 'is_anonymous'), 'true') = 'false'
    and private.is_registered_auth_user((select auth.uid()))
    and exists (
        select 1
        from public.messages as message
        where message.id = message_reaction_events.message_id
          and message.deleted_at is null
    )
    and exists (
        select 1
        from public.room_members as membership
        join public.rooms as room on room.id = membership.room_id
        where membership.room_id = message_reaction_events.room_id
          and membership.user_id = (select auth.uid())
          and membership.left_at is null
          and room.archived_at is null
          and room.deleted_at is null
    )
);

grant select on table public.message_reaction_events to authenticated;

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

    -- A physical message deletion cascades both tables. In that case the
    -- source message may already be gone and no aggregate upsert is needed.
    select message.room_id
      into source_room_id
      from public.messages as message
     where message.id = source_message_id;
    if source_room_id is null then
        if tg_op = 'DELETE' then return old; end if;
        return new;
    end if;

    -- Incrementing the existing aggregate in the conflict update is atomic;
    -- two people reacting concurrently cannot overwrite each other's count.
    if reaction_delta <> 0 then
        insert into public.message_reaction_events (
            message_id,
            room_id,
            emoji,
            reaction_count,
            updated_at
        ) values (
            source_message_id,
            source_room_id,
            source_emoji,
            greatest(reaction_delta, 0),
            now()
        )
        on conflict (message_id, emoji) do update
        set
            room_id = excluded.room_id,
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

drop trigger if exists message_reactions_capture_realtime_event on public.message_reactions;
create trigger message_reactions_capture_realtime_event
after insert or update of active or delete on public.message_reactions
for each row
execute function private.capture_message_reaction_event();

alter table public.message_reaction_events replica identity full;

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
        join pg_publication_rel as relation on relation.prpubid = publication.oid
        join pg_class as table_entry on table_entry.oid = relation.prrelid
        join pg_namespace as namespace on namespace.oid = table_entry.relnamespace
        where publication.pubname = 'supabase_realtime'
          and namespace.nspname = 'public'
          and table_entry.relname = 'message_reaction_events'
    ) then
        execute 'alter publication supabase_realtime add table public.message_reaction_events';
    end if;
end;
$$;

revoke all on function private.validate_message_reaction() from public, anon, authenticated;
revoke all on function private.capture_message_reaction_event() from public, anon, authenticated;
