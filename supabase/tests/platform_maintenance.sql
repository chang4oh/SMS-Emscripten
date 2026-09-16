-- Run as the database administrator. All test mutations are rolled back.
-- Requires an existing owner and a registered, non-admin room member.
begin;
do $test$
declare
  owner_id uuid; member_id uuid; member_uid text;
  visible integer; baseline integer; denied boolean := false;
begin
  select user_id into owner_id from public.site_admins where role='owner' limit 1;
  select p.user_id,p.unique_id into member_id,member_uid from public.profiles p
    where account_kind='registered'
    and exists(select 1 from public.room_members m where m.user_id=p.user_id)
    and not exists(select 1 from public.site_admins a where a.user_id=p.user_id) limit 1;
  if owner_id is null or member_id is null then raise exception 'Missing test identities'; end if;
  perform public.relay_maintenance_control(owner_id,'configure','{"enabled":false}');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',member_id,'role','authenticated','is_anonymous',false)::text,true);
  set local role authenticated;
  select count(*) into baseline from public.room_members;
  reset role;
  if baseline=0 then raise exception 'No baseline memberships'; end if;
  perform public.relay_maintenance_control(owner_id,'configure','{"enabled":true,"minutes":15}');
  if not (public.relay_maintenance_control(owner_id)->>'can_access')::boolean then raise exception 'Owner denied'; end if;
  if (public.relay_maintenance_control(member_id)->>'can_access')::boolean then raise exception 'Member bypass'; end if;
  set local role authenticated;
  select count(*) into visible from public.room_members;
  reset role;
  if visible<>0 then raise exception 'RLS leaked memberships'; end if;
  begin
    perform public.relay_maintenance_control(member_id,'configure','{"enabled":false}');
  exception when insufficient_privilege then denied:=true;
  end;
  if not denied then raise exception 'Member managed maintenance'; end if;
  perform public.relay_maintenance_control(owner_id,'qa_add',jsonb_build_object('unique_id',member_uid));
  if not (public.relay_maintenance_control(member_id)->>'can_access')::boolean then raise exception 'QA denied'; end if;
  set local role authenticated;
  select count(*) into visible from public.room_members;
  reset role;
  if visible<>baseline then raise exception 'QA RLS failed'; end if;
  perform public.relay_maintenance_control(owner_id,'qa_remove',jsonb_build_object('unique_id',member_uid));
  if (public.relay_maintenance_control(member_id)->>'can_access')::boolean then raise exception 'QA revocation failed'; end if;
  update private.relay_maintenance set starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour';
  if (public.relay_maintenance_control(member_id)->>'active')::boolean then raise exception 'Expiry failed'; end if;
  update private.relay_maintenance set starts_at=now()+interval '1 hour',ends_at=null;
  if (public.relay_maintenance_control(member_id)->>'active')::boolean then raise exception 'Schedule active early'; end if;
  update private.relay_maintenance set starts_at=now()-interval '1 minute',ends_at=null;
  if not (public.relay_maintenance_control(member_id)->>'active')::boolean then raise exception 'Indefinite failed'; end if;
  insert into public.site_admins(user_id,role) values(member_id,'admin');
  if not (public.relay_maintenance_control(member_id)->>'can_access')::boolean then raise exception 'Admin denied'; end if;
  perform public.relay_maintenance_control(member_id,'configure','{"enabled":false}');
  if (public.relay_maintenance_control(member_id)->>'active')::boolean then raise exception 'Admin cannot reopen'; end if;
  if has_function_privilege('authenticated','public.relay_maintenance_control(uuid,text,jsonb)','EXECUTE') then raise exception 'RPC exposed'; end if;
  if (select count(*) from private.relay_maintenance_audit) < 4 then raise exception 'Audit missing'; end if;
end $test$;
rollback;
