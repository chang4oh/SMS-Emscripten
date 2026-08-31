-- Durable, no-cost room helpers and the missing moderator control surface.
-- Every table and RPC below remains private to the authenticated Edge Function;
-- browser roles never receive direct table or function access.

-- ---------------------------------------------------------------------------
-- AI users are explicitly addressed by a stable @handle. This makes a
-- mention-only, deterministic helper unambiguous and prevents accidental
-- replies to ordinary conversation text.
-- ---------------------------------------------------------------------------

alter table public.room_ai_users
    add column if not exists handle text,
    add column if not exists response_mode text not null default 'mention_only';

-- Existing durable AI identities predate handles. Give each one a valid,
-- room-unique fallback without changing its display name or past messages.
with candidates as (
    select
        bot.id,
        case
            when regexp_replace(lower(bot.display_name), '[^a-z0-9_]+', '', 'g') ~ '^[a-z]'
                then regexp_replace(lower(bot.display_name), '[^a-z0-9_]+', '', 'g')
            else 'helper'
        end as base_handle
    from public.room_ai_users as bot
    where bot.handle is null
       or bot.handle !~ '^[a-z][a-z0-9_]{2,23}$'
)
update public.room_ai_users as bot
set handle = left(candidates.base_handle, 17)
    || '_' || substr(replace(bot.id::text, '-', ''), 1, 6)
from candidates
where candidates.id = bot.id;

do $$
begin
    if not exists (
        select 1
        from pg_constraint
        where conname = 'room_ai_users_handle_format_check'
          and conrelid = 'public.room_ai_users'::regclass
    ) then
        alter table public.room_ai_users
            add constraint room_ai_users_handle_format_check
            check (handle ~ '^[a-z][a-z0-9_]{2,23}$');
    end if;

    if not exists (
        select 1
        from pg_constraint
        where conname = 'room_ai_users_response_mode_check'
          and conrelid = 'public.room_ai_users'::regclass
    ) then
        alter table public.room_ai_users
            add constraint room_ai_users_response_mode_check
            check (response_mode = 'mention_only');
    end if;
end;
$$;

create unique index if not exists room_ai_users_room_handle_unique
    on public.room_ai_users (room_id, handle);

create table if not exists public.ai_reply_jobs (
    id uuid primary key default gen_random_uuid(),
    room_id uuid not null references public.rooms(id) on delete cascade,
    trigger_message_id uuid not null references public.messages(id) on delete cascade,
    ai_user_id uuid not null references public.room_ai_users(id) on delete cascade,
    requested_by uuid references public.profiles(user_id) on delete set null,
    state text not null default 'pending',
    lease_token uuid,
    lease_expires_at timestamptz,
    attempts integer not null default 0,
    reply_client_message_id uuid not null default gen_random_uuid(),
    reply_message_id uuid references public.messages(id) on delete set null,
    created_at timestamptz not null default now(),
    completed_at timestamptz,
    error_code text,
    unique (trigger_message_id, ai_user_id),
    unique (room_id, reply_client_message_id),
    check (state in ('pending', 'processing', 'completed', 'suppressed', 'failed')),
    check (attempts >= 0)
);

create index if not exists ai_reply_jobs_pending_idx
    on public.ai_reply_jobs (room_id, trigger_message_id, created_at)
    where state in ('pending', 'processing');

-- A helper reply has no human sender. This constraint prevents a future client
-- change from pretending to be a helper or emitting an orphaned helper message.
do $$
begin
    if not exists (
        select 1
        from pg_constraint
        where conname = 'messages_ai_user_shape_check'
          and conrelid = 'public.messages'::regclass
    ) then
        alter table public.messages
            add constraint messages_ai_user_shape_check
            check (
                message_kind <> 'ai_user'
                or (sender_id is null and ai_user_id is not null)
            );
    end if;
end;
$$;

-- PostgreSQL considers NULL values distinct in the older human-message
-- idempotency index. Helper messages deliberately use a NULL sender, so they
-- need their own durable idempotency guard.
create unique index if not exists messages_ai_user_client_idempotency_unique
    on public.messages (room_id, ai_user_id, client_message_id)
    where message_kind = 'ai_user';

create or replace function private.enqueue_mentioned_room_helpers()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.message_kind <> 'user' or new.deleted_at is not null then
        return new;
    end if;

    insert into public.ai_reply_jobs (
        room_id,
        trigger_message_id,
        ai_user_id,
        requested_by
    )
    select
        new.room_id,
        new.id,
        bot.id,
        new.sender_id
    from public.rooms as room
    join public.room_ai_users as bot
      on bot.room_id = room.id
     and bot.enabled is true
    where room.id = new.room_id
      and room.archived_at is null
      and room.deleted_at is null
      and room.ai_user_enabled is true
      and new.body ~* ('(^|[^[:alnum:]_])@' || bot.handle || '($|[^[:alnum:]_])')
    on conflict (trigger_message_id, ai_user_id) do nothing;

    return new;
