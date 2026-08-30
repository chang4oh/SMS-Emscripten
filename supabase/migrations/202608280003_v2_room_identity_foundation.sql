-- V2 foundation: keeps the existing v1 browser/API compatible while adding the
-- server-side data needed for public discovery, private name-based joins,
-- permanent-account roles, moderation, and privacy-preserving metrics.

-- ---------------------------------------------------------------------------
-- Profiles: public identity is short and immutable; display names are public,
-- mutable, and globally unique without ever exposing the Auth UUID.
-- ---------------------------------------------------------------------------

alter table public.profiles
    add column if not exists unique_id text,
    add column if not exists display_name_key text,
    add column if not exists message_color_key text not null default 'sky',
    add column if not exists last_seen_at timestamptz,
    add column if not exists account_kind text not null default 'guest',
    add column if not exists registered_at timestamptz;

create or replace function private.generate_profile_unique_id()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    candidate text;
begin
    loop
        -- 48 random bits plus a human-recognizable prefix. The unique index
        -- below remains the final collision guard.
        candidate := 'U-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
        exit when not exists (
            select 1
            from public.profiles as profile
            where profile.unique_id = candidate
        );
    end loop;
    return candidate;
end;
$$;

revoke all on function private.generate_profile_unique_id() from public, anon, authenticated;

update public.profiles
set unique_id = private.generate_profile_unique_id()
where unique_id is null;

update public.profiles
set last_seen_at = coalesce(last_seen_at, created_at, now())
where last_seen_at is null;

update public.profiles as profile
set registered_at = coalesce(profile.registered_at, profile.created_at, now())
from auth.users as auth_user
where auth_user.id = profile.user_id
  and auth_user.is_anonymous is false
  and profile.registered_at is null;

-- Existing temporary profiles share names such as "Guest". Keep every profile
-- usable by normalizing duplicates to a short, stable suffix before adding the
-- uniqueness guarantee. This intentionally does not alter a unique name.
with canonical as (
    select
        profile.user_id,
        profile.unique_id,
        coalesce(nullif(btrim(regexp_replace(profile.display_name, '\s+', ' ', 'g')), ''), 'Guest') as base_name,
        row_number() over (
            partition by lower(coalesce(nullif(btrim(regexp_replace(profile.display_name, '\s+', ' ', 'g')), ''), 'Guest'))
            order by profile.created_at, profile.user_id
        ) as duplicate_rank
    from public.profiles as profile
), normalized as (
    select
        user_id,
        case
            when lower(base_name) = 'guest' then 'Guest-' || replace(unique_id, 'U-', '')
            when duplicate_rank > 1 then left(base_name, 26) || '-' || replace(unique_id, 'U-', '')
            else base_name
        end as display_name
    from canonical
)
update public.profiles as profile
set
    display_name = normalized.display_name,
    display_name_key = lower(normalized.display_name)
from normalized
where normalized.user_id = profile.user_id;

alter table public.profiles
    alter column unique_id set not null,
    alter column display_name_key set not null,
    alter column last_seen_at set not null,
    alter column last_seen_at set default now();

create unique index if not exists profiles_unique_id_unique
    on public.profiles (unique_id);

create unique index if not exists profiles_display_name_key_unique
    on public.profiles (display_name_key);

create index if not exists profiles_last_seen_at_idx
    on public.profiles (last_seen_at);

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'profiles_account_kind_check'
          and conrelid = 'public.profiles'::regclass
    ) then
        alter table public.profiles
            add constraint profiles_account_kind_check
            check (account_kind in ('guest', 'registered'));
    end if;
end;
$$;

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'profiles_unique_id_format'
          and conrelid = 'public.profiles'::regclass
    ) then
        alter table public.profiles
            add constraint profiles_unique_id_format
            check (unique_id ~ '^U-[0-9A-F]{12}$');
    end if;
end;
$$;

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'profiles_message_color_key_check'
          and conrelid = 'public.profiles'::regclass
    ) then
        alter table public.profiles
            add constraint profiles_message_color_key_check
            check (message_color_key in ('sky', 'violet', 'rose', 'amber', 'mint', 'coral', 'slate', 'indigo'));
    end if;
