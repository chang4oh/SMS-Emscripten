create table private.member_presence_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null default 'online' check(status in ('online','busy','dnd','offline'))
);
alter table private.member_presence_preferences enable row level security;
revoke all on private.member_presence_preferences from public,anon,authenticated;
create function public.set_member_presence(p_user_id uuid,p_status text)
returns void language sql security definer set search_path='' as $$
  insert into private.member_presence_preferences(user_id,status) values(p_user_id,p_status)
  on conflict(user_id) do update set status=excluded.status;
$$;
create function public.get_member_presence(p_unique_ids text[])
returns table(unique_id text,status text) language sql security definer set search_path='' as $$
  select p.unique_id, case when exists(select 1 from public.presence_heartbeats h
    where h.user_id=p.user_id and h.last_seen_at>now()-interval '100 seconds')
    then coalesce(s.status,'online') else 'offline' end
  from public.profiles p left join private.member_presence_preferences s on s.user_id=p.user_id
  where p.unique_id=any(p_unique_ids[1:100]) and p.deletion_requested_at is null;
$$;
revoke all on function public.set_member_presence(uuid,text),public.get_member_presence(text[]) from public,anon,authenticated;
grant execute on function public.set_member_presence(uuid,text),public.get_member_presence(text[]) to service_role;
