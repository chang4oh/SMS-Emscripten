create or replace function public.complete_non_google_identity_archive(p_user_id uuid, p_error text default null)
returns boolean
language plpgsql security definer set search_path='' as $$
declare
  identity_retired boolean;
begin
  select exists(
    select 1 from auth.users u
    where u.id = p_user_id and u.deleted_at is not null
  ) into identity_retired;

  if identity_retired then
    update private.non_google_login_archives
    set identity_retired_at = coalesce(identity_retired_at, clock_timestamp()),
        last_error = null
    where user_id = p_user_id;
  else
    update private.non_google_login_archives
    set last_error = left(coalesce(nullif(p_error, ''), 'Authentication identity retirement is pending.'), 240)
    where user_id = p_user_id;
  end if;

  return identity_retired;
end;
$$;

revoke all on function public.complete_non_google_identity_archive(uuid, text) from public, anon, authenticated;
grant execute on function public.complete_non_google_identity_archive(uuid, text) to service_role;

alter policy channel_message_events_select_registered_active_membership on public.channel_message_events
using (
  coalesce(((select auth.jwt()) ->> 'is_anonymous'), 'true') = 'false'
  and private.is_registered_auth_user((select auth.uid()))
  and exists (
    select 1 from public.room_members membership
    where membership.room_id = channel_message_events.room_id
      and membership.user_id = (select auth.uid())
      and membership.left_at is null
  )
);

alter policy channel_message_reaction_events_select_registered_active_member on public.channel_message_reaction_events
using (
  coalesce(((select auth.jwt()) ->> 'is_anonymous'), 'true') = 'false'
  and private.is_registered_auth_user((select auth.uid()))
  and exists (
    select 1 from public.room_members membership
    where membership.room_id = channel_message_reaction_events.room_id
      and membership.user_id = (select auth.uid())
      and membership.left_at is null
  )
);

alter policy message_events_select_registered_active_membership on public.message_events
using (
  coalesce((select auth.jwt() ->> 'is_anonymous'), 'true') = 'false'
  and private.is_registered_auth_user((select auth.uid()))
  and exists (
    select 1 from public.room_members membership
    where membership.room_id = message_events.room_id
      and membership.user_id = (select auth.uid())
      and membership.left_at is null
  )
);

alter policy messages_select_registered_active_membership on public.messages
using (
  coalesce((select auth.jwt() ->> 'is_anonymous'), 'true') = 'false'
  and private.is_registered_auth_user((select auth.uid()))
  and exists (
    select 1 from public.room_members membership
    where membership.room_id = messages.room_id
      and membership.user_id = (select auth.uid())
      and membership.left_at is null
  )
);

alter policy profile_aliases_select_registered_self on public.profile_aliases
using (
  coalesce((select auth.jwt() ->> 'is_anonymous'), 'true') = 'false'
  and private.is_registered_auth_user((select auth.uid()))
  and (select auth.uid()) = user_id
);

alter policy profiles_select_registered_self on public.profiles
using (
  coalesce((select auth.jwt() ->> 'is_anonymous'), 'true') = 'false'
  and private.is_registered_auth_user((select auth.uid()))
  and (select auth.uid()) = user_id
);

alter policy room_members_select_registered_self on public.room_members
using (
  coalesce((select auth.jwt() ->> 'is_anonymous'), 'true') = 'false'
  and private.is_registered_auth_user((select auth.uid()))
  and (select auth.uid()) = user_id
);

alter policy rooms_select_registered_active_membership on public.rooms
using (
  coalesce((select auth.jwt() ->> 'is_anonymous'), 'true') = 'false'
  and private.is_registered_auth_user((select auth.uid()))
  and exists (
    select 1 from public.room_members membership
    where membership.room_id = rooms.id
      and membership.user_id = (select auth.uid())
      and membership.left_at is null
  )
);
