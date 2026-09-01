-- Relay is now an account-only service. Historical anonymous data is retained
-- for message attribution and an explicit owner-transfer review, but no
-- anonymous identity can create, read, send, or rejoin product data.
--
-- This migration deliberately does not delete auth.users: deleting legacy
-- anonymous users would cascade profiles/memberships and damage history.

-- Defense in depth: the Auth dashboard must also have anonymous sign-ins
-- disabled, but a future browser regression cannot create an anonymous Relay
-- profile through this database trigger.
create or replace function private.on_auth_user_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    generated_unique_id text;
    generated_display_name text;
    requested_display_name text;
begin
    if coalesce(new.is_anonymous, false) then
        raise exception 'Anonymous Relay accounts are retired.';
    end if;

    generated_unique_id := private.generate_profile_unique_id();
    -- This is presentation metadata only. It is never consulted for a role,
    -- permission, or authorization decision.
    requested_display_name := nullif(
        btrim(regexp_replace(coalesce(new.raw_user_meta_data ->> 'display_name', ''), '\s+', ' ', 'g')),
        ''
    );
    generated_display_name := case
        when requested_display_name is not null and char_length(requested_display_name) <= 40
            then requested_display_name
        else 'Member-' || replace(generated_unique_id, 'U-', '')
    end;

    insert into public.profiles (
        user_id,
        unique_id,
        username,
        display_name,
        display_name_key,
        message_color_key,
        account_kind,
        registered_at,
        last_seen_at,
        created_at,
        updated_at
    )
    values (
        new.id,
        generated_unique_id,
        private.generate_guest_username(),
        generated_display_name,
        lower(generated_display_name),
        'sky',
        'registered',
        coalesce(new.created_at, now()),
        coalesce(new.last_sign_in_at, new.created_at, now()),
        coalesce(new.created_at, now()),
        now()
    )
    on conflict (user_id) do nothing;
    return new;
end;
$$;

-- Service-role code deliberately bypasses browser RLS. These trigger checks
-- therefore make a backend regression unable to restore anonymous membership
-- or a human-authored message.
create or replace function private.is_registered_auth_user(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from auth.users as auth_user
        where auth_user.id = p_user_id
          and auth_user.deleted_at is null
          and auth_user.is_anonymous is false
    );
$$;

create or replace function private.reject_anonymous_room_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.left_at is null
       and not private.is_registered_auth_user(new.user_id) then
        raise exception 'A registered Relay account is required for room membership.';
    end if;
    return new;
end;
$$;

drop trigger if exists room_members_reject_anonymous_access on public.room_members;
create trigger room_members_reject_anonymous_access
before insert or update of user_id, role, left_at
on public.room_members
for each row execute function private.reject_anonymous_room_member();

create or replace function private.reject_anonymous_message_sender()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.message_kind = 'user'
       and (new.sender_id is null or not private.is_registered_auth_user(new.sender_id)) then
        raise exception 'A registered Relay account is required to send messages.';
    end if;
    return new;
end;
$$;

drop trigger if exists messages_reject_anonymous_sender on public.messages;
create trigger messages_reject_anonymous_sender
before insert on public.messages
for each row execute function private.reject_anonymous_message_sender();

revoke all on function private.is_registered_auth_user(uuid) from public, anon, authenticated;
revoke all on function private.reject_anonymous_room_member() from public, anon, authenticated;
revoke all on function private.reject_anonymous_message_sender() from public, anon, authenticated;
revoke all on function private.on_auth_user_created() from public, anon, authenticated;

-- Existing browser table grants remain narrow. These updated policies ensure
-- an old anonymous JWT cannot use REST or subscribe to Realtime events while
-- it still has a historical membership row.
drop policy if exists profiles_select_self on public.profiles;
drop policy if exists profiles_select_registered_self on public.profiles;
create policy profiles_select_registered_self
on public.profiles
for select
to authenticated
using (
    coalesce((select auth.jwt() ->> 'is_anonymous'), 'true') = 'false'
    and (select auth.uid()) = user_id
);

drop policy if exists profile_aliases_select_self on public.profile_aliases;
drop policy if exists profile_aliases_select_registered_self on public.profile_aliases;
create policy profile_aliases_select_registered_self
on public.profile_aliases
for select
to authenticated
using (
    coalesce((select auth.jwt() ->> 'is_anonymous'), 'true') = 'false'
    and (select auth.uid()) = user_id
);

drop policy if exists room_members_select_self on public.room_members;
drop policy if exists room_members_select_registered_self on public.room_members;
create policy room_members_select_registered_self
on public.room_members
for select
to authenticated
using (
    coalesce((select auth.jwt() ->> 'is_anonymous'), 'true') = 'false'
    and (select auth.uid()) = user_id
);

