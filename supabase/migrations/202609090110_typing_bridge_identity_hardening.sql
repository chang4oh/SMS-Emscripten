-- Relay typing bridge v2: canonical member identity and preview enforcement.
--
-- Typing remains ephemeral Realtime Broadcast data. Browser sessions no longer
-- receive permission to write arbitrary typing payloads directly; the
-- service-role relay-bridge validates every sender and emits the safe payload.
-- The existing read policy remains in place so current registered members can
-- continue subscribing to their room's private typing topic.

-- Service-role bridge calls are the sole typing broadcasters. This prevents an
-- authenticated browser from impersonating another member in a raw Broadcast
-- payload after the browser switches to the bridge.
drop policy if exists relay_typing_broadcast_write on realtime.messages;
drop policy if exists relay_typing_broadcast_write_service_role on realtime.messages;
create policy relay_typing_broadcast_write_service_role
on realtime.messages
for insert
to service_role
with check (
    extension = 'broadcast'
    and private is true
    and event = 'typing'
);

-- The old function's result shape did not expose whether the room permits a
-- draft preview. PostgreSQL cannot replace a function while changing its
-- TABLE return shape, so recreate this service-role-only RPC transactionally.
drop function if exists public.claim_external_app_typing(text, boolean);

create function public.claim_external_app_typing(
    p_token_hash text,
    p_typing boolean
)
returns table (
    connection_id uuid,
    room_id uuid,
    channel_id uuid,
    app_name text,
    actor_id uuid,
    sender_unique_id text,
    preview_allowed boolean,
    accepted boolean
)
language plpgsql
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    token private.external_app_tokens%rowtype;
    app_connection private.external_app_connections%rowtype;
    marker_at timestamptz := now();
    sender_id text;
    preview_is_allowed boolean := false;
begin
    if coalesce(p_token_hash, '') !~ '^[0-9a-f]{64}$' then
        return;
    end if;

    select *
      into token
      from private.external_app_tokens as candidate
     where candidate.token_hash = p_token_hash
       and candidate.revoked_at is null
     for update;

    if not found then
        return;
    end if;

    select *
      into app_connection
      from private.external_app_connections as candidate
     where candidate.id = token.connection_id
       and candidate.status = 'active'
       and candidate.typing_enabled is true
     for update;

    if not found then
        return;
    end if;

    -- Bind the opaque app token to a currently available community channel and
    -- read the preview setting from the same authoritative room row.
    if not private.is_registered_auth_user(app_connection.owner_id) then
        update private.external_app_connections
           set status = 'revoked',
               revoked_at = marker_at,
               typing_active = false
         where id = app_connection.id
           and status <> 'revoked';
        update private.external_app_tokens
           set revoked_at = coalesce(revoked_at, marker_at)
         where connection_id = app_connection.id
           and revoked_at is null;
        return;
    end if;

    select coalesce(room.typing_preview_enabled, false)
      into preview_is_allowed
      from public.room_members as membership
      join public.rooms as room
        on room.id = membership.room_id
       and room.archived_at is null
       and room.deleted_at is null
       and room.room_kind = 'community'
      join public.room_channels as channel
        on channel.room_id = membership.room_id
       and channel.id = app_connection.channel_id
       and channel.archived_at is null
       and channel.is_hidden is false
     where membership.room_id = app_connection.room_id
       and membership.user_id = app_connection.owner_id
       and membership.left_at is null
       and not exists (
           select 1
             from public.room_bans as ban
            where ban.room_id = membership.room_id
              and ban.user_id = membership.user_id
              and ban.revoked_at is null
              and (ban.expires_at is null or ban.expires_at > marker_at)
       )
     limit 1;

    if not found then
        update private.external_app_connections
           set status = 'revoked',
               revoked_at = marker_at,
               typing_active = false
         where id = app_connection.id
           and status <> 'revoked';
        update private.external_app_tokens
           set revoked_at = coalesce(revoked_at, marker_at)
         where connection_id = app_connection.id
           and revoked_at is null;
        return;
    end if;

    select profile.unique_id
      into sender_id
      from public.profiles as profile
     where profile.user_id = app_connection.owner_id
       and profile.account_kind = 'registered';

    if sender_id is null then
        return;
    end if;

    -- A fresh start is emitted immediately, then bounded to four true events
    -- per second. Repeated stop events are harmless no-ops, so a noisy client
    -- cannot turn each physical keypress into durable database work.
    if (p_typing is true
        and app_connection.typing_active is true
        and app_connection.last_typing_at is not null
        and app_connection.last_typing_at > marker_at - interval '250 milliseconds')
       or (p_typing is false and app_connection.typing_active is false) then
        return query
        select
            app_connection.id,
            app_connection.room_id,
            app_connection.channel_id,
            app_connection.app_name,
            app_connection.owner_id,
            sender_id,
            preview_is_allowed,
            false;
        return;
    end if;

    update private.external_app_connections as current_connection
       set typing_active = coalesce(p_typing, false),
           last_used_at = marker_at,
           last_typing_at = case
               when p_typing is true then marker_at
               else current_connection.last_typing_at
           end
     where current_connection.id = app_connection.id;

    update private.external_app_tokens
       set last_used_at = marker_at
     where id = token.id;

    return query
    select
        app_connection.id,
        app_connection.room_id,
        app_connection.channel_id,
        app_connection.app_name,
        app_connection.owner_id,
        sender_id,
        preview_is_allowed,
        true;
