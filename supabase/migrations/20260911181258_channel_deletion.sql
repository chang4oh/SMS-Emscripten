-- Permanent channel deletion, service-only and transactionally scoped.
create or replace function public.delete_room_channel(
    p_room_id uuid, p_channel_id uuid, p_actor_id uuid, p_confirm_name text
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
    source_channel public.room_channels%rowtype;
    actor_role text;
begin
    perform pg_advisory_xact_lock(hashtext('relay:room:' || p_room_id::text));
    if not exists (select 1 from public.profiles where user_id = p_actor_id
        and account_kind = 'registered' and deletion_requested_at is null) then
        raise exception 'A registered account is required.';
    end if;
    perform 1 from public.rooms where id = p_room_id and room_kind = 'community'
        and deleted_at is null and archived_at is null for update;
    if not found then raise exception 'Community unavailable.'; end if;
    select role into actor_role from public.room_members
        where room_id = p_room_id and user_id = p_actor_id and left_at is null for update;
    if actor_role is null or actor_role not in ('owner', 'moderator') then
        raise exception 'Only the host or a moderator can delete channels.';
    end if;
    select * into source_channel from public.room_channels
        where room_id = p_room_id and id = p_channel_id for update;
    if not found then return false; end if;
    if source_channel.is_default then raise exception 'The default channel cannot be deleted.'; end if;
    if p_confirm_name is distinct from source_channel.name then
        raise exception 'The channel name did not match. Reopen settings if it was renamed.';
    end if;
    -- Serialize against authors entering a deletion hold. Any lock conflict
    -- aborts the transaction rather than allowing a partial deletion.
    perform 1 from public.profiles as profile where profile.user_id in (
        select message.sender_id from public.messages as message
        where message.room_id = p_room_id and message.channel_id = p_channel_id
    ) order by profile.user_id for share;
    if exists (
        select 1 from public.messages as message join public.profiles as profile on profile.user_id = message.sender_id
        where message.room_id = p_room_id and message.channel_id = p_channel_id
        and profile.deletion_requested_at is not null
    ) then
        raise exception 'This channel contains an account retention hold. Archive it until the hold is purged.';
    end if;
    delete from public.messages where room_id = p_room_id and channel_id = p_channel_id;
    delete from public.room_channels where room_id = p_room_id and id = p_channel_id;
    insert into public.room_moderation_events(room_id, actor_id, action, metadata)
        values (p_room_id, p_actor_id, 'channel_deleted', jsonb_build_object('channel_id', p_channel_id, 'channel_name', source_channel.name));
    return true;
end;
$$;
revoke all on function public.delete_room_channel(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.delete_room_channel(uuid, uuid, uuid, text) to service_role;
