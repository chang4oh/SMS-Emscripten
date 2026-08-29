-- Preserve the client-generated message key in the safe Realtime event so an
-- optimistic browser message can be replaced instead of duplicated.

alter table public.message_events
add column if not exists client_message_id uuid;

update public.message_events as event
set client_message_id = message.client_message_id
from public.messages as message
where message.id = event.id
  and event.client_message_id is null;

alter table public.message_events
alter column client_message_id set not null;

create unique index if not exists message_events_room_client_message_id_key
on public.message_events (room_id, client_message_id);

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
        client_message_id,
        author_display_name,
        body,
        created_at
    )
    select
        new.id,
        new.room_id,
        profile.public_id,
        new.client_message_id,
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
