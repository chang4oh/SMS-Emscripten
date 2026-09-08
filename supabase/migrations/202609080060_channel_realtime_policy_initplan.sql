-- Evaluate authenticated identity claims once per Realtime query instead of
-- once per projected event row. The membership check remains unchanged.

drop policy if exists channel_message_events_select_registered_active_membership
    on public.channel_message_events;
create policy channel_message_events_select_registered_active_membership
on public.channel_message_events
for select
to authenticated
using (
    (select coalesce(auth.jwt() ->> 'is_anonymous', 'true') = 'false')
    and exists (
        select 1
        from public.room_members as membership
        where membership.room_id = channel_message_events.room_id
          and membership.user_id = (select auth.uid())
          and membership.left_at is null
    )
);

drop policy if exists channel_message_reaction_events_select_registered_active_membership
    on public.channel_message_reaction_events;
create policy channel_message_reaction_events_select_registered_active_membership
on public.channel_message_reaction_events
for select
to authenticated
using (
    (select coalesce(auth.jwt() ->> 'is_anonymous', 'true') = 'false')
    and exists (
        select 1
        from public.room_members as membership
        where membership.room_id = channel_message_reaction_events.room_id
          and membership.user_id = (select auth.uid())
          and membership.left_at is null
    )
);
