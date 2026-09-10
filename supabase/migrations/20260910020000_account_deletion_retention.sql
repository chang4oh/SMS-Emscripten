-- Account deletion is intentionally a two-stage process:
--   1. Relay access and authored message visibility end immediately.
--   2. A private 30-day retention hold preserves the raw rows for recovery,
--      abuse review, and reliable background cleanup before permanent purge.
--
-- The scheduled Edge Function is authenticated with a Vault-held opaque
-- credential. Neither the raw credential nor a service-role key is stored in
-- this migration, the browser, or the cron job definition.

create extension if not exists pg_net;

alter table public.profiles
    add column if not exists deletion_requested_at timestamptz;

create index if not exists profiles_deletion_requested_idx
    on public.profiles (deletion_requested_at)
    where deletion_requested_at is not null;

-- This helper already guards every new member/message write and direct-chat
-- creation. Treat an account in the retention hold as unavailable everywhere,
-- not merely in the browser UI.
create or replace function private.is_registered_auth_user(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from auth.users as auth_user
        join public.profiles as profile
          on profile.user_id = auth_user.id
        where auth_user.id = p_user_id
          and auth_user.deleted_at is null
          and auth_user.is_anonymous is false
          and profile.deletion_requested_at is null
    );
$$;

-- A departing member no longer remains in a community roster while their
-- account is privately retained. Existing departure reasons remain unchanged.
alter table public.room_members
    drop constraint if exists room_members_left_reason_check;

alter table public.room_members
    add constraint room_members_left_reason_check
    check (
        (left_reason is null and left_at is null)
        or
        (left_reason in (
            'left',
            'removed',
            'banned',
            'guest_expired',
            'room_deleted',
            'site_closed',
            'account_deleted'
        ) and left_at is not null)
    );

create table if not exists private.account_deletion_requests (
    user_id uuid primary key references public.profiles(user_id) on delete cascade,
    state text not null default 'pending',
    requested_at timestamptz not null default now(),
    purge_after timestamptz not null,
    purge_started_at timestamptz,
    attempt_count integer not null default 0,
    last_error text,
    -- Only self-hosted communities closed by the deletion request appear
    -- here. Direct rooms are never included because they may hold a peer's
    -- history and are closed rather than physically deleted.
    auto_closed_room_ids uuid[] not null default '{}'::uuid[],
    constraint account_deletion_requests_state_check
        check (state in ('pending', 'purging')),
    constraint account_deletion_requests_purge_after_check
        check (purge_after > requested_at),
    constraint account_deletion_requests_attempt_count_check
        check (attempt_count >= 0)
);

create index if not exists account_deletion_requests_due_idx
    on private.account_deletion_requests (purge_after, requested_at)
    where state = 'pending';

alter table private.account_deletion_requests enable row level security;
revoke all on table private.account_deletion_requests from public, anon, authenticated;

create table if not exists private.account_deletion_maintenance_credentials (
    key_name text primary key,
    secret_hash text not null,
    updated_at timestamptz not null default now(),
    constraint account_deletion_maintenance_credentials_hash_check
        check (secret_hash ~ '^[0-9a-f]{64}$')
);

alter table private.account_deletion_maintenance_credentials enable row level security;
revoke all on table private.account_deletion_maintenance_credentials from public, anon, authenticated;

-- The browser never calls these RPCs directly. They are a narrow bridge for
-- the authenticated chat API and the scheduled maintenance Edge Function.
create or replace function public.account_deletion_status(p_user_id uuid)
returns jsonb
language sql
security definer
set search_path to pg_catalog, pg_temp
as $$
    select coalesce(
        (
            select jsonb_build_object(
                'pending', true,
                'state', request.state,
                'purge_after', request.purge_after
            )
            from private.account_deletion_requests as request
            where request.user_id = p_user_id
        ),
        jsonb_build_object('pending', false)
    );
$$;

