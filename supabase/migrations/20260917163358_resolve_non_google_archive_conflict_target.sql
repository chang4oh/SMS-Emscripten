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
    insert into private.non_google_login_archives as archive_queue (user_id, attempt_count, last_attempt_at, last_error)
    select c.id, 1, clock_timestamp(), null from candidates c
    on conflict on constraint non_google_login_archives_pkey do update
      set attempt_count = private.non_google_login_archives.attempt_count + 1,
          last_attempt_at = clock_timestamp(),
          last_error = null
    returning archive_queue.user_id as archived_user_id
  ), marked as (
    update public.profiles p
    set non_google_login_archived_at = coalesce(p.non_google_login_archived_at, clock_timestamp())
    from queued q
    where p.user_id = q.archived_user_id
    returning p.user_id as archived_user_id
  )
  select m.archived_user_id from marked m;
end;
$$;

revoke all on function public.claim_non_google_identity_archives(integer) from public, anon, authenticated;
grant execute on function public.claim_non_google_identity_archives(integer) to service_role;
