-- Keep the auth.jwt() call itself as the cached scalar subquery so the
-- advisor recognizes the Realtime policies as init-plan friendly.

drop policy if exists channel_message_events_select_registered_active_membership
    on public.channel_message_events;
create policy channel_message_events_select_registered_active_membership
on public.channel_message_events
for select
to authenticated
using (
    coalesce((select auth.jwt()) ->> 'is_anonymous', 'true') = 'false'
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
    coalesce((select auth.jwt()) ->> 'is_anonymous', 'true') = 'false'
    and exists (
        select 1
        from public.room_members as membership
        where membership.room_id = channel_message_reaction_events.room_id
          and membership.user_id = (select auth.uid())
          and membership.left_at is null
    )
);
