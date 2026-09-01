-- This intentionally small status payload is safe for every signed-in Relay
-- member. Sensitive account totals and all retention metrics remain in the
-- owner/admin-only platform_metrics routine.

create or replace function public.relay_service_status()
returns jsonb
language sql
security definer
set search_path = ''
as $$
    select jsonb_build_object(
        'online_members', (
            select count(*)
            from public.profiles as profile
            join auth.users as auth_user on auth_user.id = profile.user_id
            where auth_user.is_anonymous is false
              and auth_user.deleted_at is null
              and profile.last_seen_at >= now() - interval '2 minutes'
        ),
        'public_rooms', (
            select count(*)
            from public.rooms
            where room_kind = 'community'
              and access_mode = 'public'
              and archived_at is null
              and deleted_at is null
        )
    );
$$;

revoke all on function public.relay_service_status() from public, anon, authenticated;
grant execute on function public.relay_service_status() to service_role;
