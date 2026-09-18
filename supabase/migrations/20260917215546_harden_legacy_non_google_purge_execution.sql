-- A permanent legacy-account purge must block a claimed account before data is
-- changed. This prevents an old access token from sending or reading Relay
-- data while the owner-only hard-deletion action is in progress.
alter table public.profiles
  add column if not exists non_google_login_purge_started_at timestamptz;

create index if not exists profiles_non_google_login_purge_started_idx
  on public.profiles (non_google_login_purge_started_at)
  where non_google_login_purge_started_at is not null;

create or replace function private.is_registered_auth_user(p_user_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from auth.users u join public.profiles p on p.user_id=u.id
 where u.id=p_user_id and u.deleted_at is null and u.is_anonymous is false
 and p.deletion_requested_at is null and p.non_google_login_archived_at is null
 and p.non_google_login_purge_started_at is null and p.suspended_at is null
 and not exists(select 1 from private.platform_email_bans b where b.email=lower(btrim(u.email))));
$$;

create or replace function public.platform_access_status(p_user_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
select jsonb_build_object(
 'blocked',
 exists(select 1 from public.profiles where user_id=p_user_id and (
   suspended_at is not null or non_google_login_archived_at is not null
   or non_google_login_purge_started_at is not null
 ))
 or exists(select 1 from auth.users u join private.platform_email_bans b on b.email=lower(btrim(u.email)) where u.id=p_user_id),
 'archived_non_google_login',
 exists(select 1 from public.profiles where user_id=p_user_id and non_google_login_archived_at is not null),
 'legacy_purge_in_progress',
 exists(select 1 from public.profiles where user_id=p_user_id and non_google_login_purge_started_at is not null)
);
$$;

create or replace function public.claim_legacy_non_google_account_purges(p_limit integer default 100)
returns table(account_id uuid)
language plpgsql security definer set search_path='' as $$
declare
  safe_limit integer := greatest(1, least(coalesce(p_limit, 100), 100));
begin
  -- If an account acquired Google identity before a retry, discard its stale
  -- queue entry and restore the access marker. Google accounts are never
  -- legacy-purge candidates.
  with invalid as (
    select q.user_id
    from private.legacy_non_google_purge_queue q
    where not exists (
      select 1
      from auth.users u
      join public.profiles p on p.user_id = u.id
      where u.id = q.user_id
        and u.deleted_at is null
        and p.deletion_requested_at is null
        and not exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'google')
        and not exists (select 1 from public.site_admins a where a.user_id = u.id)
    )
  )
  update public.profiles p
  set non_google_login_purge_started_at = null
  from invalid i
  where p.user_id = i.user_id;

  delete from private.legacy_non_google_purge_queue q
  where not exists (
    select 1
    from auth.users u
    join public.profiles p on p.user_id = u.id
    where u.id = q.user_id
      and u.deleted_at is null
      and p.deletion_requested_at is null
      and not exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'google')
      and not exists (select 1 from public.site_admins a where a.user_id = u.id)
  );

  insert into private.legacy_non_google_purge_queue (user_id)
  select u.id
  from auth.users u
  join public.profiles p on p.user_id = u.id
  where u.deleted_at is null
    and p.deletion_requested_at is null
    and not exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'google')
    and not exists (select 1 from public.site_admins a where a.user_id = u.id)
  on conflict on constraint legacy_non_google_purge_queue_pkey do nothing;

  return query
  with candidates as (
    select q.user_id
    from private.legacy_non_google_purge_queue q
    join auth.users u on u.id = q.user_id
    join public.profiles p on p.user_id = u.id
    where (q.state = 'pending' or (q.state = 'processing' and q.claimed_at < clock_timestamp() - interval '10 minutes'))
      and u.deleted_at is null
      and p.deletion_requested_at is null
      and not exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'google')
      and not exists (select 1 from public.site_admins a where a.user_id = u.id)
    order by u.created_at
    limit safe_limit
    for update of q, u skip locked
  ), claimed as (
    update private.legacy_non_google_purge_queue q
    set state = 'processing',
        claimed_at = clock_timestamp(),
        attempts = q.attempts + 1,
        last_error = null
    from candidates c
    where q.user_id = c.user_id
    returning q.user_id as claimed_account_id
  ), marked as (
    update public.profiles p
    set non_google_login_purge_started_at = coalesce(p.non_google_login_purge_started_at, clock_timestamp())
    from claimed c
    where p.user_id = c.claimed_account_id
      and p.deletion_requested_at is null
      and exists (select 1 from auth.users u where u.id = p.user_id and u.deleted_at is null)
      and not exists (select 1 from auth.identities i where i.user_id = p.user_id and i.provider = 'google')
      and not exists (select 1 from public.site_admins a where a.user_id = p.user_id)
    returning p.user_id as marked_account_id
  ), restored as (
    update public.profiles p
    set non_google_login_purge_started_at = null
    where p.user_id in (select c.user_id from candidates c)
      and not exists (select 1 from marked m where m.marked_account_id = p.user_id)
    returning p.user_id
  ), discarded as (
    delete from private.legacy_non_google_purge_queue q
    where q.user_id in (select r.user_id from restored r)
    returning q.user_id
  )
  select m.marked_account_id from marked m;
