-- Server-assigned migration version; maintenance starts disabled.
create table private.relay_maintenance (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  notice text not null default 'Relay is temporarily closed for maintenance.',
  updated_at timestamptz not null default now(),
  check (length(notice) between 1 and 500),
  check (ends_at is null or ends_at > starts_at)
);
insert into private.relay_maintenance(singleton) values(true);
create table private.relay_maintenance_qa (
  user_id uuid primary key references public.profiles(user_id) on delete cascade,
  created_at timestamptz not null default now()
);
create table private.relay_maintenance_audit (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(user_id) on delete set null,
  action text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index relay_maintenance_audit_actor_idx on private.relay_maintenance_audit(actor_id);
alter table private.relay_maintenance enable row level security;
alter table private.relay_maintenance_qa enable row level security;
alter table private.relay_maintenance_audit enable row level security;
revoke all on private.relay_maintenance, private.relay_maintenance_qa, private.relay_maintenance_audit from public, anon, authenticated;

create function private.relay_maintenance_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select enabled and starts_at <= now() and (ends_at is null or ends_at > now())
    from private.relay_maintenance where singleton), true);
$$;
revoke all on function private.relay_maintenance_active() from public, anon, authenticated;

create function private.relay_maintenance_access() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    not private.relay_maintenance_active()
    or exists(select 1 from public.site_admins where user_id = auth.uid() and role in ('owner','admin'))
    or exists(select 1 from private.relay_maintenance_qa where user_id = auth.uid())
  );
$$;
revoke all on function private.relay_maintenance_access() from public, anon;
grant execute on function private.relay_maintenance_access() to authenticated;

-- Restrictive policies complement (never replace) membership and ownership rules.
do $$
declare tab text;
begin
  foreach tab in array array['profiles','profile_aliases','room_members','rooms','messages',
    'message_events','message_reaction_events','channel_message_events','channel_message_reaction_events'] loop
    execute format('create policy relay_maintenance_gate on public.%I as restrictive for all to authenticated using ((select private.relay_maintenance_access())) with check ((select private.relay_maintenance_access()))', tab);
  end loop;
end $$;
create policy relay_maintenance_gate on realtime.messages as restrictive for select to authenticated
using ((select private.relay_maintenance_access()));

-- Service-only boundary: the Edge Function obtains actor identity from getUser,
-- never from request JSON. No member-callable administrative RPC is exposed.
create function public.relay_maintenance_control(p_actor uuid default null, p_operation text default 'status', p_options jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  config private.relay_maintenance%rowtype;
  actor_role text;
  target uuid;
  active boolean;
  permitted boolean;
  result jsonb;
  start_time timestamptz;
  end_time timestamptz;
  minutes integer;
begin
  select role into actor_role from public.site_admins where user_id = p_actor and role in ('owner','admin');
  if p_operation <> 'status' and actor_role is null then
    raise exception 'Only the site owner or a platform administrator can manage maintenance.' using errcode='42501';
  end if;
  if p_operation in ('configure','qa_add','qa_remove') then
    -- Serialize all changes so configuration and audit entries commit together.
    select * into config from private.relay_maintenance where singleton for update;
    if p_operation = 'configure' then
      start_time := coalesce(nullif(p_options->>'starts_at','')::timestamptz, now());
      minutes := nullif(p_options->>'minutes','')::integer;
      if minutes is not null and (minutes < 1 or minutes > 43200) then
        raise exception 'Choose 1 to 43200 minutes, or indefinite.';
      end if;
      end_time := case when minutes is null then null else start_time + make_interval(mins => minutes) end;
      update private.relay_maintenance set
        enabled = coalesce((p_options->>'enabled')::boolean, false),
        starts_at = start_time, ends_at = end_time,
        notice = coalesce(nullif(trim(p_options->>'notice'),''),'Relay is temporarily closed for maintenance.'),
        updated_at = now() where singleton;
    else
      select user_id into target from public.profiles
        where unique_id = upper(trim(p_options->>'unique_id')) and account_kind = 'registered' and deletion_requested_at is null;
      if target is null then raise exception 'No active registered account matches that Unique ID.'; end if;
      if p_operation = 'qa_add' then
        insert into private.relay_maintenance_qa(user_id) values(target) on conflict do nothing;
      else
        delete from private.relay_maintenance_qa where user_id = target;
      end if;
    end if;
    insert into private.relay_maintenance_audit(actor_id,action,details)
      values(p_actor,p_operation,case when p_operation='configure' then p_options else jsonb_build_object('unique_id',upper(trim(p_options->>'unique_id'))) end);
  elsif p_operation not in ('status','inspect') then
    raise exception 'Unknown maintenance operation.';
  end if;
  select * into config from private.relay_maintenance where singleton;
  if not found then raise exception 'Maintenance configuration unavailable.'; end if;
  active := private.relay_maintenance_active();
  permitted := p_actor is not null and (not active or actor_role is not null or exists(select 1 from private.relay_maintenance_qa where user_id=p_actor));
  result := jsonb_build_object('active',active,'can_access',permitted,'notice',config.notice,
    'starts_at',config.starts_at,'ends_at',config.ends_at,'updated_at',config.updated_at);
  if p_operation <> 'status' then
    result := result || jsonb_build_object('enabled',config.enabled,
      'exceptions',coalesce((select jsonb_agg(jsonb_build_object('unique_id',p.unique_id,'display_name',p.display_name) order by p.display_name)
        from private.relay_maintenance_qa q join public.profiles p on p.user_id=q.user_id),'[]'::jsonb),
      'audit',coalesce((select jsonb_agg(a order by a.id desc) from
        (select id,action,details,created_at from private.relay_maintenance_audit order by id desc limit 20) a),'[]'::jsonb));
  end if;
  return result;
end $$;
revoke all on function public.relay_maintenance_control(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.relay_maintenance_control(uuid,text,jsonb) to service_role;
