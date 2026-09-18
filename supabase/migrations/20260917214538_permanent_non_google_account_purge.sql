create table if not exists private.legacy_non_google_purge_queue (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state text not null default 'pending' check (state in ('pending', 'processing')),
  claimed_at timestamptz,
  attempts integer not null default 0 check (attempts >= 0),
  last_error text
);

alter table private.legacy_non_google_purge_queue enable row level security;
revoke all on table private.legacy_non_google_purge_queue from public, anon, authenticated;
create index if not exists legacy_non_google_purge_queue_claim_idx
  on private.legacy_non_google_purge_queue (state, claimed_at, user_id);

create or replace function public.legacy_non_google_purge_summary()
returns jsonb
language sql stable security definer set search_path='' as $$
with candidates as (
  select u.id
  from auth.users u
  join public.profiles p on p.user_id = u.id
  where u.deleted_at is null
    and p.deletion_requested_at is null
    and not exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'google')
    and not exists (select 1 from public.site_admins a where a.user_id = u.id)
), owned_rooms as (
  select r.id from public.rooms r join candidates c on c.id = r.created_by where r.deleted_at is null
)
select jsonb_build_object(
  'eligible_accounts', (select count(*) from candidates),
  'authored_messages', (select count(*) from public.messages m join candidates c on c.id = m.sender_id where m.deleted_at is null),
  'rooms_to_close', (select count(*) from owned_rooms),
  'active_members_in_rooms_to_close', (select count(*) from public.room_members rm join owned_rooms r on r.id = rm.room_id where rm.left_at is null)
);
$$;

create or replace function public.claim_legacy_non_google_account_purges(p_limit integer default 100)
returns table(account_id uuid)
language plpgsql security definer set search_path='' as $$
declare
  safe_limit integer := greatest(1, least(coalesce(p_limit, 100), 100));
begin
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
    for update of q skip locked
  ), claimed as (
    update private.legacy_non_google_purge_queue q
    set state = 'processing',
        claimed_at = clock_timestamp(),
        attempts = q.attempts + 1,
        last_error = null
    from candidates c
    where q.user_id = c.user_id
    returning q.user_id as claimed_account_id
  )
  select c.claimed_account_id from claimed c;
end;
$$;

create or replace function public.prepare_legacy_non_google_account_purge(p_user_id uuid)
returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  is_eligible boolean;
  result jsonb;
begin
  select exists(
    select 1
    from auth.users u
    join public.profiles p on p.user_id = u.id
    where u.id = p_user_id
      and u.deleted_at is null
      and p.deletion_requested_at is null
      and not exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'google')
      and not exists (select 1 from public.site_admins a where a.user_id = u.id)
  ) into is_eligible;

  if not is_eligible then
    delete from private.legacy_non_google_purge_queue where user_id = p_user_id;
    return jsonb_build_object('ready', false);
  end if;

  with owned_rooms as (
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
begin
  update private.legacy_non_google_purge_queue
  set state = 'pending', claimed_at = null, last_error = left(coalesce(nullif(p_error, ''), 'Purge needs a retry.'), 240)
  where user_id = p_user_id;
  return found;
end;
$$;

revoke all on function public.legacy_non_google_purge_summary() from public, anon, authenticated;
revoke all on function public.claim_legacy_non_google_account_purges(integer) from public, anon, authenticated;
revoke all on function public.prepare_legacy_non_google_account_purge(uuid) from public, anon, authenticated;
revoke all on function public.release_legacy_non_google_account_purge(uuid, text) from public, anon, authenticated;
grant execute on function public.legacy_non_google_purge_summary() to service_role;
grant execute on function public.claim_legacy_non_google_account_purges(integer) to service_role;
grant execute on function public.prepare_legacy_non_google_account_purge(uuid) to service_role;
grant execute on function public.release_legacy_non_google_account_purge(uuid, text) to service_role;
