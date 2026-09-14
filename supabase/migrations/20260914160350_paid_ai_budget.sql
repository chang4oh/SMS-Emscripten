-- Reserve a conservative $0.005 BEFORE each request: at most 50 requests
-- across the platform per UTC day. Failed/uncertain requests keep their slot.
create table private.ai_request_budget (
  job_id uuid primary key references public.ai_reply_jobs(id) on delete cascade,
  budget_day date not null default (now() at time zone 'UTC')::date,
  model text not null check (model in ('gpt-4.1-nano', 'gpt-4o-mini')),
  created_at timestamptz not null default now(),
  input_tokens integer,
  output_tokens integer,
  estimated_cost_usd numeric(12,8),
  outcome text not null default 'reserved'
);
create index ai_request_budget_day_idx on private.ai_request_budget(budget_day);
alter table private.ai_request_budget enable row level security;
revoke all on private.ai_request_budget from public, anon, authenticated;
-- A separate daily counter is never reduced by deleting a job/account.
create table private.ai_daily_budget (
  budget_day date primary key,
  requests integer not null check (requests between 0 and 50)
);
alter table private.ai_daily_budget enable row level security;
revoke all on private.ai_daily_budget from public, anon, authenticated;

create function public.reserve_ai_request(p_job_id uuid, p_lease_token uuid, p_model text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare d date := (now() at time zone 'UTC')::date;
begin
  if p_model not in ('gpt-4.1-nano','gpt-4o-mini') then return false; end if;
  perform pg_advisory_xact_lock(hashtext('relay:paid-ai-budget'));
  if not exists (select 1 from public.ai_reply_jobs j where j.id=p_job_id
    and j.state='processing' and j.lease_token=p_lease_token and j.lease_expires_at>now())
    or exists (select 1 from private.ai_request_budget b where b.job_id=p_job_id)
    then return false; end if;
  insert into private.ai_daily_budget(budget_day,requests) values(d,0) on conflict do nothing;
  update private.ai_daily_budget set requests=requests+1 where budget_day=d and requests<50;
  if not found then return false; end if;
  insert into private.ai_request_budget(job_id,model,budget_day) values(p_job_id,p_model,d);
  return true;
end $$;

create function public.record_ai_request(p_job_id uuid, p_input integer, p_output integer, p_cost numeric, p_outcome text)
returns void language sql security definer set search_path = '' as $$
  update private.ai_request_budget set input_tokens=greatest(p_input,0),
    output_tokens=greatest(p_output,0), estimated_cost_usd=greatest(p_cost,0),
    outcome=left(p_outcome,40) where job_id=p_job_id;
$$;
revoke all on function public.reserve_ai_request(uuid,uuid,text), public.record_ai_request(uuid,integer,integer,numeric,text) from public,anon,authenticated;
grant execute on function public.reserve_ai_request(uuid,uuid,text), public.record_ai_request(uuid,integer,integer,numeric,text) to service_role;
