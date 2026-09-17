create or replace function public.pending_account_identity_retirements(p_limit integer default 20)
returns table(user_id uuid)
language sql security definer set search_path = ''
as $$
 select d.user_id from private.account_deletion_requests d
 join auth.users u on u.id = d.user_id
 join public.profiles p on p.user_id = d.user_id
 where u.deleted_at is null and p.deletion_requested_at is not null
 order by d.requested_at
 limit greatest(1, least(coalesce(p_limit,20),100));
$$;
revoke all on function public.pending_account_identity_retirements(integer) from public, anon, authenticated;
grant execute on function public.pending_account_identity_retirements(integer) to service_role;

-- Auth owns app_metadata. Client-editable user_metadata is never trusted.
-- Existing email/password accounts are unaffected: this runs only on INSERT.
create or replace function private.require_google_registration()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
 if coalesce(new.raw_app_meta_data ->> 'provider','') <> 'google' then
   raise exception 'New Relay accounts require Google sign-in.';
 end if;
 return new;
end;
$$;
revoke all on function private.require_google_registration() from public, anon, authenticated;
create trigger relay_require_google_registration
before insert on auth.users
for each row execute function private.require_google_registration();
