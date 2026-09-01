-- Keep the Realtime typing authorization legible to both PostgreSQL and the
-- Supabase security advisor. The JWT guard is redundant with the authoritative
-- Auth lookup below, but makes anonymous-session denial explicit at policy
-- evaluation time.

drop policy if exists relay_typing_broadcast_read on realtime.messages;
create policy relay_typing_broadcast_read
on realtime.messages
for select
to authenticated
using (
    extension = 'broadcast'
    and private is true
    and coalesce((select auth.jwt() ->> 'is_anonymous'), 'true') = 'false'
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
    and coalesce((select auth.jwt() ->> 'is_anonymous'), 'true') = 'false'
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

-- These support the audit and closure foreign keys without exposing either
-- table to browser access.
create index if not exists rooms_closed_by_idx
    on public.rooms (closed_by)
    where closed_by is not null;

create index if not exists site_admin_audit_actor_idx
    on public.site_admin_audit (actor_id)
    where actor_id is not null;

create index if not exists site_admin_audit_target_idx
    on public.site_admin_audit (target_user_id)
    where target_user_id is not null;
