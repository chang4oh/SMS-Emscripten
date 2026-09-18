alter table public.profiles
  add column if not exists non_google_login_archived_at timestamptz;

create index if not exists profiles_non_google_login_archived_idx
  on public.profiles (non_google_login_archived_at)
  where non_google_login_archived_at is not null;

create table if not exists private.non_google_login_archives (
  user_id uuid primary key references public.profiles(user_id) on delete cascade,
  archived_at timestamptz not null default clock_timestamp(),
  identity_retired_at timestamptz,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  last_attempt_at timestamptz,
  last_error text
);

alter table private.non_google_login_archives enable row level security;
revoke all on table private.non_google_login_archives from public, anon, authenticated;

create or replace function private.is_registered_auth_user(p_user_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from auth.users u join public.profiles p on p.user_id=u.id
 where u.id=p_user_id and u.deleted_at is null and u.is_anonymous is false
 and p.deletion_requested_at is null and p.non_google_login_archived_at is null and p.suspended_at is null
 and not exists(select 1 from private.platform_email_bans b where b.email=lower(btrim(u.email))));
$$;

create or replace function public.platform_access_status(p_user_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
select jsonb_build_object(
 'blocked',
 exists(select 1 from public.profiles where user_id=p_user_id and (suspended_at is not null or non_google_login_archived_at is not null))
 or exists(select 1 from auth.users u join private.platform_email_bans b on b.email=lower(btrim(u.email)) where u.id=p_user_id),
 'archived_non_google_login',
 exists(select 1 from public.profiles where user_id=p_user_id and non_google_login_archived_at is not null)
);
$$;

create or replace function public.claim_non_google_identity_archives(p_limit integer default 100)
returns table(user_id uuid)
language plpgsql security definer set search_path='' as $$
declare
  safe_limit integer := greatest(1, least(coalesce(p_limit, 100), 100));
begin
  return query
  with candidates as (
    select u.id
    from auth.users u
    join public.profiles p on p.user_id = u.id
    where u.deleted_at is null
      and not exists (
        select 1 from auth.identities i
        where i.user_id = u.id and i.provider = 'google'
      )
    order by u.created_at
    limit safe_limit
    for update of u skip locked
  ), queued as (
    insert into private.non_google_login_archives (user_id, attempt_count, last_attempt_at, last_error)
    select id, 1, clock_timestamp(), null from candidates
    on conflict (user_id) do update
      set attempt_count = private.non_google_login_archives.attempt_count + 1,
          last_attempt_at = clock_timestamp(),
          last_error = null
    returning user_id
  ), marked as (
    update public.profiles p
    set non_google_login_archived_at = coalesce(p.non_google_login_archived_at, clock_timestamp())
    from queued q
    where p.user_id = q.user_id
    returning p.user_id
  )
  select m.user_id from marked m;
end;
$$;

create or replace function public.complete_non_google_identity_archive(p_user_id uuid, p_error text default null)
returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if p_error is null then
    update private.non_google_login_archives
    set identity_retired_at = coalesce(identity_retired_at, clock_timestamp()),
        last_error = null
    where user_id = p_user_id;
  else
    update private.non_google_login_archives
    set last_error = left(p_error, 240)
    where user_id = p_user_id;
  end if;
  return found;
end;
$$;

revoke all on function public.claim_non_google_identity_archives(integer) from public, anon, authenticated;
revoke all on function public.complete_non_google_identity_archive(uuid, text) from public, anon, authenticated;
grant execute on function public.claim_non_google_identity_archives(integer) to service_role;
grant execute on function public.complete_non_google_identity_archive(uuid, text) to service_role;
