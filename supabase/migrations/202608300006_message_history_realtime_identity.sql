-- Preserve an explicit account-kind snapshot in the safe Realtime projection
-- so incoming guest messages are labelled consistently before the member list
-- has finished loading. Keep the keyset timeline index in source control too:
-- it already exists in production, but a clean database bootstrap needs it.

alter table public.message_events
    add column if not exists author_account_kind text;

do $$
begin
    if not exists (
        select 1
        from pg_constraint
        where conname = 'message_events_author_account_kind_check'
          and conrelid = 'public.message_events'::regclass
    ) then
        alter table public.message_events
            add constraint message_events_author_account_kind_check
            check (author_account_kind in ('guest', 'registered') or author_account_kind is null);
    end if;
end;
$$;

update public.message_events as event
set author_account_kind = case
    when message.message_kind = 'user'
        then case when profile.account_kind = 'registered' then 'registered' else 'guest' end
    else null
end
from public.messages as message
left join public.profiles as profile on profile.user_id = message.sender_id
where event.id = message.id
  and event.author_account_kind is null;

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
        sender_unique_id,
        client_message_id,
        author_display_name,
        author_account_kind,
        author_color_key,
        message_kind,
        ai_user_id,
        body,
        created_at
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
        new.body,
        new.created_at
    from (values (1)) as source(value)
    left join public.profiles as profile on profile.user_id = new.sender_id
    on conflict (id) do nothing;

    return new;
end;
$$;

create index if not exists messages_room_timeline_idx
    on public.messages (room_id, created_at desc, id desc)
    where deleted_at is null;

revoke all on function private.capture_message_event() from public, anon, authenticated;
