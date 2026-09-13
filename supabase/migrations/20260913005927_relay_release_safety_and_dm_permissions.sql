alter table public.profiles add column if not exists allow_nonfriend_dms boolean not null default false;

create or replace function private.can_send_direct(p_sender uuid, p_recipient uuid)
returns boolean language sql stable security definer set search_path = '' as $$
select p_sender <> p_recipient
and private.is_registered_auth_user(p_sender) and private.is_registered_auth_user(p_recipient)
and (
    exists(select 1 from public.profiles where user_id=p_recipient and allow_nonfriend_dms)
    or exists(select 1 from public.friendships where user_low=least(p_sender,p_recipient)
        and user_high=greatest(p_sender,p_recipient) and status='accepted')
);
$$;
revoke all on function private.can_send_direct(uuid,uuid) from public, anon, authenticated;

create or replace function public.create_direct_conversation(
    p_user_id uuid,
    p_peer_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    low_user_id uuid;
    high_user_id uuid;
    pair_key text;
    existing_room_id uuid;
    new_room_id uuid;
begin
    if p_user_id = p_peer_id then
        raise exception 'Choose another Relay account.';
    end if;

    if p_user_id::text < p_peer_id::text then
        low_user_id := p_user_id;
        high_user_id := p_peer_id;
    else
        low_user_id := p_peer_id;
        high_user_id := p_user_id;
    end if;

    if not private.is_registered_auth_user(low_user_id)
       or not private.is_registered_auth_user(high_user_id) then
        raise exception 'Direct conversations require registered Relay accounts.';
    end if;

    if not private.can_send_direct(p_user_id, p_peer_id) then
        raise exception 'This person accepts direct messages from friends only.';
    end if;

    -- Serialize first creation for this pair without making unrelated direct
    -- conversations wait for each other.
    pair_key := low_user_id::text || ':' || high_user_id::text;
    perform pg_advisory_xact_lock(hashtextextended(pair_key, 0));

    select conversation.room_id
    into existing_room_id
    from public.direct_conversations as conversation
    where conversation.user_low = low_user_id
      and conversation.user_high = high_user_id;

    if found then
        if not exists (
            select 1
            from public.rooms
            where id = existing_room_id
              and archived_at is null
              and deleted_at is null
        ) then
            raise exception 'This direct conversation has been closed.';
        end if;
        update public.direct_conversations
        set updated_at = now()
        where room_id = existing_room_id;
        return existing_room_id;
    end if;

    insert into public.rooms (
        name,
        access_mode,
        assistant_enabled,
        ai_user_enabled,
        allow_author_colors,
        created_by,
        room_kind
    )
    values (
        'direct-' || replace(gen_random_uuid()::text, '-', ''),
        'private',
        false,
        false,
        true,
        p_user_id,
        'direct'
    )
    returning id into new_room_id;

    insert into public.direct_conversations (room_id, user_low, user_high)
    values (new_room_id, low_user_id, high_user_id);

    insert into public.room_members (room_id, user_id, role)
    values
        (new_room_id, low_user_id, 'member'),
        (new_room_id, high_user_id, 'member');

    return new_room_id;
end;
$$;

revoke all on function public.create_direct_conversation(uuid, uuid)
    from public, anon, authenticated;
grant execute on function public.create_direct_conversation(uuid, uuid)
    to service_role;



create or replace function private.enforce_direct_message_permission()
returns trigger language plpgsql security definer set search_path = '' as $$
declare peer uuid;
begin
    if new.message_kind <> 'user' or new.sender_id is null or new.deleted_at is not null then return new; end if;
    if tg_op='UPDATE' and new.body is not distinct from old.body then return new; end if;
    select case when user_low=new.sender_id then user_high else user_low end into peer
        from public.direct_conversations where room_id=new.room_id
        and new.sender_id in (user_low,user_high);
    if found and not private.can_send_direct(new.sender_id,peer) then
        raise exception 'This person accepts direct messages from friends only.';
    end if;
    return new;
end;
$$;
revoke all on function private.enforce_direct_message_permission() from public, anon, authenticated;
create trigger enforce_direct_message_permission before insert or update on public.messages
for each row execute function private.enforce_direct_message_permission();

alter table public.profiles add column if not exists suspended_at timestamptz;
alter table public.profiles add column if not exists suspension_reason text;
create table private.platform_email_bans (
    email text primary key, reason text, created_at timestamptz not null default now()
);
create table private.platform_safety_events (
    id bigint generated always as identity primary key,
    user_id uuid references public.profiles(user_id) on delete cascade,
    actor_id uuid references public.profiles(user_id) on delete set null,
    action text not null, reason text, created_at timestamptz not null default now()
);
create index platform_safety_events_user_idx on private.platform_safety_events(user_id,created_at desc);
create index platform_safety_events_actor_idx on private.platform_safety_events(actor_id) where actor_id is not null;
create index profiles_suspended_idx on public.profiles(suspended_at desc) where suspended_at is not null;
create table private.spam_signals (
    id bigint generated always as identity primary key,
    user_id uuid not null references public.profiles(user_id) on delete cascade,
    kind text not null, room_id uuid, channel_id uuid, link_key text,
    created_at timestamptz not null default clock_timestamp()
);
create index spam_signals_user_time_idx on private.spam_signals(user_id,created_at desc);
create index spam_signals_expiry_idx on private.spam_signals(created_at);
alter table private.platform_email_bans enable row level security;
alter table private.platform_safety_events enable row level security;
alter table private.spam_signals enable row level security;
revoke all on private.platform_email_bans, private.platform_safety_events, private.spam_signals from public, anon, authenticated;

create or replace function private.is_registered_auth_user(p_user_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from auth.users u join public.profiles p on p.user_id=u.id
 where u.id=p_user_id and u.deleted_at is null and u.is_anonymous is false
 and p.deletion_requested_at is null and p.suspended_at is null
 and not exists(select 1 from private.platform_email_bans b where b.email=lower(btrim(u.email))));
$$;

create or replace function public.platform_access_status(p_user_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
select jsonb_build_object('blocked',
 exists(select 1 from public.profiles where user_id=p_user_id and suspended_at is not null)
 or exists(select 1 from auth.users u join private.platform_email_bans b on b.email=lower(btrim(u.email)) where u.id=p_user_id));
$$;

create or replace function public.moderate_platform_account(p_actor_id uuid,p_target_id uuid,p_action text,p_reason text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare target_email text;
begin
 if not private.is_registered_auth_user(p_actor_id) or not exists(select 1 from public.site_admins where user_id=p_actor_id) then raise exception 'Administrator required.'; end if;
 if p_actor_id=p_target_id or exists(select 1 from public.site_admins where user_id=p_target_id and role='owner') then raise exception 'The owner and your own account are protected.'; end if;
 if p_action not in ('suspend','unsuspend','ban_email') then raise exception 'Invalid moderation action.'; end if;
 if length(coalesce(p_reason,''))>240 then raise exception 'Reason too long.'; end if;
 perform 1 from public.profiles where user_id=p_target_id and deletion_requested_at is null for update;
 if not found then return false; end if;
 select lower(btrim(email)) into target_email from auth.users where id=p_target_id;
 if p_action='unsuspend' then
   if exists(select 1 from private.platform_email_bans where email=target_email) then raise exception 'This email is permanently banned.'; end if;
   update public.profiles set suspended_at=null,suspension_reason=null where user_id=p_target_id;
 else
   update public.profiles set suspended_at=now(),suspension_reason=coalesce(nullif(btrim(p_reason),''),'Platform moderation') where user_id=p_target_id;
   if p_action='ban_email' then
     if target_email is null or target_email='' then raise exception 'Account has no verified email identity.'; end if;
     insert into private.platform_email_bans(email,reason) values(target_email,p_reason) on conflict(email) do update set reason=excluded.reason;
   end if;
 end if;
 insert into private.platform_safety_events(user_id,actor_id,action,reason) values(p_target_id,p_actor_id,p_action,p_reason);
 return true;
end;
$$;

create or replace function public.list_platform_suspensions(p_actor_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not private.is_registered_auth_user(p_actor_id) or not exists(select 1 from public.site_admins where user_id=p_actor_id) then raise exception 'Administrator required.'; end if;
 return coalesce((select jsonb_agg(row_to_json(t)) from (
   select p.unique_id,p.display_name,p.suspended_at,p.suspension_reason,
     exists(select 1 from auth.users u join private.platform_email_bans b on b.email=lower(btrim(u.email)) where u.id=p.user_id) as email_banned
   from public.profiles p where p.suspended_at is not null and p.deletion_requested_at is null
   order by p.suspended_at desc limit 200
 ) t),'[]'::jsonb);
end;
$$;

-- A separate preflight transaction records suspension before rejecting the
-- message request. Raising from a message trigger would roll the suspension back.
create or replace function public.check_platform_spam(p_user_id uuid,p_kind text,p_room_id uuid default null,p_channel_id uuid default null,p_link_key text default null,p_mentions integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare cause text; recent_count integer; current_time_value timestamptz:=clock_timestamp();
begin
 perform pg_advisory_xact_lock(hashtext('relay:spam:'||p_user_id::text));
 if not private.is_registered_auth_user(p_user_id) then return jsonb_build_object('allowed',false); end if;
 if p_kind not in ('message','edit','new_dm','profile_change','image') then raise exception 'Invalid signal.'; end if;
 delete from private.spam_signals where user_id=p_user_id and created_at<current_time_value-interval '1 day';
 insert into private.spam_signals(user_id,kind,room_id,channel_id,link_key) values(p_user_id,p_kind,p_room_id,p_channel_id,left(p_link_key,128));
 if p_kind in ('message','edit') then
   select count(*) into recent_count from private.spam_signals where user_id=p_user_id and kind='message' and created_at>current_time_value-interval '2 seconds';
   if p_kind='message' and recent_count>=8 then cause:='Rapid-fire messages'; end if;
   if p_mentions>=12 then cause:='Aggressive mass mentions'; end if;
   if p_link_key is not null and (select count(distinct coalesce(channel_id,room_id)) from private.spam_signals where user_id=p_user_id and kind='message' and link_key=p_link_key and created_at>current_time_value-interval '1 minute')>=4 then cause:='Repeated link across channels'; end if;
   if p_link_key is not null and exists(select 1 from private.spam_signals where user_id=p_user_id and kind='profile_change' and created_at>current_time_value-interval '10 minutes')
     and (select count(*) from private.spam_signals where user_id=p_user_id and kind='message' and link_key is not null and created_at>current_time_value-interval '1 minute')>=6 then cause:='Profile change followed by link blasting'; end if;
 elsif p_kind='new_dm' then
   if (select count(*) from private.spam_signals where user_id=p_user_id and kind='new_dm' and created_at>current_time_value-interval '10 minutes')>=20 then cause:='Mass new direct conversations'; end if;
 elsif p_kind='image' then
   if (select count(*) from private.spam_signals where user_id=p_user_id and kind='image' and created_at>current_time_value-interval '1 minute')>10 then return jsonb_build_object('allowed',false,'rate_limited',true); end if;
 end if;
 if cause is not null then
   -- Keep the installation owner recoverable; throttle their offending request.
   if not exists(select 1 from public.site_admins where user_id=p_user_id and role='owner') then
     update public.profiles set suspended_at=now(),suspension_reason=cause where user_id=p_user_id;
     insert into private.platform_safety_events(user_id,action,reason) values(p_user_id,'auto_suspend',cause);
   end if;
   return jsonb_build_object('allowed',false,'reason',cause);
 end if;
 return jsonb_build_object('allowed',true);
end;
$$;

revoke all on function public.platform_access_status(uuid) from public,anon,authenticated;
revoke all on function public.moderate_platform_account(uuid,uuid,text,text) from public,anon,authenticated;
revoke all on function public.list_platform_suspensions(uuid) from public,anon,authenticated;
revoke all on function public.check_platform_spam(uuid,text,uuid,uuid,text,integer) from public,anon,authenticated;
grant execute on function public.platform_access_status(uuid), public.moderate_platform_account(uuid,uuid,text,text), public.list_platform_suspensions(uuid), public.check_platform_spam(uuid,text,uuid,uuid,text,integer) to service_role;

create or replace function private.enforce_active_message_author()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.message_kind='user' and new.deleted_at is null and (tg_op='INSERT' or new.body is distinct from old.body)
   and not private.is_registered_auth_user(new.sender_id) then raise exception 'Account unavailable for messaging.'; end if;
 return new;
end;
$$;
revoke all on function private.enforce_active_message_author() from public,anon,authenticated;
create trigger enforce_active_message_author before insert or update on public.messages for each row execute function private.enforce_active_message_author();

create or replace function public.relay_image_cleanup_candidates()
returns table(path text) language sql stable security definer set search_path='' as $$
 select o.name from storage.objects o
 where o.bucket_id='relay-images' and o.updated_at<now()-interval '30 days'
 and (
   -- Channel image uploads have been retired. Preserve a 30-day grace period.
   o.name ~ '^channels/[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$'
   or (o.name ~ '^servers/[0-9a-f-]{36}/icon\.webp$' and not exists(
     select 1 from public.rooms r where r.id::text=split_part(o.name,'/',2)
       and (r.deleted_at is null or r.deleted_at>now()-interval '30 days')
   ))
 ) order by o.updated_at,o.name limit 100;
$$;
revoke all on function public.relay_image_cleanup_candidates() from public,anon,authenticated;
grant execute on function public.relay_image_cleanup_candidates() to service_role;

create or replace function public.cleanup_relay_spam_signals()
returns void language sql security definer set search_path='' as $$
 delete from private.spam_signals where id in (select id from private.spam_signals where created_at<now()-interval '1 day' order by created_at limit 10000);
$$;
revoke all on function public.cleanup_relay_spam_signals() from public,anon,authenticated;
grant execute on function public.cleanup_relay_spam_signals() to service_role;
