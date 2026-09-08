-- Archive/channel AI worker lock ordering
--
-- Channel archival and helper completion both touch a room and a reply job.
-- Take the same short transaction-scoped room lock before either path takes
-- row locks. That prevents the former room->job / latter job->room cycle
-- without changing message history, permissions, or retained archive data.

create or replace function public.archive_room_channel(
    p_room_id uuid,
    p_channel_id uuid,
    p_actor_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    source_room_kind text;
    actor_role text;
    source_is_default boolean;
begin
    -- A hash collision only makes two independent rooms wait briefly; it can
    -- never grant access or mix their data. The lock lasts for this RPC only.
    perform pg_advisory_xact_lock(hashtext('relay:room:' || p_room_id::text));

    if not private.is_registered_auth_user(p_actor_id) then
        raise exception 'A registered Relay account is required.';
    end if;

    select room.room_kind
      into source_room_kind
      from public.rooms as room
     where room.id = p_room_id
       and room.archived_at is null
       and room.deleted_at is null
     for update;

    if not found or source_room_kind <> 'community' then
        raise exception 'That community room is unavailable.';
    end if;

    select membership.role
      into actor_role
      from public.room_members as membership
     where membership.room_id = p_room_id
       and membership.user_id = p_actor_id
       and membership.left_at is null
     for update;

    if actor_role is null or actor_role not in ('owner', 'moderator') then
        raise exception 'Only the host or a moderator can manage channels.';
    end if;

    select channel.is_default
      into source_is_default
      from public.room_channels as channel
     where channel.room_id = p_room_id
       and channel.id = p_channel_id
       and channel.archived_at is null
     for update;

    if not found then
        return false;
    end if;
    if source_is_default then
        raise exception 'The default channel cannot be archived.';
    end if;

    update public.room_channels
    set
        archived_at = now(),
        archived_by = p_actor_id
    where room_id = p_room_id
      and id = p_channel_id
      and archived_at is null;

    update public.ai_reply_jobs as job
    set
        state = 'suppressed',
        completed_at = now(),
        error_code = 'channel_archived',
        lease_token = null,
        lease_expires_at = null
    where job.room_id = p_room_id
      and job.channel_id = p_channel_id
      and job.state in ('pending', 'processing');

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
        'channel_archived',
        jsonb_build_object('channel_id', p_channel_id)
    );

    return true;
end;
$$;

create or replace function public.complete_ai_reply_job(
    p_job_id uuid,
    p_lease_token uuid,
    p_body text
)
returns table (
    completion_state text,
    message_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
    job public.ai_reply_jobs%rowtype;
    job_room_id uuid;
    bot record;
    inserted_message_id uuid;
begin
    if p_body is null
       or char_length(btrim(p_body)) < 1
       or char_length(btrim(p_body)) > 2000 then
        raise exception 'Room helper response is invalid.';
    end if;

    -- Read the room identifier without taking a row lock, then take the same
    -- advisory lock used by archive_room_channel before the job row can be
    -- locked. A stale or missing job simply has nothing to complete.
    select candidate.room_id
      into job_room_id
      from public.ai_reply_jobs as candidate
     where candidate.id = p_job_id;

    if not found then
        return;
    end if;

    perform pg_advisory_xact_lock(hashtext('relay:room:' || job_room_id::text));

    select *
    into job
    from public.ai_reply_jobs
    where id = p_job_id
    for update;

    if not found
       or job.room_id is distinct from job_room_id
       or job.state <> 'processing'
       or job.lease_token is distinct from p_lease_token
       or job.lease_expires_at is null
       or job.lease_expires_at <= now() then
        return;
    end if;

    select
        room.id as room_id,
        bot.id as ai_user_id,
        bot.display_name,
        room.allow_author_colors
    into bot
    from public.rooms as room
    join public.room_channels as channel
      on channel.id = job.channel_id
     and channel.room_id = room.id
     and channel.archived_at is null
    join public.room_ai_users as bot
      on bot.id = job.ai_user_id
     and bot.room_id = room.id
    where room.id = job.room_id
      and room.archived_at is null
      and room.deleted_at is null
      and room.ai_user_enabled is true
      and bot.enabled is true;

    if not found then
        update public.ai_reply_jobs
        set
            state = 'suppressed',
            completed_at = now(),
            error_code = 'helper_disabled',
            lease_token = null,
            lease_expires_at = null
        where id = job.id;
        return query select 'suppressed'::text, null::uuid;
        return;
    end if;

    insert into public.messages (
        room_id,
        channel_id,
        sender_id,
        client_message_id,
        body,
        author_display_name,
        author_color_key,
        message_kind,
        ai_user_id
    )
    values (
        job.room_id,
        job.channel_id,
        null,
        job.reply_client_message_id,
        btrim(p_body),
        bot.display_name,
        case when bot.allow_author_colors then 'violet' else 'slate' end,
        'ai_user',
        bot.ai_user_id
    )
    on conflict (room_id, ai_user_id, client_message_id)
        where message_kind = 'ai_user'
    do nothing
    returning id into inserted_message_id;

    if inserted_message_id is null then
        select message.id
        into inserted_message_id
        from public.messages as message
        where message.room_id = job.room_id
          and message.channel_id = job.channel_id
          and message.ai_user_id = bot.ai_user_id
          and message.client_message_id = job.reply_client_message_id
          and message.message_kind = 'ai_user';
    end if;

    update public.ai_reply_jobs
    set
        state = 'completed',
        reply_message_id = inserted_message_id,
        completed_at = now(),
        error_code = null,
        lease_token = null,
        lease_expires_at = null
    where id = job.id;

    return query select 'completed'::text, inserted_message_id;
end;
$$;

revoke all on function public.archive_room_channel(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.complete_ai_reply_job(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.archive_room_channel(uuid, uuid, uuid) to service_role;
grant execute on function public.complete_ai_reply_job(uuid, uuid, text) to service_role;
