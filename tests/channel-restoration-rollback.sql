-- Disposable rows only. Always execute the complete BEGIN ... ROLLBACK block.
begin;
set local role service_role;
do $$
declare
    actor uuid;
    test_room uuid;
    default_channel uuid;
    test_channel uuid;
    test_message uuid;
    rejected boolean;
begin
    select user_id into actor from public.profiles
        where account_kind = 'registered' and deletion_requested_at is null limit 1;
    if actor is null then raise exception 'A registered fixture actor is required.'; end if;
    insert into public.rooms(name, created_by) values ('rollback-' || gen_random_uuid()::text, actor) returning id into test_room;
    insert into public.room_members(room_id,user_id,role) values(test_room,actor,'owner');
    select id into default_channel from public.room_channels where room_id=test_room and is_default;
    insert into public.room_channels(room_id,name,name_key,created_by) values(test_room,'temporary','temporary',actor) returning id into test_channel;
    insert into public.messages(room_id,channel_id,sender_id,client_message_id,body,author_display_name)
        values(test_room,test_channel,actor,gen_random_uuid(),'Disposable rollback test','Test') returning id into test_message;
    update public.room_channels set archived_at=now(), archived_by=actor where id=test_channel;
    update public.room_members set role='member' where room_id=test_room and user_id=actor;
    rejected := false;
    begin
        perform public.restore_room_channel(test_room,test_channel,actor);
    exception when others then rejected := sqlerrm like '%host or a moderator%'; end;
    if not rejected then raise exception 'Restore permission protection failed.'; end if;
    update public.room_members set role='owner' where room_id=test_room and user_id=actor;
    if not public.restore_room_channel(test_room,test_channel,actor) then raise exception 'Restore failed.'; end if;
    if exists(select 1 from public.room_channels where id=test_channel and (archived_at is not null or archived_by is not null)) then raise exception 'Still archived.'; end if;
    if not exists(select 1 from public.messages where id=test_message) then raise exception 'Restoration lost history.'; end if;
    if not exists(select 1 from public.room_moderation_events where room_id=test_room and action='channel_restored') then raise exception 'Restore audit missing.'; end if;
    update public.room_channels set archived_at=now(), archived_by=actor where id=test_channel;
    if not public.delete_room_channel(test_room,test_channel,actor,'temporary') then raise exception 'Deletion failed.'; end if;
    if exists(select 1 from public.messages where id=test_message) then raise exception 'Message cleanup failed.'; end if;
    if exists(select 1 from public.room_channels where id=test_channel) then raise exception 'Channel cleanup failed.'; end if;
    if not exists(select 1 from public.room_channels where id=default_channel) then raise exception 'Default lost.'; end if;
    if not exists(select 1 from public.room_moderation_events where room_id=test_room and action='channel_deleted') then raise exception 'Audit missing.'; end if;
end;
$$;
set constraints all immediate;
rollback;
