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

    select candidate.room_id
      into job_room_id
      from public.ai_reply_jobs as candidate
     where candidate.id = p_job_id;

    if not found then
        return;
    end if;

    -- Use the same room lock as channel archival to preserve the established
    -- lock ordering while the job and its source are checked.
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
        helper_source.id as ai_user_id,
        helper_source.display_name,
        room.allow_author_colors,
        coalesce(nullif(btrim(helper_source.provider), ''), 'relay-rules') as ai_provider,
        coalesce(nullif(btrim(helper_source.model), ''), 'deterministic-v1') as ai_model
    into bot
    from public.rooms as room
    join public.room_channels as channel
      on channel.id = job.channel_id
     and channel.room_id = room.id
     and channel.archived_at is null
    join public.room_ai_users as helper_source
      on helper_source.id = job.ai_user_id
     and helper_source.room_id = room.id
    join public.messages as source
      on source.id = job.trigger_message_id
     and source.room_id = room.id
     and source.channel_id = job.channel_id
     and source.message_kind = 'user'
     and source.deleted_at is null
    where room.id = job.room_id
      and room.archived_at is null
      and room.deleted_at is null
      and room.ai_user_enabled is true
      and helper_source.enabled is true
      and (
          job.trigger_mode = 'mention'
          or (
              job.trigger_mode = 'auto_question'
              and helper_source.response_mode = 'questions_and_mentions'
          )
          or (
              job.trigger_mode = 'auto_every'
              and helper_source.response_mode = 'every_human_message'
          )
      );

    if not found then
        update public.ai_reply_jobs
        set
            state = 'suppressed',
            completed_at = now(),
            error_code = 'helper_unavailable',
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
        ai_user_id,
        reply_to_message_id,
        ai_provider,
        ai_model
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
        bot.ai_user_id,
        job.trigger_message_id,
        bot.ai_provider,
        bot.ai_model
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
