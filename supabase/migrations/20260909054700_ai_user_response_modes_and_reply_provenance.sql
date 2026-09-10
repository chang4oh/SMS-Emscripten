-- AI users keep a durable, auditable reply relationship while remaining
-- deterministic by default.  A community may have many mention-only helpers,
-- but at most one enabled automatic helper.  The trigger below also applies a
-- short channel-local cooldown, so a burst of human messages cannot turn into
-- a burst of helper replies.

alter table public.room_ai_users
    drop constraint if exists room_ai_users_response_mode_check;

alter table public.room_ai_users
    add constraint room_ai_users_response_mode_check
    check (
        response_mode in (
            'mention_only',
            'questions_and_mentions',
            'every_human_message'
        )
    );

-- Helpers are community-scoped today, not channel-scoped.  Limiting the
-- enabled automatic mode at that scope is deliberately stricter than the
-- per-channel delivery guard below and prevents competing autonomous bots.
create unique index if not exists room_ai_users_one_active_auto_responder_per_room
    on public.room_ai_users (room_id)
    where enabled is true
      and response_mode in ('questions_and_mentions', 'every_human_message');

alter table public.ai_reply_jobs
    add column if not exists trigger_mode text not null default 'mention';

do $$
begin
    if not exists (
        select 1
        from pg_constraint
        where conname = 'ai_reply_jobs_trigger_mode_check'
          and conrelid = 'public.ai_reply_jobs'::regclass
    ) then
        alter table public.ai_reply_jobs
            add constraint ai_reply_jobs_trigger_mode_check
            check (trigger_mode in ('mention', 'auto_question', 'auto_every'));
    end if;
end;
$$;

-- Even if a future trigger change is made incorrectly, this durable guard
-- prevents more than one automatic helper job for any one human message.
create unique index if not exists ai_reply_jobs_one_auto_responder_per_trigger
    on public.ai_reply_jobs (trigger_message_id)
    where trigger_mode in ('auto_question', 'auto_every');

create index if not exists ai_reply_jobs_auto_cooldown_idx
    on public.ai_reply_jobs (room_id, channel_id, created_at desc)
    where trigger_mode in ('auto_question', 'auto_every')
      and state in ('pending', 'processing', 'completed');

-- A reply target is constrained to the same room and channel.  That makes a
-- reply reference safe to expose in the browser-safe message projections and
-- prevents an AI user from linking a response into another community.
alter table public.messages
    add column if not exists reply_to_message_id uuid,
    add column if not exists ai_provider text,
    add column if not exists ai_model text;

do $$
begin
    if not exists (
        select 1
        from pg_constraint
        where conname = 'messages_reply_target_same_channel_fk'
          and conrelid = 'public.messages'::regclass
    ) then
        alter table public.messages
            add constraint messages_reply_target_same_channel_fk
            foreign key (room_id, reply_to_message_id, channel_id)
            references public.messages (room_id, id, channel_id)
            on delete set null (reply_to_message_id)
            deferrable initially immediate
            not valid;
    end if;

    if not exists (
        select 1
        from pg_constraint
        where conname = 'messages_ai_provenance_shape_check'
          and conrelid = 'public.messages'::regclass
    ) then
        -- Older retained helper messages predate provenance snapshots.  They
        -- remain valid with both values NULL; new helper completions fill both.
        alter table public.messages
            add constraint messages_ai_provenance_shape_check
            check (
                (ai_provider is null and ai_model is null)
                or (
                    message_kind = 'ai_user'
                    and ai_provider is not null
                    and ai_model is not null
                    and char_length(btrim(ai_provider)) between 1 and 80
                    and char_length(btrim(ai_model)) between 1 and 120
                )
            ) not valid;
    end if;
end;
$$;

alter table public.messages
    validate constraint messages_reply_target_same_channel_fk;

-- Backfill the reply relationship and provider/model for replies whose job is
-- still retained.  The data is a snapshot, so later helper configuration
-- changes cannot rewrite the provenance of past messages.
update public.messages as message
set
    reply_to_message_id = coalesce(message.reply_to_message_id, job.trigger_message_id),
    ai_provider = coalesce(message.ai_provider, nullif(btrim(bot.provider), ''), 'relay-rules'),
    ai_model = coalesce(message.ai_model, nullif(btrim(bot.model), ''), 'deterministic-v1')
from public.ai_reply_jobs as job
left join public.room_ai_users as bot on bot.id = job.ai_user_id
where job.reply_message_id = message.id
  and message.message_kind = 'ai_user';

