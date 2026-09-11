CREATE OR REPLACE FUNCTION private.prepare_room_channel()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
    source_room_kind text;
    existing_channel_id uuid;
begin
    if tg_op = 'UPDATE' then
        if new.room_id is distinct from old.room_id then
            raise exception 'A channel cannot be moved to another room.';
        end if;
        if new.is_default is distinct from old.is_default then
            raise exception 'The default-channel designation is immutable.';
        end if;
        if new.channel_type is distinct from old.channel_type then
            raise exception 'The channel type is immutable.';
        end if;
        -- Once archived, only the referenced actor may be cleared by the
        -- foreign key's ON DELETE SET NULL action. History metadata itself is
        -- otherwise immutable.
        if old.archived_at is not null
           and (
               (new.archived_at is distinct from old.archived_at and new.archived_at is not null)
               or (
                   new.archived_by is distinct from old.archived_by
                   and new.archived_by is not null
               )
               or new.name is distinct from old.name
               or new.position is distinct from old.position
               or new.is_hidden is distinct from old.is_hidden
           ) then
            raise exception 'An archived channel is immutable.';
        end if;
        if new.archived_at is null and new.archived_by is not null then
            raise exception 'A restored channel cannot retain an archive actor.';
        end if;
    elsif new.archived_at is not null or new.archived_by is not null then
        raise exception 'A new channel cannot start archived.';
    end if;

    select room.room_kind
      into source_room_kind
      from public.rooms as room
     where room.id = new.room_id
     for update;

    if not found then
        raise exception 'That room is unavailable.';
    end if;

    new.name := btrim(regexp_replace(coalesce(new.name, ''), '\s+', ' ', 'g'));
    new.name_key := lower(new.name);
    new.channel_type := coalesce(new.channel_type, 'text');
    new.position := coalesce(new.position, 0);
    new.updated_at := now();

    if new.archived_at is not null then
        if new.is_default then
            raise exception 'A room default channel cannot be archived.';
        end if;
        if source_room_kind = 'direct' then
            raise exception 'Direct conversation channels cannot be archived.';
        end if;
        -- Require a real registered actor when archival is first performed.
        -- A later account deletion is allowed to clear that optional reference.
        if not (tg_op = 'UPDATE' and old.archived_at is not null)
           and (
               new.archived_by is null
               or not private.is_registered_auth_user(new.archived_by)
           ) then
            raise exception 'An archived channel requires a registered Relay actor.';
        end if;
    end if;

    if source_room_kind = 'direct' then
        if new.is_default is distinct from true
           or new.is_hidden is distinct from true
           or new.position <> 0 then
            raise exception 'Direct conversations require one hidden default channel.';
        end if;

        select channel.id
          into existing_channel_id
          from public.room_channels as channel
         where channel.room_id = new.room_id
           and (tg_op = 'INSERT' or channel.id <> old.id)
         limit 1;

        if existing_channel_id is not null then
            raise exception 'Direct conversations cannot have multiple channels.';
        end if;
    end if;

    return new;
end;
$function$
;
create or replace function public.restore_room_channel(p_room_id uuid, p_channel_id uuid, p_actor_id uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare source_channel public.room_channels%rowtype; actor_role text;
begin
    perform pg_advisory_xact_lock(hashtext('relay:room:' || p_room_id::text));
    if not exists (select 1 from public.profiles where user_id = p_actor_id and account_kind = 'registered' and deletion_requested_at is null) then
        raise exception 'A registered account is required.';
    end if;
    perform 1 from public.rooms where id = p_room_id and room_kind = 'community' and deleted_at is null and archived_at is null for update;
    if not found then raise exception 'Server unavailable.'; end if;
    select role into actor_role from public.room_members where room_id = p_room_id and user_id = p_actor_id and left_at is null for update;
    if actor_role is null or actor_role not in ('owner', 'moderator') then raise exception 'Only the host or a moderator can restore channels.'; end if;
    select * into source_channel from public.room_channels where room_id = p_room_id and id = p_channel_id for update;
    if not found then return false; end if;
    if source_channel.archived_at is null then return true; end if;
    update public.room_channels set archived_at = null, archived_by = null where id = p_channel_id and room_id = p_room_id;
    insert into public.room_moderation_events(room_id, actor_id, action, metadata)
        values (p_room_id,p_actor_id,'channel_restored',jsonb_build_object('channel_id',p_channel_id,'channel_name',source_channel.name));
    return true;
end;
$$;
revoke all on function public.restore_room_channel(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.restore_room_channel(uuid,uuid,uuid) to service_role;