end;
$$;

create table if not exists public.profile_display_name_history (
    user_id uuid not null references public.profiles(user_id) on delete cascade,
    display_name text not null,
    changed_at timestamptz not null default now(),
    primary key (user_id, display_name)
);

create index if not exists profile_display_name_history_user_changed_idx
    on public.profile_display_name_history (user_id, changed_at desc);

alter table public.profile_display_name_history enable row level security;
revoke all on table public.profile_display_name_history from anon, authenticated;

create or replace function private.prepare_profile_v2_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if tg_op = 'UPDATE'
       and old.unique_id is not null
       and new.unique_id is distinct from old.unique_id then
        raise exception 'Unique ID cannot be changed.';
    end if;

    if new.unique_id is null then
        new.unique_id := private.generate_profile_unique_id();
    end if;

    new.display_name := coalesce(
        nullif(btrim(regexp_replace(new.display_name, '\s+', ' ', 'g')), ''),
        'Guest-' || replace(new.unique_id, 'U-', '')
    );
    new.display_name_key := lower(new.display_name);
    new.message_color_key := coalesce(new.message_color_key, 'sky');
    new.account_kind := coalesce(new.account_kind, 'guest');
    if new.account_kind = 'registered' and new.registered_at is null then
        new.registered_at := case
            when tg_op = 'UPDATE' then coalesce(old.registered_at, now())
            else now()
        end;
    end if;
    return new;
end;
$$;

create or replace function private.record_display_name_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if old.display_name is distinct from new.display_name then
        insert into public.profile_display_name_history (user_id, display_name, changed_at)
        values (old.user_id, old.display_name, now())
        on conflict (user_id, display_name)
        do update set changed_at = excluded.changed_at;
    end if;
    return new;
end;
$$;

drop trigger if exists profiles_prepare_v2_fields on public.profiles;
create trigger profiles_prepare_v2_fields
before insert or update
on public.profiles
for each row execute function private.prepare_profile_v2_fields();

drop trigger if exists profiles_record_display_name_history on public.profiles;
create trigger profiles_record_display_name_history
before update of display_name on public.profiles
for each row execute function private.record_display_name_history();

-- New Auth identities begin with a generated display name and a short public
-- identifier. `username` is retained only for v1 compatibility and is no
-- longer exposed or mutable in the v2 API.
create or replace function private.on_auth_user_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    generated_unique_id text;
    generated_display_name text;
begin
    generated_unique_id := private.generate_profile_unique_id();
    generated_display_name := 'Guest-' || replace(generated_unique_id, 'U-', '');

    insert into public.profiles (
        user_id,
        unique_id,
        username,
        display_name,
        display_name_key,
        message_color_key,
        account_kind,
        registered_at,
        last_seen_at,
        created_at,
        updated_at
    )
    values (
        new.id,
        generated_unique_id,
        private.generate_guest_username(),
        generated_display_name,
        lower(generated_display_name),
        'sky',
        case when new.is_anonymous then 'guest' else 'registered' end,
        case when new.is_anonymous then null else coalesce(new.created_at, now()) end,
        coalesce(new.last_sign_in_at, new.created_at, now()),
        coalesce(new.created_at, now()),
        now()
    )
    on conflict (user_id) do nothing;
    return new;
end;
$$;

create or replace function private.sync_profile_account_kind()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    update public.profiles
    set
        account_kind = case when new.is_anonymous then 'guest' else 'registered' end,
        registered_at = case
            when new.is_anonymous then registered_at
            else coalesce(registered_at, now())
        end,
        last_seen_at = greatest(last_seen_at, coalesce(new.last_sign_in_at, now()))
    where user_id = new.id;

    if new.is_anonymous is false then
        update public.room_members
        set legacy_guest_manager = false
        where user_id = new.id
          and legacy_guest_manager is true;
    end if;
    return new;
end;
$$;