-- Realtime delivers only a safe projection, so carry the public attribution
-- fields there as well.  No raw Auth UUID, provider credential, or prompt is
-- ever copied into either projection.
alter table public.channel_message_events
    add column if not exists reply_to_message_id uuid,
    add column if not exists ai_provider text,
    add column if not exists ai_model text;

alter table public.message_events
    add column if not exists reply_to_message_id uuid,
    add column if not exists ai_provider text,
    add column if not exists ai_model text;

update public.channel_message_events as event
set
    reply_to_message_id = message.reply_to_message_id,
    ai_provider = message.ai_provider,
    ai_model = message.ai_model
from public.messages as message
where message.id = event.id;

update public.message_events as event
set
    reply_to_message_id = message.reply_to_message_id,
    ai_provider = message.ai_provider,
    ai_model = message.ai_model
from public.messages as message
where message.id = event.id;

-- Keep both projections in step for new rows and for the rare case where a
-- physically purged source message clears a child reply target via the FK.
create or replace function private.capture_message_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if tg_op = 'UPDATE' then
        update public.channel_message_events
        set
            body = case when new.deleted_at is null then new.body else 'Message removed.' end,
            edited_at = new.edited_at,
            deleted_at = new.deleted_at,
            reply_to_message_id = new.reply_to_message_id,
            ai_provider = new.ai_provider,
            ai_model = new.ai_model
        where id = new.id;

        if exists (
            select 1
            from public.room_channels as channel
            where channel.room_id = new.room_id
              and channel.id = new.channel_id
              and channel.is_default
        ) then
            update public.message_events
            set
                body = case when new.deleted_at is null then new.body else 'Message removed.' end,
                edited_at = new.edited_at,
                deleted_at = new.deleted_at,
                reply_to_message_id = new.reply_to_message_id,
                ai_provider = new.ai_provider,
                ai_model = new.ai_model
            where id = new.id;
        end if;

        return new;
    end if;

    insert into public.channel_message_events (
        id,
        room_id,
        channel_id,
        sender_unique_id,
        client_message_id,
        author_display_name,
        author_account_kind,
        author_color_key,
        message_kind,
        ai_user_id,
        reply_to_message_id,
        ai_provider,
        ai_model,
        body,
        created_at,
        edited_at,
        deleted_at
    )
    select
        new.id,
        new.room_id,
        new.channel_id,
        profile.unique_id,
        new.client_message_id,
        new.author_display_name,
        case
            when new.message_kind = 'user'
                then case when profile.account_kind = 'registered' then 'registered' else 'archived' end
            else null
        end,
        new.author_color_key,
        new.message_kind,
        new.ai_user_id,
        new.reply_to_message_id,
        new.ai_provider,
        new.ai_model,
        case when new.deleted_at is null then new.body else 'Message removed.' end,
        new.created_at,
        new.edited_at,
        new.deleted_at
    from (values (1)) as source(value)
    left join public.profiles as profile on profile.user_id = new.sender_id
    on conflict (id) do nothing;

    if exists (
        select 1
        from public.room_channels as channel
        where channel.room_id = new.room_id
          and channel.id = new.channel_id
          and channel.is_default
    ) then
        insert into public.message_events (
            id,
            room_id,
            channel_id,
            sender_unique_id,
            client_message_id,
            author_display_name,
            author_account_kind,
            author_color_key,
            message_kind,
            ai_user_id,
            reply_to_message_id,
            ai_provider,
            ai_model,
            body,
            created_at,
            edited_at,
            deleted_at
        )
        select
            new.id,
            new.room_id,
            new.channel_id,
            profile.unique_id,
            new.client_message_id,
            new.author_display_name,
            case
                when new.message_kind = 'user'
                    then case when profile.account_kind = 'registered' then 'registered' else 'archived' end
                else null
            end,
            new.author_color_key,
            new.message_kind,
            new.ai_user_id,
            new.reply_to_message_id,
            new.ai_provider,
            new.ai_model,
            case when new.deleted_at is null then new.body else 'Message removed.' end,
            new.created_at,
            new.edited_at,
            new.deleted_at
        from (values (1)) as source(value)
        left join public.profiles as profile on profile.user_id = new.sender_id
        on conflict (id) do nothing;
    end if;

    return new;
end;
$$;

-- A genuine human message is the only source that can queue a helper.  Direct
-- mentions may target any enabled helper.  Automatic replies are selected
-- deterministically, once per channel cooldown, and never run alongside an
-- explicit helper mention.
create or replace function private.enqueue_mentioned_room_helpers()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    has_explicit_helper_mention boolean;
    is_question boolean;
