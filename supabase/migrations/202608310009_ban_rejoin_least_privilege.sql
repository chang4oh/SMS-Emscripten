-- Bans must never preserve a moderator grant for an automatic rejoin after an
-- expiry or unban. The original role remains in room_bans for audit and for
-- the owner-only unban hierarchy check, while the membership itself returns
-- at member level.

create or replace function public.ban_room_member(
    p_room_id uuid,
    p_actor_id uuid,
    p_target_user_id uuid,
    p_reason text default null,
    p_expires_at timestamptz default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    actor_role text;
    target_role text;
    ban_id uuid;
begin
    if p_expires_at is not null and p_expires_at <= now() then
        raise exception 'Ban expiration must be in the future.';
    end if;

    perform 1
    from public.rooms
    where id = p_room_id
      and archived_at is null
      and deleted_at is null
    for update;

    if not found then
        raise exception 'That room is unavailable.';
    end if;

    select role
    into actor_role
    from public.room_members
    where room_id = p_room_id
      and user_id = p_actor_id
      and left_at is null
    for update;

    if actor_role is null or actor_role not in ('owner', 'moderator') then
        raise exception 'Only the host or a moderator can change room settings.';
    end if;

    select role
    into target_role
    from public.room_members
    where room_id = p_room_id
      and user_id = p_target_user_id
      and left_at is null
    for update;

    if not found then
        return false;
    end if;
    if target_role = 'owner' then
        raise exception 'Transfer host before changing the current host.';
    end if;
    if actor_role = 'moderator' and target_role <> 'member' then
        raise exception 'Moderators can only act on regular members.';
    end if;

    insert into public.room_bans (
        room_id,
        user_id,
        banned_by,
        reason,
        expires_at,
        revoked_at,
        revoked_by,
        revocation_reason,
        target_role_at_ban,
        updated_at
    )
    values (
        p_room_id,
        p_target_user_id,
        p_actor_id,
        nullif(btrim(p_reason), ''),
        p_expires_at,
        null,
        null,
        null,
        target_role,
        now()
    )
    on conflict (room_id, user_id)
    do update set
        banned_by = excluded.banned_by,
        reason = excluded.reason,
        expires_at = excluded.expires_at,
        revoked_at = null,
        revoked_by = null,
        revocation_reason = null,
        target_role_at_ban = excluded.target_role_at_ban,
        updated_at = now()
    returning id into ban_id;

    update public.room_members
    set
        role = case when target_role = 'moderator' then 'member' else role end,
        left_at = now(),
        left_reason = 'banned',
        left_by = p_actor_id
    where room_id = p_room_id
      and user_id = p_target_user_id
      and left_at is null;

    if not exists (
        select 1
        from public.room_members
        where room_id = p_room_id
          and left_at is null
    ) then
        update public.rooms
        set archived_at = coalesce(archived_at, now())
        where id = p_room_id
          and deleted_at is null;
    end if;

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
        p_target_user_id,
        'member_banned',
        jsonb_build_object(
            'ban_id', ban_id,
            'reason', nullif(btrim(p_reason), ''),
            'expires_at', p_expires_at,
            'target_role', target_role,
            'moderator_role_removed', target_role = 'moderator'
        )
    );

    return true;
end;
$$;

revoke all on function public.ban_room_member(uuid, uuid, uuid, text, timestamptz)
from public, anon, authenticated;
grant execute on function public.ban_room_member(uuid, uuid, uuid, text, timestamptz)
to service_role;