drop policy if exists rooms_select_active_membership on public.rooms;
drop policy if exists rooms_select_registered_active_membership on public.rooms;
create policy rooms_select_registered_active_membership
on public.rooms
for select
to authenticated
using (
    coalesce((select auth.jwt() ->> 'is_anonymous'), 'true') = 'false'
    and exists (
        select 1
        from public.room_members as membership
        where membership.room_id = rooms.id
          and membership.user_id = (select auth.uid())
          and membership.left_at is null
    )
);

drop policy if exists messages_select_active_membership on public.messages;
drop policy if exists messages_select_registered_active_membership on public.messages;
create policy messages_select_registered_active_membership
on public.messages
for select
to authenticated
using (
    coalesce((select auth.jwt() ->> 'is_anonymous'), 'true') = 'false'
    and exists (
        select 1
        from public.room_members as membership
        where membership.room_id = messages.room_id
          and membership.user_id = (select auth.uid())
          and membership.left_at is null
    )
);

drop policy if exists message_events_select_active_membership on public.message_events;
drop policy if exists message_events_select_registered_active_membership on public.message_events;
create policy message_events_select_registered_active_membership
on public.message_events
for select
to authenticated
using (
    coalesce((select auth.jwt() ->> 'is_anonymous'), 'true') = 'false'
    and exists (
        select 1
        from public.room_members as membership
        where membership.room_id = message_events.room_id
          and membership.user_id = (select auth.uid())
          and membership.left_at is null
    )
);

-- The former expiry job is no longer the lifecycle policy. Legacy owners stay
-- in place only until a site administrator explicitly transfers any mixed
-- room to a registered member; no automatic transfer is ever performed.
do $$
declare
    existing_job record;
begin
    for existing_job in
        select jobid
        from cron.job
        where jobname = 'relay-expire-inactive-guests'
    loop
        perform cron.unschedule(existing_job.jobid);
    end loop;
end;
$$;

drop function if exists private.expire_inactive_guest_memberships();

-- Important product metrics no longer expose anonymous-account totals. This
-- routine remains service-role-only and is still reached only after the Edge
-- Function checks public.site_admins.
create or replace function public.platform_metrics()
returns jsonb
language sql
security definer
set search_path = ''
as $$
    with today as (
        select (timezone('utc', now()))::date as value
    ),
    registered as (
        select profile.user_id, profile.registered_at::date as created_on
        from public.profiles as profile
        join auth.users as auth_user on auth_user.id = profile.user_id
        where auth_user.is_anonymous is false
          and auth_user.deleted_at is null
          and profile.registered_at is not null
    ),
    retention as (
        select jsonb_build_object(
            'd1', coalesce((
                select round(100.0 * count(activity.user_id) / nullif(count(cohort.user_id), 0), 1)
                from registered as cohort
                cross join today
                left join public.daily_user_activity as activity
                    on activity.user_id = cohort.user_id
                   and activity.active_on = today.value
                where cohort.created_on = today.value - 1
            ), 0),
            'd7', coalesce((
                select round(100.0 * count(activity.user_id) / nullif(count(cohort.user_id), 0), 1)
                from registered as cohort
                cross join today
                left join public.daily_user_activity as activity
                    on activity.user_id = cohort.user_id
                   and activity.active_on = today.value
                where cohort.created_on = today.value - 7
            ), 0),
            'd30', coalesce((
                select round(100.0 * count(activity.user_id) / nullif(count(cohort.user_id), 0), 1)
                from registered as cohort
                cross join today
                left join public.daily_user_activity as activity
                    on activity.user_id = cohort.user_id
                   and activity.active_on = today.value
                where cohort.created_on = today.value - 30
            ), 0)
        ) as value
    )
    select jsonb_build_object(
        'online_registered', (
            select count(*)
            from public.profiles as profile
            join auth.users as auth_user on auth_user.id = profile.user_id
            where auth_user.is_anonymous is false
              and auth_user.deleted_at is null
              and profile.last_seen_at >= now() - interval '2 minutes'
        ),
        'registered_accounts', (select count(*) from registered),
        'active_rooms', (
            select count(*)
            from public.rooms
            where archived_at is null and deleted_at is null
        ),
        'public_rooms', (
            select count(*)
            from public.rooms
            where access_mode = 'public'
              and archived_at is null
              and deleted_at is null
        ),
        'retention', (select value from retention)
    );
$$;

revoke all on function public.platform_metrics() from public, anon, authenticated;
grant execute on function public.platform_metrics() to service_role;