begin
    -- This is the primary AI-to-AI loop guard.  It applies equally to old
    -- helpers, future model-backed helpers, and system messages.
    if new.message_kind <> 'user' or new.deleted_at is not null then
        return new;
    end if;

    insert into public.ai_reply_jobs (
        room_id,
        channel_id,
        trigger_message_id,
        ai_user_id,
        requested_by,
        trigger_mode
    )
    select
        new.room_id,
        new.channel_id,
        new.id,
        bot.id,
        new.sender_id,
        'mention'
    from public.rooms as room
    join public.room_ai_users as bot
      on bot.room_id = room.id
     and bot.enabled is true
    where room.id = new.room_id
      and room.archived_at is null
      and room.deleted_at is null
      and room.ai_user_enabled is true
      and new.body ~* ('(^|[^[:alnum:]_])@' || bot.handle || '($|[^[:alnum:]_])')
    on conflict do nothing;

    select exists (
        select 1
        from public.room_ai_users as bot
        where bot.room_id = new.room_id
          and bot.enabled is true
          and new.body ~* ('(^|[^[:alnum:]_])@' || bot.handle || '($|[^[:alnum:]_])')
    )
    into has_explicit_helper_mention;

    -- A human explicitly chose a helper, so never add an unrelated automatic
    -- response to that same message.
    if has_explicit_helper_mention then
        return new;
    end if;

    is_question := new.body ~ '[?]'
        or btrim(new.body) ~* '^(who|what|when|where|why|how|can|could|would|should|is|are|do|does|did|will|may)($|[[:space:][:punct:]])';

    -- Serialize only automatic decisions for this channel.  A hash collision
    -- can at most add a short wait; it cannot mix room data or permissions.
    perform pg_advisory_xact_lock(hashtext('relay:ai-auto:' || new.channel_id::text));

    if exists (
        select 1
        from public.ai_reply_jobs as recent
        where recent.room_id = new.room_id
          and recent.channel_id = new.channel_id
          and recent.trigger_mode in ('auto_question', 'auto_every')
          and recent.state in ('pending', 'processing', 'completed')
          and recent.created_at > now() - interval '15 seconds'
    ) then
        return new;
    end if;

    insert into public.ai_reply_jobs (
        room_id,
        channel_id,
        trigger_message_id,
        ai_user_id,
        requested_by,
        trigger_mode
    )
    select
        new.room_id,
        new.channel_id,
        new.id,
        bot.id,
        new.sender_id,
        case
            when bot.response_mode = 'questions_and_mentions' then 'auto_question'
            else 'auto_every'
        end
    from public.rooms as room
    join lateral (
        select candidate.id, candidate.response_mode
        from public.room_ai_users as candidate
        where candidate.room_id = room.id
          and candidate.enabled is true
          and (
              candidate.response_mode = 'every_human_message'
              or (
                  candidate.response_mode = 'questions_and_mentions'
                  and is_question
              )
          )
        order by
            case
                when candidate.response_mode = 'questions_and_mentions' then 0
                else 1
            end,
            candidate.created_at,
            candidate.id
        limit 1
    ) as bot on true
    where room.id = new.room_id
      and room.archived_at is null
      and room.deleted_at is null
      and room.ai_user_enabled is true
    on conflict do nothing;

    return new;
end;
$$;

-- The RPC gains result columns for the deterministic worker. PostgreSQL does
-- not permit CREATE OR REPLACE to alter a table-returning function's result
-- signature, so replace this service-role-only function explicitly.
drop function if exists public.claim_ai_reply_job(uuid, uuid, uuid);

