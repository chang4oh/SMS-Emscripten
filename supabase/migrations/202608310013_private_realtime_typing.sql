-- Ephemeral typing is delivered through private Supabase Realtime Broadcast
-- topics. It is deliberately not stored in a Relay table, message history,
-- browser storage, or an Edge Function. Both receiving and sending require a
-- current registered membership in the exact room named by the topic.

alter table public.rooms
    add column if not exists typing_preview_enabled boolean not null default false;

comment on column public.rooms.typing_preview_enabled is
    'When true, members may receive a short unsent typing preview through ephemeral private Realtime Broadcast. The preview is never persisted.';

drop policy if exists relay_typing_broadcast_read on realtime.messages;
create policy relay_typing_broadcast_read
on realtime.messages
for select
to authenticated
using (
    extension = 'broadcast'
    and private is true
    and private.is_registered_auth_user((select auth.uid()))
    and exists (
        select 1
        from public.room_members as membership
        join public.rooms as room on room.id = membership.room_id
        where membership.user_id = (select auth.uid())
          and membership.left_at is null
          and room.archived_at is null
          and room.deleted_at is null
          and realtime.topic() = 'relay:room:' || membership.room_id::text || ':typing'
    )
);

drop policy if exists relay_typing_broadcast_write on realtime.messages;
create policy relay_typing_broadcast_write
on realtime.messages
for insert
to authenticated
with check (
    extension = 'broadcast'
    and private is true
    and event = 'typing'
    and private.is_registered_auth_user((select auth.uid()))
    and exists (
        select 1
        from public.room_members as membership
        join public.rooms as room on room.id = membership.room_id
        where membership.user_id = (select auth.uid())
          and membership.left_at is null
          and room.archived_at is null
          and room.deleted_at is null
          and realtime.topic() = 'relay:room:' || membership.room_id::text || ':typing'
    )
);
