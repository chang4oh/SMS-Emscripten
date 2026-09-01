-- Keep Relay's safe Realtime projection in sync when a saved message is
-- corrected or removed. Browser clients still never receive direct access to
-- the authoritative messages table.

alter table public.messages
    add column if not exists deleted_by uuid references public.profiles(user_id) on delete set null;

alter table public.message_events
    add column if not exists edited_at timestamptz,
    add column if not exists deleted_at timestamptz;

-- Existing rows are projected exactly once so a new subscriber sees the same
-- state as a member who stayed connected through an edit or removal.
update public.message_events as event
set
    body = case when message.deleted_at is null then message.body else 'Message removed.' end,
    edited_at = message.edited_at,
    deleted_at = message.deleted_at
from public.messages as message
where event.id = message.id
  and (
      event.edited_at is distinct from message.edited_at
      or event.deleted_at is distinct from message.deleted_at
      or (message.deleted_at is not null and event.body is distinct from 'Message removed.')
  );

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

drop trigger if exists messages_capture_realtime_event on public.messages;
create trigger messages_capture_realtime_event
after insert or update of body, edited_at, deleted_at on public.messages
for each row
execute function private.capture_message_event();

-- A complete old/new row keeps update events predictable for the private
-- Realtime subscriber while the table's RLS policy still limits recipients to
-- active room members.
alter table public.message_events replica identity full;

revoke all on function private.capture_message_event() from public, anon, authenticated;