end;
$$;

drop trigger if exists messages_enqueue_mentioned_room_helpers on public.messages;
create trigger messages_enqueue_mentioned_room_helpers
after insert on public.messages
for each row execute function private.enqueue_mentioned_room_helpers();

-- Claiming and completing jobs in database transactions makes duplicate bot
-- replies impossible even when a browser retries a successful message request
-- or multiple members are connected to the same room.
create or replace function public.claim_ai_reply_job(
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
    trigger_author_display_name text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
    -- A disabled/deleted helper must never be revived by a stale job.
    update public.ai_reply_jobs as job
    set
        state = 'suppressed',
        completed_at = now(),
        error_code = 'helper_disabled'
    where job.room_id = p_room_id
      and job.trigger_message_id = p_trigger_message_id
      and job.state in ('pending', 'processing')
      and not exists (
          select 1
          from public.rooms as room
          join public.room_ai_users as bot
            on bot.id = job.ai_user_id
           and bot.room_id = room.id
          join public.messages as source
            on source.id = job.trigger_message_id
           and source.room_id = room.id
           and source.message_kind = 'user'
           and source.deleted_at is null
          where room.id = job.room_id
            and room.archived_at is null
            and room.deleted_at is null
            and room.ai_user_enabled is true
            and bot.enabled is true
      );

    update public.ai_reply_jobs as job
    set
        state = 'failed',
        completed_at = now(),
        error_code = 'retry_limit'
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
        join public.room_ai_users as bot
          on bot.id = job.ai_user_id
         and bot.room_id = room.id
        join public.messages as source
          on source.id = job.trigger_message_id
         and source.room_id = room.id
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
        order by job.created_at, job.id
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
        returning job.id, job.ai_user_id, job.trigger_message_id
    )
    select
        claimed.id,
        bot.id,
        bot.display_name,
        bot.handle,
        source.body,
        source.author_display_name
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
    bot record;
    inserted_message_id uuid;
begin
    if p_body is null
       or char_length(btrim(p_body)) < 1
       or char_length(btrim(p_body)) > 2000 then
        raise exception 'Room helper response is invalid.';
    end if;

    select *
    into job
    from public.ai_reply_jobs
    where id = p_job_id
    for update;

    if not found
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

-- ---------------------------------------------------------------------------
-- Moderator work: record the role that was acted on, preserve reason/expiry
-- details, and enforce the final ban/join/send decision inside Postgres.
-- ---------------------------------------------------------------------------

alter table public.room_bans
    add column if not exists target_role_at_ban text,
    add column if not exists revoked_by uuid references public.profiles(user_id) on delete set null,
    add column if not exists revocation_reason text,
    add column if not exists updated_at timestamptz not null default now();

do $$
begin
    if not exists (
        select 1
        from pg_constraint
        where conname = 'room_bans_target_role_check'
          and conrelid = 'public.room_bans'::regclass
    ) then
        alter table public.room_bans
            add constraint room_bans_target_role_check
            check (target_role_at_ban is null or target_role_at_ban in ('owner', 'moderator', 'member'));
    end if;
    if not exists (
        select 1
        from pg_constraint
        where conname = 'room_bans_reason_length_check'
          and conrelid = 'public.room_bans'::regclass
    ) then
        alter table public.room_bans
            add constraint room_bans_reason_length_check
            check (reason is null or char_length(btrim(reason)) between 1 and 240);
    end if;
    if not exists (
        select 1
        from pg_constraint
        where conname = 'room_bans_revocation_reason_length_check'
          and conrelid = 'public.room_bans'::regclass
    ) then
        alter table public.room_bans
            add constraint room_bans_revocation_reason_length_check
            check (revocation_reason is null or char_length(btrim(revocation_reason)) between 1 and 240);
    end if;
end;
$$;

create index if not exists room_bans_active_room_created_idx
    on public.room_bans (room_id, created_at desc, id desc)
    where revoked_at is null;