end;
$$;

-- This canonical lookup is intentionally service-role-only. relay-bridge
-- validates the user's JWT first and supplies that verified user ID; the RPC
-- then verifies current registered membership, the exact live channel, and
-- the profile identity that is safe to broadcast.
create or replace function public.claim_member_typing(
    p_member_id uuid,
    p_room_id uuid,
    p_channel_id uuid
)
returns table (
    room_id uuid,
    channel_id uuid,
    actor_id uuid,
    sender_unique_id text,
    display_name text,
    preview_allowed boolean
)
language plpgsql
stable
security definer
set search_path to pg_catalog, pg_temp
as $$
declare
    marker_at timestamptz := now();
begin
    if p_member_id is null
       or p_room_id is null
       or p_channel_id is null
       or not private.is_registered_auth_user(p_member_id) then
        return;
    end if;

    return query
    select
        room.id,
        channel.id,
        profile.user_id,
        profile.unique_id,
        profile.display_name,
        coalesce(room.typing_preview_enabled, false)
      from public.profiles as profile
      join public.room_members as membership
        on membership.user_id = profile.user_id
       and membership.room_id = p_room_id
       and membership.left_at is null
      join public.rooms as room
        on room.id = membership.room_id
       and room.archived_at is null
       and room.deleted_at is null
      join public.room_channels as channel
        on channel.room_id = room.id
       and channel.id = p_channel_id
       and channel.archived_at is null
     where profile.user_id = p_member_id
       and profile.account_kind = 'registered'
       and profile.unique_id is not null
       and btrim(profile.unique_id) <> ''
       and profile.display_name is not null
       and btrim(profile.display_name) <> ''
       and not exists (
           select 1
             from public.room_bans as ban
            where ban.room_id = membership.room_id
              and ban.user_id = membership.user_id
              and ban.revoked_at is null
              and (ban.expires_at is null or ban.expires_at > marker_at)
       )
     limit 1;
end;
$$;

-- Both typing claims are privileged server APIs, never browser RPC endpoints.
revoke all on function public.claim_external_app_typing(text, boolean) from public, anon, authenticated;
revoke all on function public.claim_member_typing(uuid, uuid, uuid) from public, anon, authenticated;

grant execute on function public.claim_external_app_typing(text, boolean) to service_role;
grant execute on function public.claim_member_typing(uuid, uuid, uuid) to service_role;
