-- Platform authority is distinct from room membership. Relay has one or more
-- site owners, who can appoint/revoke admins; owners and admins can close a
-- room for platform safety, with an optional durable reason.

alter table public.site_admins
    add column if not exists role text not null default 'admin';

do $$
begin
    if not exists (
        select 1
        from pg_constraint
        where conname = 'site_admins_role_check'
          and conrelid = 'public.site_admins'::regclass
    ) then
        alter table public.site_admins
            add constraint site_admins_role_check
            check (role in ('owner', 'admin'));
    end if;
end;
$$;

-- The pre-existing installation has exactly one trusted administrator. Make
-- that existing row the owner without committing a personal email or UUID.
do $$
begin
    if (select count(*) from public.site_admins) = 1 then
        update public.site_admins
        set role = 'owner';
    end if;
end;
$$;

create table if not exists public.site_admin_audit (
    id uuid primary key default gen_random_uuid(),
    actor_id uuid references public.profiles(user_id) on delete set null,
    target_user_id uuid references public.profiles(user_id) on delete set null,
    action text not null check (action in ('admin_granted', 'admin_revoked')),
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

create index if not exists site_admin_audit_created_idx
    on public.site_admin_audit (created_at desc, id desc);

alter table public.site_admin_audit enable row level security;
revoke all on table public.site_admin_audit from anon, authenticated;

alter table public.rooms
    add column if not exists closed_at timestamptz,
    add column if not exists closed_by uuid references public.profiles(user_id) on delete set null,
    add column if not exists closed_reason text;

do $$
begin
    if not exists (
        select 1
        from pg_constraint
        where conname = 'rooms_closed_reason_length_check'
          and conrelid = 'public.rooms'::regclass
    ) then
        alter table public.rooms
            add constraint rooms_closed_reason_length_check
            check (closed_reason is null or char_length(btrim(closed_reason)) between 1 and 240);
    end if;
end;
$$;

create index if not exists rooms_closed_at_idx
    on public.rooms (closed_at desc, id desc)
    where closed_at is not null;

-- Keep an explicit departure value for a platform closure rather than
-- conflating it with a host voluntarily deleting their own room.
alter table public.room_members
    drop constraint if exists room_members_left_reason_check;

alter table public.room_members
    add constraint room_members_left_reason_check
    check (
        (left_reason is null and left_at is null)
        or
        (left_reason in ('left', 'removed', 'banned', 'guest_expired', 'room_deleted', 'site_closed') and left_at is not null)
    );

create or replace function public.grant_platform_admin(
    p_actor_id uuid,
    p_target_user_id uuid
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    actor_role text;
begin
    select role
    into actor_role
    from public.site_admins
    where user_id = p_actor_id;

    if actor_role is distinct from 'owner' then
        raise exception 'Only a site owner can assign administrators.';
    end if;

    if not exists (
        select 1
        from auth.users as auth_user
        where auth_user.id = p_target_user_id
          and auth_user.deleted_at is null
          and auth_user.is_anonymous is false
    ) then
        raise exception 'Choose a registered Relay account.';
    end if;

    insert into public.site_admins (user_id, role)
    values (p_target_user_id, 'admin')
    on conflict (user_id)
    do update set role = case
        when public.site_admins.role = 'owner' then 'owner'
        else 'admin'
    end;

    insert into public.site_admin_audit (actor_id, target_user_id, action)
    values (p_actor_id, p_target_user_id, 'admin_granted');

    return 'admin';
end;
$$;

create or replace function public.revoke_platform_admin(
    p_actor_id uuid,
    p_target_user_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    actor_role text;
    target_role text;
begin
    select role
    into actor_role
    from public.site_admins
    where user_id = p_actor_id;

    if actor_role is distinct from 'owner' then
        raise exception 'Only a site owner can remove administrators.';
    end if;

    select role
    into target_role
    from public.site_admins
    where user_id = p_target_user_id
    for update;

    if target_role is null then
        return false;
    end if;
    if target_role = 'owner' then
        raise exception 'The site owner cannot be removed. Transfer ownership first if that is needed.';
    end if;

    delete from public.site_admins
    where user_id = p_target_user_id;

    insert into public.site_admin_audit (actor_id, target_user_id, action)
    values (p_actor_id, p_target_user_id, 'admin_revoked');

    return true;
end;
$$;

create or replace function public.close_room_by_platform_admin(
    p_actor_id uuid,
    p_room_id uuid,
    p_reason text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    actor_role text;
    clean_reason text;
begin
    select role
    into actor_role
    from public.site_admins
    where user_id = p_actor_id;

    if actor_role is null or actor_role not in ('owner', 'admin') then
        raise exception 'Site administrator access is required.';
    end if;

    clean_reason := nullif(btrim(p_reason), '');
    if clean_reason is not null and char_length(clean_reason) > 240 then
        raise exception 'Closure reason must be at most 240 characters.';
    end if;

    perform 1
    from public.rooms
    where id = p_room_id
      and deleted_at is null
    for update;

    if not found then
        return false;
    end if;

    update public.rooms
    set
        deleted_at = now(),
        deleted_by = p_actor_id,
        archived_at = now(),
        closed_at = now(),
        closed_by = p_actor_id,
        closed_reason = clean_reason
    where id = p_room_id;

    update public.room_members
    set
        left_at = now(),
        left_reason = 'site_closed',
        left_by = p_actor_id
    where room_id = p_room_id
      and left_at is null;

    insert into public.room_moderation_events (
        room_id,
        actor_id,
        subject_user_id,
        action,
        metadata
    )
    values (
        p_room_id,
        p_actor_id,
        null,
        'room_closed_by_platform_admin',
        jsonb_build_object('site_role', actor_role, 'reason', clean_reason)
    );

    return true;
end;
$$;

revoke all on function public.grant_platform_admin(uuid, uuid) from public, anon, authenticated;
revoke all on function public.revoke_platform_admin(uuid, uuid) from public, anon, authenticated;
revoke all on function public.close_room_by_platform_admin(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.grant_platform_admin(uuid, uuid) to service_role;
grant execute on function public.revoke_platform_admin(uuid, uuid) to service_role;
grant execute on function public.close_room_by_platform_admin(uuid, uuid, text) to service_role;