create or replace function public.join_room_member(
    p_room_id uuid,
    p_user_id uuid
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    existing_role text;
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

    if exists (
        select 1
        from public.room_bans as ban
        where ban.room_id = p_room_id
          and ban.user_id = p_user_id
          and ban.revoked_at is null
          and (ban.expires_at is null or ban.expires_at > now())
    ) then
        raise exception 'That room is unavailable.';
    end if;

    select role
    into existing_role
    from public.room_members
    where room_id = p_room_id
      and user_id = p_user_id
    for update;

    if found then
        update public.room_members
        set
            left_at = null,
            left_reason = null,
            left_by = null,
            joined_at = now()
        where room_id = p_room_id
          and user_id = p_user_id;
    else
        existing_role := 'member';
        insert into public.room_members (room_id, user_id, role)
        values (p_room_id, p_user_id, existing_role);
    end if;

    return existing_role;
end;
$$;

create or replace function private.enforce_user_message_access()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.message_kind <> 'user' then
        return new;
    end if;

    if new.sender_id is null then
        raise exception 'A user message requires a sender.';
    end if;

    perform 1
    from public.rooms
    where id = new.room_id
      and archived_at is null
      and deleted_at is null
    for share;

    if not found then
        raise exception 'That room is unavailable.';
    end if;

    if not exists (
        select 1
        from public.room_members as membership
        where membership.room_id = new.room_id
          and membership.user_id = new.sender_id
          and membership.left_at is null
    ) then
        raise exception 'Join this room before sending messages.';
    end if;

    if exists (
        select 1
        from public.room_bans as ban
        where ban.room_id = new.room_id
          and ban.user_id = new.sender_id
          and ban.revoked_at is null
          and (ban.expires_at is null or ban.expires_at > now())
    ) then
        raise exception 'You no longer have access to this room.';
    end if;

    return new;
end;
$$;

drop trigger if exists messages_enforce_user_message_access on public.messages;
create trigger messages_enforce_user_message_access
before insert on public.messages
for each row execute function private.enforce_user_message_access();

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
        -- A ban is not a suspended elevated role. Keep the former role in the
        -- ban audit row, but make a future rejoin least-privilege.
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

create or replace function public.unban_room_member(
    p_room_id uuid,
    p_actor_id uuid,
    p_target_user_id uuid,
    p_reason text default null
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

    select id, target_role_at_ban
    into ban_id, target_role
    from public.room_bans
    where room_id = p_room_id
      and user_id = p_target_user_id
      and revoked_at is null
      and (expires_at is null or expires_at > now())
    for update;

    if not found then
        return false;
    end if;
    if target_role = 'owner' then
        raise exception 'Transfer host before changing the current host.';
    end if;
    if actor_role = 'moderator' and target_role is distinct from 'member' then
        raise exception 'Moderators can only act on regular members.';
    end if;

    update public.room_bans
    set
        revoked_at = now(),
        revoked_by = p_actor_id,
        revocation_reason = nullif(btrim(p_reason), ''),
        updated_at = now()
    where id = ban_id;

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
        'member_unbanned',
        jsonb_build_object(
            'ban_id', ban_id,
            'reason', nullif(btrim(p_reason), '')
        )
    );

    return true;
end;
$$;

-- Metrics stay aggregate-only and site-admin-only. Explicit names make the
-- dashboard's room/account totals unambiguous.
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
        'generated_at', now(),
        'online_window_seconds', 120,
        'online_total', (select count(*) from public.profiles where last_seen_at >= now() - interval '2 minutes'),
        'online_registered', (select count(*) from public.profiles where last_seen_at >= now() - interval '2 minutes' and account_kind = 'registered'),
        'online_guests', (select count(*) from public.profiles where last_seen_at >= now() - interval '2 minutes' and account_kind = 'guest'),
        'registered_accounts', (select count(*) from registered),
        'guest_accounts', (select count(*) from auth.users where is_anonymous and deleted_at is null),
        'total_rooms', (select count(*) from public.rooms where deleted_at is null),
        'active_rooms', (select count(*) from public.rooms where archived_at is null and deleted_at is null),
        'retention', (select value from retention)
    );
$$;

revoke all on function
    private.enqueue_mentioned_room_helpers(),
    private.enforce_user_message_access(),
    public.claim_ai_reply_job(uuid, uuid, uuid),
    public.complete_ai_reply_job(uuid, uuid, text),
    public.join_room_member(uuid, uuid),
    public.ban_room_member(uuid, uuid, uuid, text, timestamptz),
    public.unban_room_member(uuid, uuid, uuid, text),
    public.platform_metrics()
from public, anon, authenticated;

grant execute on function
    public.claim_ai_reply_job(uuid, uuid, uuid),
    public.complete_ai_reply_job(uuid, uuid, text),
    public.join_room_member(uuid, uuid),
    public.ban_room_member(uuid, uuid, uuid, text, timestamptz),
    public.unban_room_member(uuid, uuid, uuid, text),
    public.platform_metrics()
to service_role;

alter table public.ai_reply_jobs enable row level security;
revoke all on table public.ai_reply_jobs from anon, authenticated;