create function public.claim_ai_reply_job(
    p_room_id uuid,
    p_trigger_message_id uuid,
    p_lease_token uuid
)
returns table (
    job_id uuid,
    ai_user_id uuid,
    ai_display_name text,
    ai_handle text,
    trigger_body text,
    trigger_author_display_name text,
    trigger_mode text,
    response_mode text,
    ai_provider text,
    ai_model text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
    -- A stale job must never revive a removed helper, a deleted source, or an
    -- automatic mode that a moderator turned off after the job was queued.
    update public.ai_reply_jobs as job
    set
        state = 'suppressed',
        completed_at = now(),
        error_code = 'helper_unavailable',
        lease_token = null,
        lease_expires_at = null
    where job.room_id = p_room_id
      and job.trigger_message_id = p_trigger_message_id
      and job.state in ('pending', 'processing')
      and not exists (
          select 1
          from public.rooms as room
          join public.room_channels as channel
            on channel.id = job.channel_id
           and channel.room_id = room.id
           and channel.archived_at is null
          join public.room_ai_users as bot
            on bot.id = job.ai_user_id
           and bot.room_id = room.id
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
            and bot.enabled is true
            and (
                job.trigger_mode = 'mention'
                or (
                    job.trigger_mode = 'auto_question'
                    and bot.response_mode = 'questions_and_mentions'
                )
                or (
                    job.trigger_mode = 'auto_every'
                    and bot.response_mode = 'every_human_message'
                )
            )
      );

    update public.ai_reply_jobs as job
    set
        state = 'failed',
        completed_at = now(),
        error_code = 'retry_limit',
        lease_token = null,
        lease_expires_at = null
    where job.room_id = p_room_id
      and job.trigger_message_id = p_trigger_message_id
      and job.state in ('pending', 'processing')
      and job.attempts >= 3;

    return query
    with candidate as (
        select job.id
        from public.ai_reply_jobs as job
        join public.rooms as room
          on room.id = job.room_id
        join public.room_channels as channel
          on channel.id = job.channel_id
         and channel.room_id = room.id
         and channel.archived_at is null
        join public.room_ai_users as bot
          on bot.id = job.ai_user_id
         and bot.room_id = room.id
        join public.messages as source
          on source.id = job.trigger_message_id
         and source.room_id = room.id
         and source.channel_id = job.channel_id
        where job.room_id = p_room_id
          and job.trigger_message_id = p_trigger_message_id
          and (
              job.state = 'pending'
              or (job.state = 'processing' and job.lease_expires_at <= now())
          )
          and job.attempts < 3
          and room.archived_at is null
          and room.deleted_at is null
          and room.ai_user_enabled is true
          and bot.enabled is true
          and source.message_kind = 'user'
          and source.deleted_at is null
          and (
              job.trigger_mode = 'mention'
              or (
                  job.trigger_mode = 'auto_question'
                  and bot.response_mode = 'questions_and_mentions'
              )
              or (
                  job.trigger_mode = 'auto_every'
                  and bot.response_mode = 'every_human_message'
              )
          )
        order by
            case when job.trigger_mode = 'mention' then 0 else 1 end,
            job.created_at,
            job.id
        limit 1
        for update of job skip locked
    ), claimed as (
        update public.ai_reply_jobs as job
        set
            state = 'processing',
            lease_token = p_lease_token,
            lease_expires_at = now() + interval '20 seconds',
            attempts = job.attempts + 1
        from candidate
        where job.id = candidate.id
        returning job.id, job.ai_user_id, job.trigger_message_id, job.trigger_mode
    )
    select
        claimed.id,
        bot.id,
        bot.display_name,
        bot.handle,
        source.body,
        source.author_display_name,
        claimed.trigger_mode,
        bot.response_mode,
        coalesce(nullif(btrim(bot.provider), ''), 'relay-rules'),
        coalesce(nullif(btrim(bot.model), ''), 'deterministic-v1')
    from claimed
    join public.room_ai_users as bot on bot.id = claimed.ai_user_id
    join public.messages as source on source.id = claimed.trigger_message_id;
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
        bot.id as ai_user_id,
        bot.display_name,
        room.allow_author_colors,
        coalesce(nullif(btrim(bot.provider), ''), 'relay-rules') as ai_provider,
        coalesce(nullif(btrim(bot.model), ''), 'deterministic-v1') as ai_model
    into bot
    from public.rooms as room
    join public.room_channels as channel
      on channel.id = job.channel_id
     and channel.room_id = room.id
     and channel.archived_at is null
    join public.room_ai_users as bot
      on bot.id = job.ai_user_id
     and bot.room_id = room.id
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
      and bot.enabled is true
      and (
          job.trigger_mode = 'mention'
          or (
              job.trigger_mode = 'auto_question'
              and bot.response_mode = 'questions_and_mentions'
          )
          or (
              job.trigger_mode = 'auto_every'
              and bot.response_mode = 'every_human_message'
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

revoke all on function
    private.enqueue_mentioned_room_helpers(),
    private.capture_message_event()
from public, anon, authenticated;

revoke all on function
    public.claim_ai_reply_job(uuid, uuid, uuid),
    public.complete_ai_reply_job(uuid, uuid, text)
from public, anon, authenticated;

grant execute on function
    public.claim_ai_reply_job(uuid, uuid, uuid),
    public.complete_ai_reply_job(uuid, uuid, text)
to service_role;
