-- Follow-up hardening for the v2 room model. This removes the legacy long
-- public identifier from the Realtime projection and makes security-sensitive
-- moderation/access transitions transactional.

create or replace function private.capture_message_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    insert into public.message_events (
        id,
        room_id,
        sender_unique_id,
        client_message_id,
        author_display_name,
        author_color_key,
        message_kind,
        ai_user_id,
        body,
        created_at
    )
    select
        new.id,
        new.room_id,
        profile.unique_id,
        new.client_message_id,
        new.author_display_name,
        new.author_color_key,
        new.message_kind,
        new.ai_user_id,
        new.body,
        new.created_at
    from (values (1)) as source(value)
    left join public.profiles as profile on profile.user_id = new.sender_id
    on conflict (id) do nothing;

    return new;
end;
$$;

alter table public.message_events
    drop column if exists sender_public_id;

create index if not exists message_events_ai_user_id_idx
    on public.message_events (ai_user_id)
    where ai_user_id is not null;

create index if not exists room_bans_user_id_idx
    on public.room_bans (user_id);

create index if not exists room_bans_banned_by_idx
    on public.room_bans (banned_by)
    where banned_by is not null;

-- Password and access changes must commit together. In particular, a failed
-- public transition cannot leave a passwordless private room, and switching
-- public removes the old password rather than retaining a hidden credential.
create or replace function public.set_room_access(
    p_room_id uuid,
    p_access_mode text,
    p_password_hash text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    has_password boolean;
begin
    if p_access_mode not in ('public', 'private') then
        raise exception 'Unsupported room access mode.';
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

    if p_access_mode = 'private' then
        select exists (
            select 1
            from public.room_passwords
            where room_id = p_room_id
        )
        into has_password;

        if p_password_hash is null and not has_password then
            raise exception 'Private rooms need a password.';
        end if;

        if p_password_hash is not null then
            insert into public.room_passwords (room_id, password_hash, updated_at)
            values (p_room_id, p_password_hash, now())
            on conflict (room_id)
            do update set
                password_hash = excluded.password_hash,
                updated_at = excluded.updated_at;
        end if;

        update public.rooms
        set
            access_mode = 'private',
            private_pending_password = false
        where id = p_room_id;
    else
        delete from public.room_passwords
        where room_id = p_room_id;

        update public.rooms
        set
            access_mode = 'public',
            private_pending_password = false
        where id = p_room_id;
    end if;
end;
$$;

revoke all on function public.set_room_access(uuid, text, text)
    from public, anon, authenticated;
grant execute on function public.set_room_access(uuid, text, text)
    to service_role;

-- The ban row and membership departure share one transaction and one room-row
-- lock. A banned user therefore cannot retain a Realtime-visible membership
-- if a second network/database operation fails.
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
begin
    perform 1
    from public.rooms
    where id = p_room_id
      and archived_at is null
      and deleted_at is null
    for update;

    if not found then
        raise exception 'That room is unavailable.';
    end if;

    perform 1
    from public.room_members
    where room_id = p_room_id
      and user_id = p_target_user_id
      and left_at is null
    for update;

    if not found then
        return false;
    end if;

    insert into public.room_bans (
        room_id,
        user_id,
        banned_by,
        reason,
        expires_at,
        revoked_at
    )
    values (
        p_room_id,
        p_target_user_id,
        p_actor_id,
        p_reason,
        p_expires_at,
        null
    )
    on conflict (room_id, user_id)
    do update set
        banned_by = excluded.banned_by,
        reason = excluded.reason,
        expires_at = excluded.expires_at,
        revoked_at = null;

    update public.room_members
    set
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

    return true;
end;
$$;

revoke all on function public.ban_room_member(uuid, uuid, uuid, text, timestamptz)
    from public, anon, authenticated;
grant execute on function public.ban_room_member(uuid, uuid, uuid, text, timestamptz)
    to service_role;

revoke all on function private.capture_message_event()
    from public, anon, authenticated;