drop trigger if exists auth_users_sync_profile_account_kind on auth.users;
create trigger auth_users_sync_profile_account_kind
after update of is_anonymous, last_sign_in_at on auth.users
for each row execute function private.sync_profile_account_kind();

-- ---------------------------------------------------------------------------
-- Rooms: UUIDs remain internal. `name_key` makes an exact name sufficient for
-- joining and prevents ambiguous private-room lookups.
-- ---------------------------------------------------------------------------

alter table public.rooms
    add column if not exists name_key text,
    add column if not exists assistant_enabled boolean not null default false,
    add column if not exists ai_user_enabled boolean not null default false,
    add column if not exists allow_author_colors boolean not null default true,
    add column if not exists settings_revision integer not null default 1,
    add column if not exists deleted_at timestamptz,
    add column if not exists deleted_by uuid references public.profiles(user_id) on delete set null,
    add column if not exists private_pending_password boolean not null default false;

update public.rooms
set name_key = lower(btrim(regexp_replace(name, '\s+', ' ', 'g')))
where name_key is null;

alter table public.rooms
    alter column name_key set not null;

create unique index if not exists rooms_active_name_key_unique
    on public.rooms (name_key)
    where archived_at is null and deleted_at is null;

create index if not exists rooms_public_directory_updated_idx
    on public.rooms (updated_at desc, id)
    where access_mode = 'public'
      and archived_at is null
      and deleted_at is null;

create index if not exists rooms_deleted_by_idx
    on public.rooms (deleted_by)
    where deleted_by is not null;

-- Preserve legacy link-only rooms as hidden data rather than accidentally
-- making them public. A v2 owner can later choose public or private and set a
-- password; creation of new unlisted rooms is removed from the v2 API/UI.
update public.rooms
set private_pending_password = true
where access_mode = 'unlisted';

-- Keep old values only long enough for a no-downtime client/API transition.
-- New writes use just public or private; the v2 API maps legacy values safely.
alter table public.rooms
    drop constraint if exists rooms_access_mode_allowed;

alter table public.rooms
    add constraint rooms_access_mode_allowed
    check (access_mode in ('public', 'private', 'unlisted', 'password', 'invite_only'));

create or replace function private.prepare_room_v2_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    new.name := btrim(regexp_replace(new.name, '\s+', ' ', 'g'));
    new.name_key := lower(new.name);
    if tg_op = 'UPDATE' then
        new.settings_revision := coalesce(old.settings_revision, 0) + 1;
    else
        new.settings_revision := coalesce(new.settings_revision, 1);
    end if;
    return new;
end;
$$;

drop trigger if exists rooms_prepare_v2_fields on public.rooms;
create trigger rooms_prepare_v2_fields
before insert or update
on public.rooms
for each row execute function private.prepare_room_v2_fields();

-- ---------------------------------------------------------------------------
-- Membership, moderation, audit, friends, and future AI identities.
-- ---------------------------------------------------------------------------

alter table public.room_members
    add column if not exists left_reason text,
    add column if not exists left_by uuid references public.profiles(user_id) on delete set null,
    add column if not exists legacy_guest_manager boolean not null default false;

update public.room_members as membership
set legacy_guest_manager = true
from auth.users as auth_user
where membership.user_id = auth_user.id
  and membership.left_at is null
  and membership.role = 'owner'
  and auth_user.is_anonymous;

update public.room_members
set left_reason = 'left'
where left_at is not null
  and left_reason is null;

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'room_members_left_reason_check'
          and conrelid = 'public.room_members'::regclass
    ) then
        alter table public.room_members
            add constraint room_members_left_reason_check
            check (
                (left_reason is null and left_at is null)
                or
                (left_reason in ('left', 'removed', 'banned', 'guest_expired', 'room_deleted') and left_at is not null)
            );
    end if;
end;
$$;

create unique index if not exists room_members_one_active_owner
    on public.room_members (room_id)
    where role = 'owner' and left_at is null;

create index if not exists room_members_active_room_idx
    on public.room_members (room_id, role, joined_at desc)
    where left_at is null;