create or replace function public.begin_account_deletion(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    marker_at timestamptz := now();
    existing_request private.account_deletion_requests%rowtype;
    blocking_rooms jsonb := '[]'::jsonb;
    closed_rooms jsonb := '[]'::jsonb;
    closed_room_ids uuid[] := '{}'::uuid[];
    installation record;
begin
    -- Serialize a request with host transfer, manual room deletion, and any
    -- second browser tab attempting to delete the same account.
    perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 910020));

    perform 1
    from public.profiles as profile
    where profile.user_id = p_user_id
    for update;

    if not found then
        raise exception 'That Relay account no longer exists.';
    end if;

    -- Relay deliberately has no in-app platform ownership transfer. Losing
    -- the only owner would make critical recovery and safety controls unsafe.
    if exists (
        select 1
        from public.site_admins as administrator
        where administrator.user_id = p_user_id
          and administrator.role = 'owner'
    ) then
        return jsonb_build_object('started', false, 'reason', 'platform_owner');
    end if;

    select *
      into existing_request
      from private.account_deletion_requests as request
     where request.user_id = p_user_id
     for update;

    if found then
        return jsonb_build_object(
            'started', true,
            'already_pending', true,
            'purge_after', existing_request.purge_after
        );
    end if;

    -- A host must transfer or close every community that still has other
    -- active members. We intentionally do not make a blind ownership choice.
    with hosted_communities as (
        select room.id, room.name
        from public.rooms as room
        join public.room_members as host_membership
          on host_membership.room_id = room.id
         and host_membership.user_id = p_user_id
         and host_membership.role = 'owner'
         and host_membership.left_at is null
        where room.room_kind = 'community'
          and room.archived_at is null
          and room.deleted_at is null
    ), member_counts as (
        select
            hosted.id,
            hosted.name,
            count(other_members.user_id) filter (
                where other_members.left_at is null
                  and other_members.user_id <> p_user_id
            )::integer as member_count
        from hosted_communities as hosted
        left join public.room_members as other_members
          on other_members.room_id = hosted.id
        group by hosted.id, hosted.name
    )
    select coalesce(
        jsonb_agg(
            jsonb_build_object('name', counts.name, 'member_count', counts.member_count)
            order by lower(counts.name), counts.name
        ) filter (where counts.member_count > 0),
        '[]'::jsonb
    )
      into blocking_rooms
      from member_counts as counts;

    if jsonb_array_length(blocking_rooms) > 0 then
        return jsonb_build_object(
            'started', false,
            'reason', 'hosted_communities',
            'blocking_rooms', blocking_rooms
        );
    end if;

    -- A community containing only the departing host is safely closed now.
    -- Save its exact identifiers so its whole community can be permanently
    -- purged after the same retention hold without touching unrelated rooms.
    select coalesce(array_agg(room.id), '{}'::uuid[])
      into closed_room_ids
      from public.rooms as room
      join public.room_members as host_membership
        on host_membership.room_id = room.id
       and host_membership.user_id = p_user_id
       and host_membership.role = 'owner'
       and host_membership.left_at is null
     where room.room_kind = 'community'
       and room.archived_at is null
       and room.deleted_at is null
       and not exists (
           select 1
           from public.room_members as other_members
           where other_members.room_id = room.id
             and other_members.left_at is null
             and other_members.user_id <> p_user_id
       );

    select coalesce(
        jsonb_agg(jsonb_build_object('name', room.name) order by lower(room.name), room.name),
        '[]'::jsonb
    )
      into closed_rooms
      from public.rooms as room
     where room.id = any(closed_room_ids);

    update public.rooms as room
       set archived_at = marker_at,
           deleted_at = marker_at,
           deleted_by = p_user_id
     where room.id = any(closed_room_ids)
       and room.deleted_at is null;

    update public.room_members as membership
       set left_at = marker_at,
           left_reason = 'room_deleted',
           left_by = p_user_id
     where membership.room_id = any(closed_room_ids)
       and membership.left_at is null;

    insert into public.room_moderation_events (room_id, actor_id, subject_user_id, action, metadata)
    select room.id, p_user_id, null, 'room_deleted', jsonb_build_object('reason', 'account_deletion')
      from public.rooms as room
     where room.id = any(closed_room_ids);

    -- Direct rooms are immediately closed to both participants. Their rows are
    -- retained, not hard-deleted, so a peer's history is never destroyed by
    -- someone else's account deletion.
    update public.rooms as room
       set archived_at = coalesce(room.archived_at, marker_at),
           deleted_at = coalesce(room.deleted_at, marker_at),
           deleted_by = coalesce(room.deleted_by, p_user_id)
     where room.id in (
         select conversation.room_id
         from public.direct_conversations as conversation
         where conversation.user_low = p_user_id
            or conversation.user_high = p_user_id
     );

    -- Remove the account from all live rosters and revoke its immediate room
    -- access. The account cannot remain a silent member during the hold.
    update public.room_members as membership
       set left_at = marker_at,
           left_reason = 'account_deleted',
           left_by = null
     where membership.user_id = p_user_id
       and membership.left_at is null;

    -- `deleted_at` is Relay's redaction boundary: list/history APIs and live
    -- projections immediately omit these messages while their encrypted/raw
    -- records remain available only to the service for the 30-day hold.
    update public.messages as message
       set deleted_at = marker_at,
           deleted_by = p_user_id
     where message.sender_id = p_user_id
       and message.deleted_at is null;

    delete from public.message_reactions as reaction
     where reaction.user_id = p_user_id;

    -- A departing account cannot retain an accepted friendship that could be
    -- used to recreate a direct conversation during the retention period.
    delete from public.friendships as friendship
     where friendship.user_low = p_user_id
        or friendship.user_high = p_user_id;

    delete from public.presence_heartbeats as presence
     where presence.user_id = p_user_id;

    -- Revoke both historical and current Connected Apps immediately. The
    -- membership update above also triggers v2 authority-loss revocation, but
    -- these explicit writes make the boundary deterministic for every scope.
    with revoked_connections as (
        update private.external_app_connections as connection
           set status = 'revoked',
               revoked_at = coalesce(connection.revoked_at, marker_at),
               typing_active = false
         where connection.owner_id = p_user_id
           and connection.status <> 'revoked'
        returning connection.id
    )
    update private.external_app_tokens as token
       set revoked_at = coalesce(token.revoked_at, marker_at)
      from revoked_connections as connection
     where token.connection_id = connection.id
       and token.revoked_at is null;

    for installation in
        select candidate.id
        from private.relay_connect_installations as candidate
        where candidate.installed_by = p_user_id
          and candidate.status <> 'revoked'
    loop
        perform private.revoke_relay_connect_installation(installation.id, marker_at);
    end loop;

    update public.profiles
       set deletion_requested_at = marker_at
     where user_id = p_user_id;

    insert into private.account_deletion_requests (
        user_id,
        state,
        requested_at,
        purge_after,
        auto_closed_room_ids
    )
    values (
        p_user_id,
        'pending',
        marker_at,
        marker_at + interval '30 days',
        closed_room_ids
    );

    return jsonb_build_object(
        'started', true,
        'purge_after', marker_at + interval '30 days',
        'closed_self_hosted_rooms', closed_rooms
    );