end;
$$;

create or replace function public.prepare_legacy_non_google_account_purge(p_user_id uuid)
returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  is_eligible boolean;
  result jsonb;
begin
  -- Lock the Auth row during the database phase. The edge function also
  -- rechecks identities immediately before hard deletion.
  perform 1
  from auth.users u
  join public.profiles p on p.user_id = u.id
  where u.id = p_user_id
  for update of u, p;

  select exists(
    select 1
    from auth.users u
    join public.profiles p on p.user_id = u.id
    where u.id = p_user_id
      and u.deleted_at is null
      and p.deletion_requested_at is null
      and p.non_google_login_purge_started_at is not null
      and not exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'google')
      and not exists (select 1 from public.site_admins a where a.user_id = u.id)
  ) into is_eligible;

  if not is_eligible then
    update public.profiles
    set non_google_login_purge_started_at = null
    where user_id = p_user_id;
    delete from private.legacy_non_google_purge_queue where user_id = p_user_id;
    return jsonb_build_object('ready', false);
  end if;

  with removed_room_audit as (
    delete from public.room_moderation_events
    where actor_id = p_user_id or subject_user_id = p_user_id
    returning id
  ), removed_admin_audit as (
    delete from public.site_admin_audit
    where actor_id = p_user_id or target_user_id = p_user_id
    returning id
  ), removed_safety_audit as (
    delete from private.platform_safety_events
    where user_id = p_user_id or actor_id = p_user_id
    returning id
  ), removed_maintenance_audit as (
    delete from private.relay_maintenance_audit
    where actor_id = p_user_id
    returning id
  ), owned_rooms as (
    update public.rooms r
    set closed_at = coalesce(r.closed_at, clock_timestamp()),
        closed_reason = coalesce(r.closed_reason, 'Closed when a legacy non-Google account was permanently removed.'),
        archived_at = coalesce(r.archived_at, clock_timestamp()),
        deleted_at = coalesce(r.deleted_at, clock_timestamp()),
        updated_at = clock_timestamp()
    where r.created_by = p_user_id and r.deleted_at is null
    returning r.id
  ), departed_directs as (
    delete from public.direct_conversations d
    where d.user_low = p_user_id or d.user_high = p_user_id
    returning d.room_id
  ), closed_directs as (
    update public.rooms r
    set closed_at = coalesce(r.closed_at, clock_timestamp()),
        closed_reason = coalesce(r.closed_reason, 'Closed when a direct-chat participant was permanently removed.'),
        archived_at = coalesce(r.archived_at, clock_timestamp()),
        deleted_at = coalesce(r.deleted_at, clock_timestamp()),
        updated_at = clock_timestamp()
    where r.id in (select d.room_id from departed_directs d) and r.deleted_at is null
    returning r.id
  ), removed_messages as (
    delete from public.messages m where m.sender_id = p_user_id returning m.id
  ), closed_rooms as (
    select id from owned_rooms
    union
    select id from closed_directs
  )
  select jsonb_build_object(
    'ready', true,
    'messages_removed', (select count(*) from removed_messages),
    'rooms_closed', (select count(*) from closed_rooms)
  ) into result;

  return result;
end;
$$;

create or replace function public.release_legacy_non_google_account_purge(p_user_id uuid, p_error text)
returns boolean
language plpgsql security definer set search_path='' as $$
declare
  released boolean;
begin
  update public.profiles
  set non_google_login_purge_started_at = null
  where user_id = p_user_id;

  update private.legacy_non_google_purge_queue
  set state = 'pending', claimed_at = null, last_error = left(coalesce(nullif(p_error, ''), 'Purge needs a retry.'), 240)
  where user_id = p_user_id;
  released := found;
  return released;
end;
$$;

create or replace function public.retry_legacy_non_google_account_purge(p_user_id uuid, p_error text)
returns boolean
language plpgsql security definer set search_path='' as $$
begin
  update private.legacy_non_google_purge_queue
  set state = 'pending', claimed_at = null, last_error = left(coalesce(nullif(p_error, ''), 'Purge needs a retry.'), 240)
  where user_id = p_user_id;
  return found;
end;
$$;

revoke all on function private.is_registered_auth_user(uuid) from public, anon, authenticated;
revoke all on function public.platform_access_status(uuid) from public, anon, authenticated;
revoke all on function public.claim_legacy_non_google_account_purges(integer) from public, anon, authenticated;
revoke all on function public.prepare_legacy_non_google_account_purge(uuid) from public, anon, authenticated;
revoke all on function public.release_legacy_non_google_account_purge(uuid, text) from public, anon, authenticated;
revoke all on function public.retry_legacy_non_google_account_purge(uuid, text) from public, anon, authenticated;
grant execute on function public.platform_access_status(uuid) to service_role;
grant execute on function public.claim_legacy_non_google_account_purges(integer) to service_role;
grant execute on function public.prepare_legacy_non_google_account_purge(uuid) to service_role;
grant execute on function public.release_legacy_non_google_account_purge(uuid, text) to service_role;
grant execute on function public.retry_legacy_non_google_account_purge(uuid, text) to service_role;
