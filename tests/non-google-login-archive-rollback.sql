-- Synthetic Auth identities; execute inside BEGIN/ROLLBACK after the archive migrations.
-- The historical timestamps ensure these fixtures are claimed before production
-- candidates while the surrounding transaction leaves no durable rows behind.
do $$
declare
  legacy_id uuid := 'd967d0b0-4a5e-4f6a-8d50-91e63c7f8a11';
  google_id uuid := 'f70a6f92-66a3-41ee-89d4-d0a25df13973';
  claimed_id uuid;
  access_status jsonb;
begin
  insert into auth.users (id, aud, role, email, is_anonymous, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (legacy_id, 'authenticated', 'authenticated', 'relay-archive-test-nongoogle@example.invalid', false, now(), '{"provider":"google","providers":["google"]}'::jsonb, '{"display_name":"Archive Test Non Google"}'::jsonb, '2000-01-01T00:00:00Z', '2000-01-01T00:00:00Z'),
    (google_id, 'authenticated', 'authenticated', 'relay-archive-test-google@example.invalid', false, now(), '{"provider":"google","providers":["google"]}'::jsonb, '{"display_name":"Archive Test Google"}'::jsonb, '2000-01-01T00:00:01Z', '2000-01-01T00:00:01Z');

  insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
  values (
    'relay-archive-test-google',
    google_id,
    jsonb_build_object('sub', 'relay-archive-test-google', 'email', 'relay-archive-test-google@example.invalid'),
    'google', now(), now()
  );

  select user_id into claimed_id from public.claim_non_google_identity_archives(1);
  if claimed_id is distinct from legacy_id then
    raise exception 'Legacy non-Google identity was not claimed';
  end if;

  if private.is_registered_auth_user(legacy_id) then
    raise exception 'Archived legacy account retained platform access';
  end if;
  select public.platform_access_status(legacy_id) into access_status;
  if coalesce((access_status ->> 'archived_non_google_login')::boolean, false) is not true then
    raise exception 'Archive status was not exposed to the API gate';
  end if;
  if not exists (select 1 from public.profiles where user_id = legacy_id and non_google_login_archived_at is not null) then
    raise exception 'Profile archive marker was not stored';
  end if;
  if exists (select 1 from public.profiles where user_id = google_id and non_google_login_archived_at is not null) then
    raise exception 'Google identity was incorrectly claimed';
  end if;
  if has_function_privilege('authenticated', 'public.claim_non_google_identity_archives(integer)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.complete_non_google_identity_archive(uuid, text)', 'EXECUTE') then
    raise exception 'Archive helpers must remain service-only';
  end if;
end;
$$;

set constraints all immediate;