end;
$$;

-- Only the scheduled worker may call this verifier. The raw secret exists in
-- Vault and in the request header for milliseconds; the database retains only
-- a SHA-256 digest.
create or replace function public.verify_account_deletion_maintenance_secret(p_secret_hash text)
returns boolean
language sql
security definer
set search_path to pg_catalog, pg_temp
as $$
    select exists (
        select 1
        from private.account_deletion_maintenance_credentials as credential
        where credential.key_name = 'relay-account-maintenance-v1'
          and credential.secret_hash = p_secret_hash
    );
$$;

-- Claim a bounded batch atomically. A stale `purging` claim can be reclaimed
-- after a worker interruption instead of leaving an account retained forever.
create or replace function public.claim_due_account_deletions(p_limit integer default 20)
returns table (user_id uuid)
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    safe_limit integer := greatest(1, least(coalesce(p_limit, 20), 25));
begin
    return query
    with candidates as (
        select request.user_id
        from private.account_deletion_requests as request
        where (request.state = 'pending' and request.purge_after <= now())
           or (
               request.state = 'purging'
               and request.purge_started_at < now() - interval '15 minutes'
           )
        order by request.purge_after asc, request.requested_at asc
        for update skip locked
        limit safe_limit
    ), claimed as (
        update private.account_deletion_requests as request
           set state = 'purging',
               purge_started_at = now(),
               attempt_count = request.attempt_count + 1,
               last_error = null
          from candidates
         where request.user_id = candidates.user_id
        returning request.user_id
    )
    select claimed.user_id
    from claimed;
end;
$$;