create index if not exists room_members_left_by_idx
    on public.room_members (left_by)
    where left_by is not null;

create or replace function private.normalize_room_member_departure()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.left_at is null then
        new.left_reason := null;
        new.left_by := null;
    end if;
    return new;
end;
$$;

drop trigger if exists room_members_normalize_departure on public.room_members;
create trigger room_members_normalize_departure
before update of left_at, left_reason, left_by on public.room_members
for each row execute function private.normalize_room_member_departure();

create table if not exists public.room_bans (
    id uuid primary key default gen_random_uuid(),
    room_id uuid not null references public.rooms(id) on delete cascade,
    user_id uuid not null references public.profiles(user_id) on delete cascade,
    banned_by uuid references public.profiles(user_id) on delete set null,
    reason text,
    created_at timestamptz not null default now(),
    expires_at timestamptz,
    revoked_at timestamptz,
    unique (room_id, user_id),
    check (expires_at is null or expires_at > created_at)
);

create index if not exists room_bans_active_room_user_idx
    on public.room_bans (room_id, user_id)
    where revoked_at is null;

create table if not exists public.room_moderation_events (
    id uuid primary key default gen_random_uuid(),
    room_id uuid not null references public.rooms(id) on delete cascade,
    actor_id uuid references public.profiles(user_id) on delete set null,
    subject_user_id uuid references public.profiles(user_id) on delete set null,
    action text not null,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

create index if not exists room_moderation_events_room_created_idx
    on public.room_moderation_events (room_id, created_at desc);

create index if not exists room_moderation_events_actor_idx
    on public.room_moderation_events (actor_id)
    where actor_id is not null;

create index if not exists room_moderation_events_subject_idx
    on public.room_moderation_events (subject_user_id)
    where subject_user_id is not null;

create table if not exists public.friendships (
    user_low uuid not null references public.profiles(user_id) on delete cascade,
    user_high uuid not null references public.profiles(user_id) on delete cascade,
    requested_by uuid not null references public.profiles(user_id) on delete cascade,
    status text not null default 'pending',
    created_at timestamptz not null default now(),
    responded_at timestamptz,
    primary key (user_low, user_high),
    check (user_low < user_high),
    check (requested_by = user_low or requested_by = user_high),
    check (status in ('pending', 'accepted'))
);

create index if not exists friendships_user_low_status_idx
    on public.friendships (user_low, status, created_at desc);

create index if not exists friendships_user_high_status_idx
    on public.friendships (user_high, status, created_at desc);

create index if not exists friendships_requested_by_idx
    on public.friendships (requested_by);

create table if not exists public.room_ai_users (
    id uuid primary key default gen_random_uuid(),
    room_id uuid not null references public.rooms(id) on delete cascade,
    display_name text not null,
    enabled boolean not null default true,
    provider text,
    model text,
    created_by uuid references public.profiles(user_id) on delete set null,
    created_at timestamptz not null default now(),
    disabled_at timestamptz
);

create index if not exists room_ai_users_room_enabled_idx
    on public.room_ai_users (room_id, enabled);

create index if not exists room_ai_users_created_by_idx
    on public.room_ai_users (created_by)
    where created_by is not null;

create table if not exists public.presence_heartbeats (
    user_id uuid not null references public.profiles(user_id) on delete cascade,
    client_session_id uuid not null,
    last_seen_at timestamptz not null default now(),
    primary key (user_id, client_session_id)
);

create index if not exists presence_heartbeats_last_seen_idx
    on public.presence_heartbeats (last_seen_at desc);

create table if not exists public.site_admins (
    user_id uuid primary key references public.profiles(user_id) on delete cascade,
    granted_at timestamptz not null default now()
);

create table if not exists public.daily_user_activity (
    user_id uuid not null references public.profiles(user_id) on delete cascade,
    active_on date not null,
    account_kind text not null,
    primary key (user_id, active_on),
    check (account_kind in ('guest', 'registered'))
);

create index if not exists daily_user_activity_active_on_kind_idx
    on public.daily_user_activity (active_on, account_kind);

-- This routine is service-role-only. It makes host transfer atomic without
-- exposing a moment with two hosts or no host to another transaction.
create or replace function public.transfer_room_owner(
    p_room_id uuid,
    p_current_owner uuid,
    p_new_owner uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if p_current_owner = p_new_owner then
        raise exception 'Choose a different active member to receive host.';
    end if;

    perform 1
    from public.room_members
    where room_id = p_room_id
      and user_id = p_current_owner
      and role = 'owner'
      and left_at is null
    for update;

    if not found then
        raise exception 'The current host is no longer active.';
    end if;

    perform 1
    from public.room_members
    where room_id = p_room_id
      and user_id = p_new_owner
      and left_at is null
    for update;

    if not found then
        raise exception 'The new host must be an active room member.';
    end if;

    -- Demote first inside this transaction so the partial unique index is
    -- always satisfied. Other transactions observe only the final commit.
    update public.room_members
    set role = 'moderator'
    where room_id = p_room_id
      and user_id = p_current_owner
      and left_at is null;

    update public.room_members
    set role = 'owner'
    where room_id = p_room_id
      and user_id = p_new_owner
      and left_at is null;
end;
$$;

revoke all on function public.transfer_room_owner(uuid, uuid, uuid)
    from public, anon, authenticated;
grant execute on function public.transfer_room_owner(uuid, uuid, uuid)
    to service_role;

-- Membership transitions lock the room row, so a final leave cannot archive a
-- room while another join is being committed. Access/password/ban checks stay
-- in the Edge Function; these routines only perform the atomic state change.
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

create or replace function public.leave_room_member(
    p_room_id uuid,
    p_user_id uuid,
    p_left_reason text,
    p_left_by uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
    if p_left_reason not in ('left', 'removed', 'banned', 'guest_expired', 'room_deleted') then
        raise exception 'Unsupported room departure reason.';
    end if;

    perform 1
    from public.rooms
    where id = p_room_id
    for update;

    if not found then
        raise exception 'That room does not exist.';
    end if;

    update public.room_members
    set
        left_at = now(),
        left_reason = p_left_reason,
        left_by = p_left_by
    where room_id = p_room_id
      and user_id = p_user_id
      and left_at is null;

    if not found then
        return false;
    end if;

    if p_left_reason <> 'room_deleted'
       and not exists (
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

revoke all on function public.join_room_member(uuid, uuid)
    from public, anon, authenticated;
revoke all on function public.leave_room_member(uuid, uuid, text, uuid)
    from public, anon, authenticated;
grant execute on function public.join_room_member(uuid, uuid)
    to service_role;
grant execute on function public.leave_room_member(uuid, uuid, text, uuid)
    to service_role;

-- Aggregate metrics are intentionally available only through the Edge API
-- after a site-admin check. Retention is registered-account D1/D7/D30 based
-- on a daily activity row, not a transient websocket connection.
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
        'online_total', (select count(*) from public.profiles where last_seen_at >= now() - interval '2 minutes'),
        'online_registered', (select count(*) from public.profiles where last_seen_at >= now() - interval '2 minutes' and account_kind = 'registered'),
        'online_guests', (select count(*) from public.profiles where last_seen_at >= now() - interval '2 minutes' and account_kind = 'guest'),
        'registered_accounts', (select count(*) from registered),
        'guest_accounts', (select count(*) from auth.users where is_anonymous and deleted_at is null),
        'active_rooms', (select count(*) from public.rooms where archived_at is null and deleted_at is null),
        'retention', (select value from retention)
    );
$$;

revoke all on function public.platform_metrics() from public, anon, authenticated;
grant execute on function public.platform_metrics() to service_role;

-- No provider key belongs in the database or browser. This table represents
-- only durable bot identities and their enable/disable history.
alter table public.messages
    add column if not exists author_color_key text not null default 'sky',
    add column if not exists message_kind text not null default 'user',
    add column if not exists ai_user_id uuid references public.room_ai_users(id) on delete set null;

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'messages_author_color_key_check'
          and conrelid = 'public.messages'::regclass
    ) then
        alter table public.messages
            add constraint messages_author_color_key_check
            check (author_color_key in ('sky', 'violet', 'rose', 'amber', 'mint', 'coral', 'slate', 'indigo'));
    end if;
    if not exists (
        select 1 from pg_constraint
        where conname = 'messages_message_kind_check'
          and conrelid = 'public.messages'::regclass
    ) then
        alter table public.messages
            add constraint messages_message_kind_check
            check (message_kind in ('user', 'assistant', 'ai_user', 'system'));
    end if;
end;
$$;

create index if not exists messages_ai_user_id_idx
    on public.messages (ai_user_id)
    where ai_user_id is not null;

alter table public.message_events
    add column if not exists sender_unique_id text,
    add column if not exists author_color_key text not null default 'sky',
    add column if not exists message_kind text not null default 'user',
    add column if not exists ai_user_id uuid references public.room_ai_users(id) on delete set null;

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'message_events_author_color_key_check'
          and conrelid = 'public.message_events'::regclass
    ) then
        alter table public.message_events
            add constraint message_events_author_color_key_check
            check (author_color_key in ('sky', 'violet', 'rose', 'amber', 'mint', 'coral', 'slate', 'indigo'));
    end if;
    if not exists (
        select 1 from pg_constraint
        where conname = 'message_events_message_kind_check'
          and conrelid = 'public.message_events'::regclass
    ) then
        alter table public.message_events
            add constraint message_events_message_kind_check
            check (message_kind in ('user', 'assistant', 'ai_user', 'system'));
    end if;
end;
$$;

update public.message_events as event
set sender_unique_id = profile.unique_id
from public.messages as message
join public.profiles as profile on profile.user_id = message.sender_id
where event.id = message.id
  and event.sender_unique_id is null;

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
        sender_public_id,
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
        profile.public_id,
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

-- An empty room is removed from the product immediately, but retained as an
-- archive record for a later purge policy. Presence never participates here.
create or replace function private.archive_empty_room()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    affected_room_id uuid;
begin
    if tg_op = 'DELETE' then
        affected_room_id := old.room_id;
    else
        affected_room_id := new.room_id;
    end if;

    perform 1
    from public.rooms
    where id = affected_room_id
    for update;

    if not exists (
        select 1
        from public.room_members as membership
        where membership.room_id = affected_room_id
          and membership.left_at is null
    ) then
        update public.rooms
        set archived_at = coalesce(archived_at, now())
        where id = affected_room_id
          and archived_at is null
          and deleted_at is null;
    end if;

    if tg_op = 'DELETE' then
        return old;
    end if;
    return new;
end;
$$;

drop trigger if exists room_members_archive_empty_room_after_update on public.room_members;
create trigger room_members_archive_empty_room_after_update
after update of left_at on public.room_members
for each row execute function private.archive_empty_room();

drop trigger if exists room_members_archive_empty_room_after_delete on public.room_members;
create trigger room_members_archive_empty_room_after_delete
after delete on public.room_members
for each row execute function private.archive_empty_room();

-- New v2 tables are private behind the Edge Function. `service_role` bypasses
-- RLS; browser clients receive no grants and no policies on these tables.
alter table public.room_bans enable row level security;
alter table public.room_moderation_events enable row level security;
alter table public.friendships enable row level security;
alter table public.room_ai_users enable row level security;
alter table public.presence_heartbeats enable row level security;
alter table public.site_admins enable row level security;
alter table public.daily_user_activity enable row level security;

revoke all on table
    public.room_bans,
    public.room_moderation_events,
    public.friendships,
    public.room_ai_users,
    public.presence_heartbeats,
    public.site_admins,
    public.daily_user_activity
from anon, authenticated;

revoke all on function
    private.prepare_profile_v2_fields(),
    private.record_display_name_history(),
    private.on_auth_user_created(),
    private.sync_profile_account_kind(),
    private.prepare_room_v2_fields(),
    private.normalize_room_member_departure(),
    private.capture_message_event(),
    private.archive_empty_room()
from public, anon, authenticated;
