-- The browser talks to the chat Edge Function. It does not need direct write
-- access to the chat tables, and Realtime receives a deliberately safe event
-- row rather than the table that contains Auth user IDs.

create table if not exists public.message_events (
    id uuid primary key references public.messages(id) on delete cascade,
    room_id uuid not null references public.rooms(id) on delete cascade,
    sender_public_id text,
    author_display_name text not null,
    body text not null,
    created_at timestamptz not null
);

alter table public.message_events enable row level security;

drop policy if exists message_events_select_active_membership on public.message_events;
create policy message_events_select_active_membership
on public.message_events
for select
to authenticated
using (
    exists (
        select 1
        from public.room_members as membership
        where membership.room_id = message_events.room_id
          and membership.user_id = (select auth.uid())
          and membership.left_at is null
    )
);

create or replace function private.capture_message_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    insert into public.message_events (
        id,
        room_id,
        sender_public_id,
        author_display_name,
        body,
        created_at
    )
    select
        new.id,
        new.room_id,
        profile.public_id,
        new.author_display_name,
        new.body,
        new.created_at
    from public.profiles as profile
    where profile.user_id = new.sender_id
    on conflict (id) do nothing;

    return new;
end;
$$;

revoke all on function private.capture_message_event() from public, anon, authenticated;

drop trigger if exists messages_capture_realtime_event on public.messages;
create trigger messages_capture_realtime_event
after insert on public.messages
for each row
execute function private.capture_message_event();

insert into public.message_events (
    id,
    room_id,
    sender_public_id,
    author_display_name,
    body,
    created_at
)
select
    message.id,
    message.room_id,
    profile.public_id,
    message.author_display_name,
    message.body,
    message.created_at
from public.messages as message
left join public.profiles as profile on profile.user_id = message.sender_id
on conflict (id) do nothing;

do $$
begin
    if exists (
        select 1
        from pg_publication as publication
        join pg_publication_rel as publication_relation on publication_relation.prpubid = publication.oid
        join pg_class as relation on relation.oid = publication_relation.prrelid
        join pg_namespace as namespace on namespace.oid = relation.relnamespace
        where publication.pubname = 'supabase_realtime'
          and namespace.nspname = 'public'
          and relation.relname = 'messages'
    ) then
        execute 'alter publication supabase_realtime drop table public.messages';
    end if;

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
          and relation.relname = 'message_events'
    ) then
        execute 'alter publication supabase_realtime add table public.message_events';
    end if;
end;
$$;

revoke all privileges on table
    public.profiles,
    public.profile_aliases,
    public.rooms,
    public.room_passwords,
    public.room_members,
    public.messages,
    public.message_events
from anon, authenticated;

-- The Realtime policy checks the caller's own membership row and publishes
-- only the safe message event fields above.
grant select on table public.room_members, public.message_events to authenticated;

alter default privileges for role postgres in schema public
revoke all on tables from anon, authenticated;
