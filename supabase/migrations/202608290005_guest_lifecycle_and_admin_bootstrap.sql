-- Guest identities remain recoverable in the browser, but an inactive guest
-- must stop occupying rooms after 30 days. Messages are retained as history.
create extension if not exists pg_cron;

create or replace function private.expire_inactive_guest_memberships()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
    expired_count integer := 0;
begin
    update public.room_members as membership
    set
        left_at = now(),
        left_reason = 'guest_expired',
        left_by = null
    from public.profiles as profile
    join auth.users as auth_user on auth_user.id = profile.user_id
    where membership.user_id = profile.user_id
      and membership.left_at is null
      and auth_user.is_anonymous is true
      and auth_user.deleted_at is null
      and profile.last_seen_at < now() - interval '30 days';

    get diagnostics expired_count = row_count;

    -- Presence is only a short-lived online indicator. Trim disconnected
    -- browser sessions while this daily job is already running.
    delete from public.presence_heartbeats
    where last_seen_at < now() - interval '2 days';

    return expired_count;
end;
$$;

revoke all on function private.expire_inactive_guest_memberships() from public, anon, authenticated;

do $$
declare
    existing_job record;
begin
    for existing_job in
        select jobid
        from cron.job
        where jobname = 'relay-expire-inactive-guests'
    loop
        perform cron.unschedule(existing_job.jobid);
    end loop;

    perform cron.schedule(
        'relay-expire-inactive-guests',
        '17 3 * * *',
        $cron$select private.expire_inactive_guest_memberships();$cron$
    );
end;
$$;