-- This final database step intentionally runs before Auth deletion. Once the
-- profile disappears, `messages.sender_id` becomes NULL by FK design and the
-- retained authored rows could no longer be targeted precisely.
create or replace function public.prepare_account_deletion_purge(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    request_row private.account_deletion_requests%rowtype;
    marker_at timestamptz := now();
begin
    select *
      into request_row
      from private.account_deletion_requests as request
     where request.user_id = p_user_id
       and request.state = 'purging'
       and request.purge_after <= marker_at
     for update;

    if not found then
        return false;
    end if;

    -- Self-hosted rooms explicitly closed during the request are fully purged
    -- with their room-owned data after the retention period. Do not expand
    -- this to arbitrary created_by rows: that could erase unrelated history.
    if cardinality(request_row.auto_closed_room_ids) > 0 then
        delete from public.rooms as room
         where room.id = any(request_row.auto_closed_room_ids);
    end if;

    -- A direct-conversation link has cascading FKs to its room. Remove only
    -- that link before deleting the profile, then keep the now-closed direct
    -- room as archival data so the peer's authored messages survive.
    with departed_directs as (
        delete from public.direct_conversations as conversation
         where conversation.user_low = p_user_id
            or conversation.user_high = p_user_id
        returning conversation.room_id
    )
    update public.rooms as room
       set archived_at = coalesce(room.archived_at, marker_at),
           deleted_at = coalesce(room.deleted_at, marker_at),
           deleted_by = coalesce(room.deleted_by, p_user_id)
     where room.id in (select room_id from departed_directs);

    delete from public.message_reactions as reaction
     where reaction.user_id = p_user_id;

    delete from public.messages as message
     where message.sender_id = p_user_id;

    return true;
end;
$$;

create or replace function public.release_account_deletion_purge(
    p_user_id uuid,
    p_error text
)
returns boolean
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
begin
    update private.account_deletion_requests as request
       set state = 'pending',
           purge_started_at = null,
           last_error = left(coalesce(p_error, 'Unknown maintenance failure.'), 500)
     where request.user_id = p_user_id
       and request.state = 'purging';
    return found;
end;
$$;

revoke all on function public.account_deletion_status(uuid) from public, anon, authenticated;
revoke all on function public.begin_account_deletion(uuid) from public, anon, authenticated;
revoke all on function public.verify_account_deletion_maintenance_secret(text) from public, anon, authenticated;
revoke all on function public.claim_due_account_deletions(integer) from public, anon, authenticated;
revoke all on function public.prepare_account_deletion_purge(uuid) from public, anon, authenticated;
revoke all on function public.release_account_deletion_purge(uuid, text) from public, anon, authenticated;

grant execute on function public.account_deletion_status(uuid) to service_role;
grant execute on function public.begin_account_deletion(uuid) to service_role;
grant execute on function public.verify_account_deletion_maintenance_secret(text) to service_role;
grant execute on function public.claim_due_account_deletions(integer) to service_role;
grant execute on function public.prepare_account_deletion_purge(uuid) to service_role;
grant execute on function public.release_account_deletion_purge(uuid, text) to service_role;

-- Generate the maintenance credential exactly once. `vault.create_secret`
-- returns an ID, not the raw token; the raw value is never selected or logged.
do $$
begin
    if not exists (
        select 1
        from vault.decrypted_secrets
        where name = 'relay-account-maintenance-v1'
    ) then
        perform vault.create_secret(
            encode(extensions.gen_random_bytes(32), 'hex'),
            'relay-account-maintenance-v1'
        );
    end if;
end;
$$;

insert into private.account_deletion_maintenance_credentials (key_name, secret_hash, updated_at)
select
    'relay-account-maintenance-v1',
    encode(extensions.digest(secret.decrypted_secret, 'sha256'), 'hex'),
    now()
from vault.decrypted_secrets as secret
where secret.name = 'relay-account-maintenance-v1'
order by secret.created_at desc
limit 1
on conflict (key_name)
do update set
    secret_hash = excluded.secret_hash,
    updated_at = excluded.updated_at;

-- A daily background run is sufficient because this is an exact 30-day hold,
-- not a user-facing real-time action. pg_net invokes the Edge Function after
-- the cron transaction commits, with the Vault secret supplied at run time.
do $$
declare
    existing_job record;
begin
    for existing_job in
        select jobid
        from cron.job
        where jobname = 'relay-purge-deleted-accounts'
    loop
        perform cron.unschedule(existing_job.jobid);
    end loop;

    perform cron.schedule(
        'relay-purge-deleted-accounts',
        '23 3 * * *',
        $cron$
            select net.http_post(
                url := 'https://khmrufbesaoffxoruesz.supabase.co/functions/v1/relay-account-maintenance',
                headers := jsonb_build_object(
                    'Content-Type', 'application/json',
                    'x-relay-maintenance-key', (
                        select decrypted_secret
                        from vault.decrypted_secrets
                        where name = 'relay-account-maintenance-v1'
                        order by created_at desc
                        limit 1
                    )
                ),
                body := jsonb_build_object('source', 'scheduled-account-retention'),
                timeout_milliseconds := 10000
            );
        $cron$
    );
end;
$$;
