import { createClient, type User } from 'npm:@supabase/supabase-js@2.95.0';
import bcrypt from 'npm:bcryptjs@2.4.3';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const PROFILE_FIELDS = [
  'user_id',
  'unique_id',
  'display_name',
  'profile_visibility',
  'show_created_at',
  'show_aliases',
  'message_color_key',
  'account_kind',
  'created_at',
  'registered_at',
  'last_seen_at',
  'deletion_requested_at',
  'non_google_login_archived_at',
  'non_google_login_purge_started_at',
  'allow_nonfriend_dms',
  'profile_description',
  'social_links',
  'show_linked_accounts',
].join(', ');

const ROOM_FIELDS = [
  'id',
  'name',
  'access_mode',
  'assistant_enabled',
  'ai_user_enabled',
  'allow_author_colors',
  'typing_preview_enabled',
  'settings_revision',
  'created_at',
  'updated_at',
  'archived_at',
  'deleted_at',
  'private_pending_password',
  'room_kind',
].join(', ');

const MESSAGE_FIELDS = [
  'id',
  'room_id',
  'channel_id',
  'sender_id',
  'client_message_id',
  'body',
  'author_display_name',
  'author_color_key',
  'message_kind',
  'ai_user_id',
  'reply_to_message_id',
  'ai_provider',
  'ai_model',
  'created_at',
  'edited_at',
  'deleted_at',
].join(', ');

// Channels are deliberately fetched only through this service-role API. The
// browser never receives a raw room_channels row (or its creator identity).
const CHANNEL_FIELDS = [
  'id',
  'room_id',
  'name',
  'channel_type',
  'position',
  'is_default',
  'is_hidden',
  'created_at',
  'updated_at',
  'archived_at',
].join(', ');

const AI_USER_FIELDS = [
  'id',
  'provider',
  'model',
  'display_name',
  'handle',
  'response_mode',
  'enabled',
  'created_at',
  'disabled_at',
].join(', ');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TIMESTAMPTZ_CURSOR_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const UNIQUE_ID_PATTERN = /^U-[0-9A-F]{12}$/;
const COLOR_KEYS = new Set(['sky', 'violet', 'rose', 'amber', 'mint', 'coral', 'slate', 'indigo']);
const REACTION_EMOJIS = new Set(['👍', '❤️', '😂', '🎉', '👀']);
const AI_HANDLE_PATTERN = /^[a-z][a-z0-9_]{2,23}$/;
const AI_RESPONSE_MODES = new Set(['mention_only', 'questions_and_mentions', 'every_human_message']);
const BAN_DURATIONS: Record<string, number | null> = {
  permanent: null,
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
};
const ROOM_ADJECTIVES = ['amber', 'bright', 'calm', 'golden', 'quiet', 'rapid', 'silver', 'solar'];
const ROOM_NOUNS = ['comet', 'ember', 'fern', 'harbor', 'meadow', 'orbit', 'river', 'willow'];

type Payload = Record<string, unknown>;
type Row = Record<string, any>;

if (!SUPABASE_URL || !SERVICE_KEY) {
  throw new Error('Missing Supabase Edge Function environment configuration.');
}

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

class RequestError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

async function maintenanceStatus(userId: string | null = null) {
  const { data, error } = await admin.rpc('relay_maintenance_control', { p_actor: userId });
  if (error || !data) throw new RequestError(503, 'Relay access checks are temporarily unavailable.');
  return data as Row;
}

async function manageMaintenance(user: User, payload: Payload) {
  await requirePlatformAdmin(user);
  const operation = typeof payload.operation === 'string' ? payload.operation : 'inspect';
  if (!['inspect', 'configure', 'qa_add', 'qa_remove'].includes(operation)) throw new RequestError(400, 'Unknown maintenance operation.');
  const { data, error } = await admin.rpc('relay_maintenance_control', {
    p_actor: user.id, p_operation: operation,
    p_options: { enabled: payload.enabled, starts_at: payload.starts_at, minutes: payload.minutes, notice: payload.notice, unique_id: payload.unique_id },
  });
  if (error) throw new RequestError(400, 'Could not update maintenance. Check the Unique ID, notice (500 characters maximum), and duration (1–43200 minutes).');
  return data;
}

function legacyPurgeSummaryData(value: unknown) {
  const summary = value && typeof value === 'object' ? value as Row : {};
  const count = (key: string) => {
    const number = Number(summary[key]);
    return Number.isSafeInteger(number) && number >= 0 ? number : 0;
  };
  return {
    eligibleAccounts: count('eligible_accounts'),
    authoredMessages: count('authored_messages'),
    roomsToClose: count('rooms_to_close'),
    activeMembersInRoomsToClose: count('active_members_in_rooms_to_close'),
  };
}

function hasGoogleIdentity(user: User | null | undefined) {
  return Array.isArray(user?.identities) && user.identities.some((identity) => identity?.provider === 'google');
}

async function legacyNonGooglePurgeStatus(user: User) {
  await requirePlatformOwner(user);
  const { data, error } = await admin.rpc('legacy_non_google_purge_summary');
  if (error || !data) throw new RequestError(503, 'Legacy-account purge status is temporarily unavailable.');
  return legacyPurgeSummaryData(data);
}

async function releaseLegacyNonGooglePurge(userId: string, reason: string) {
  const { error } = await admin.rpc('release_legacy_non_google_account_purge', {
    p_user_id: userId,
    p_error: reason,
  });
  if (error) console.error('Could not release a legacy-account purge claim.');
}

async function retryLegacyNonGooglePurge(userId: string, reason: string) {
  const { error } = await admin.rpc('retry_legacy_non_google_account_purge', {
    p_user_id: userId,
    p_error: reason,
  });
  if (error) console.error('Could not retain a legacy-account purge claim for retry.');
}

async function removeLegacyPurgeStorage(userId: string) {
  const pathsByBucket = new Map<string, Set<string>>();
  const add = (bucket: string, path: string) => {
    if (!bucket || !path) return;
    const paths = pathsByBucket.get(bucket) ?? new Set<string>();
    paths.add(path);
    pathsByBucket.set(bucket, paths);
  };

  // Remove deterministic Relay images even when old Storage rows have no owner
  // value. The purge preflight confirms there are no other candidate-owned
  // objects; this keeps the account-deletion path scoped to Relay assets.
  add('relay-images', 'profiles/' + userId + '/avatar.webp');
  const { data: ownedRooms, error: roomsError } = await admin
    .from('rooms')
    .select('id')
    .eq('created_by', userId);
  if (roomsError) return false;
  const roomIds = (ownedRooms ?? []).map((room: Row) => room.id).filter((id: unknown): id is string => typeof id === 'string' && UUID_PATTERN.test(id));
  for (const roomId of roomIds) add('relay-images', 'servers/' + roomId + '/icon.webp');
  for (const ids of Array.from({ length: Math.ceil(roomIds.length / 100) }, (_, index) => roomIds.slice(index * 100, index * 100 + 100))) {
    if (!ids.length) continue;
    const { data: channels, error: channelsError } = await admin
      .from('room_channels')
      .select('room_id,id')
      .in('room_id', ids);
    if (channelsError) return false;
    for (const channel of channels ?? []) {
      if (typeof channel?.room_id === 'string' && UUID_PATTERN.test(channel.room_id)
        && typeof channel?.id === 'string' && UUID_PATTERN.test(channel.id)) {
        add('relay-images', 'channels/' + channel.room_id + '/' + channel.id + '.webp');
      }
    }
  }

  for (const [bucket, paths] of pathsByBucket) {
    const values = Array.from(paths);
    for (let index = 0; index < values.length; index += 1000) {
      const { error } = await admin.storage.from(bucket).remove(values.slice(index, index + 1000));
      if (error) return false;
    }
  }
  return true;
}

async function purgeLegacyNonGoogleCandidate(userId: string) {
  const outcome = { purged: 0, skipped: 0, failed: 0, messagesRemoved: 0, roomsClosed: 0 };
  const current = await admin.auth.admin.getUserById(userId);
  if (current.error || !current.data.user) {
    await retryLegacyNonGooglePurge(userId, 'Identity check needs a retry.');
    outcome.failed = 1;
    return outcome;
  }
  if (hasGoogleIdentity(current.data.user)) {
    await releaseLegacyNonGooglePurge(userId, 'Google identity detected before purge.');
    outcome.skipped = 1;
    return outcome;
  }
  if (!await removeLegacyPurgeStorage(userId)) {
    await retryLegacyNonGooglePurge(userId, 'Storage cleanup needs a retry.');
    outcome.failed = 1;
    return outcome;
  }

  const { data: prepared, error: prepareError } = await admin.rpc('prepare_legacy_non_google_account_purge', {
    p_user_id: userId,
  });
  if (prepareError) {
    await retryLegacyNonGooglePurge(userId, 'Database preparation needs a retry.');
    outcome.failed = 1;
    return outcome;
  }
  if (!prepared?.ready) {
    outcome.skipped = 1;
    return outcome;
  }

  // The database phase locks the Auth row while it runs. Check once more at
  // the last possible point so an identity that became Google-capable is never
  // hard-deleted by this legacy-only action.
  const finalCheck = await admin.auth.admin.getUserById(userId);
  if (finalCheck.error || !finalCheck.data.user) {
    await retryLegacyNonGooglePurge(userId, 'Final identity check needs a retry.');
    outcome.failed = 1;
    return outcome;
  }
  if (hasGoogleIdentity(finalCheck.data.user)) {
    await releaseLegacyNonGooglePurge(userId, 'Google identity detected before final deletion.');
    outcome.skipped = 1;
    return outcome;
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
  if (deleteError) {
    await retryLegacyNonGooglePurge(userId, 'Authentication deletion needs a retry.');
    outcome.failed = 1;
    return outcome;
  }
  outcome.purged = 1;
  outcome.messagesRemoved = Math.max(0, Number(prepared.messages_removed) || 0);
  outcome.roomsClosed = Math.max(0, Number(prepared.rooms_closed) || 0);
  return outcome;
}

async function purgeLegacyNonGoogleAccounts(user: User, payload: Payload) {
  await requirePlatformOwner(user);
  const before = await legacyNonGooglePurgeStatus(user);
  if (before.eligibleAccounts === 0) {
    return { ...before, purgedAccounts: 0, skippedAccounts: 0, failedAccounts: 0, messagesRemoved: 0, roomsClosed: 0, remainingAccounts: 0 };
  }
  if (!Number.isSafeInteger(payload.expectedCount) || payload.expectedCount !== before.eligibleAccounts) {
    throw new RequestError(409, 'The legacy account count changed. Review the current total before trying again.');
  }
  if (payload.confirmed !== true || payload.confirmation !== 'PURGE ' + before.eligibleAccounts + ' LEGACY ACCOUNTS') {
    throw new RequestError(400, 'Type the requested confirmation and acknowledge permanent deletion.');
  }

  const { data: claimed, error: claimError } = await admin.rpc('claim_legacy_non_google_account_purges', { p_limit: 100 });
  if (claimError) throw new RequestError(503, 'Legacy-account purge preparation is temporarily unavailable.');
  const result = { purgedAccounts: 0, skippedAccounts: 0, failedAccounts: 0, messagesRemoved: 0, roomsClosed: 0 };
  for (const row of Array.isArray(claimed) ? claimed : []) {
    const userId = typeof row?.account_id === 'string' && UUID_PATTERN.test(row.account_id) ? row.account_id : null;
    if (!userId) continue;
    const outcome = await purgeLegacyNonGoogleCandidate(userId);
    result.purgedAccounts += outcome.purged;
    result.skippedAccounts += outcome.skipped;
    result.failedAccounts += outcome.failed;
    result.messagesRemoved += outcome.messagesRemoved;
    result.roomsClosed += outcome.roomsClosed;
  }
  const after = await legacyNonGooglePurgeStatus(user);
  return { ...result, remainingAccounts: after.eligibleAccounts };
}

function allowedOrigin(origin: string | null) {
  if (!origin) return null;
  if (
    origin === 'http://127.0.0.1:8000'
    || origin === 'http://localhost:8000'
    || origin === 'http://127.0.0.1:4173'
    || origin === 'http://localhost:4173'
  ) return origin;
  if (
    origin === 'https://online-chat.vercel.app'
    || origin === 'https://online-chat-green.vercel.app'
    || origin === 'https://online-chat-chang4ohs-projects.vercel.app'
    || origin === 'https://autonomycodelabs.com'
    || origin === 'https://www.autonomycodelabs.com'
  ) {
    return origin;
  }

  if (/^https:\/\/online-chat-[a-z0-9-]+\.vercel\.app$/i.test(origin)) return origin;
  if (/^https:\/\/online-chat-[a-z0-9-]+-chang4ohs-projects\.vercel\.app$/i.test(origin)) return origin;
  return null;
}

function responseHeaders(request: Request, extra: HeadersInit = {}) {
  const headers = new Headers(extra);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Vary', 'Origin');

  const origin = allowedOrigin(request.headers.get('origin'));
  if (origin) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Headers', 'authorization, apikey, content-type, x-client-info');
    headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  }

  return headers;
}

function json(request: Request, payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: responseHeaders(request) });
}

function normalizedText(value: unknown, field: string, maxLength: number) {
  if (typeof value !== 'string') throw new RequestError(400, field + ' must be text.');
  const cleaned = value.trim().replace(/\s+/g, ' ');
  if (!cleaned || cleaned.length > maxLength) {
    throw new RequestError(400, field + ' must be between 1 and ' + maxLength + ' characters.');
  }
  return cleaned;
}

function optionalText(value: unknown, maxLength: number) {
  if (value === undefined || value === null || value === '') return null;
  return normalizedText(value, 'Value', maxLength);
}

function optionalChannelPosition(value: unknown) {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 10000) {
    throw new RequestError(400, 'Channel position is invalid.');
  }
  return value;
}

function requiredUuid(value: unknown, field: string) {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw new RequestError(400, field + ' is invalid.');
  }
  return value;
}

function requiredUniqueId(value: unknown) {
  if (typeof value !== 'string' || !UNIQUE_ID_PATTERN.test(value.trim().toUpperCase())) {
    throw new RequestError(400, 'Unique ID is invalid.');
  }
  return value.trim().toUpperCase();
}

function optionalRoomPassword(value: unknown) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string') throw new RequestError(400, 'Room password must be text.');

  const byteLength = new TextEncoder().encode(value).length;
  if (value.length < 8 || value.length > 128 || byteLength > 72) {
    throw new RequestError(400, 'Room passwords need 8 to 128 characters and may not exceed 72 UTF-8 bytes.');
  }
  return value;
}

function optionalBoolean(value: unknown, field: string) {
  if (value === undefined) return undefined;
  if (typeof value !== 'boolean') throw new RequestError(400, field + ' must be true or false.');
  return value;
}

// Platform directory requests are intentionally bounded. This endpoint is
// privileged, but an owner/admin browsing a large Relay should still never
// trigger an unbounded service-role query.
function platformDirectoryPage(payload: Payload) {
  const page = payload.page === undefined ? 0 : Number(payload.page);
  const limit = payload.limit === undefined ? 25 : Number(payload.limit);
  if (!Number.isSafeInteger(page) || page < 0 || page > 1000) {
    throw new RequestError(400, 'Page is invalid.');
  }
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
    throw new RequestError(400, 'Page size must be between 1 and 50.');
  }
  return { page, limit, from: page * limit, to: page * limit + limit - 1 };
}

function platformDirectorySearch(value: unknown) {
  const query = optionalText(value, 80);
  // Avoid treating a search term as a wildcard pattern. The filtered field is
  // fixed below; this simply keeps literal search behaviour predictable.
  return query ? query.replace(/[%_]/g, '') : '';
}

function requiredBoolean(value: unknown, field: string) {
  if (typeof value !== 'boolean') throw new RequestError(400, field + ' must be true or false.');
  return value;
}

function opaqueSecret(prefix: string, byteLength: number) {
  const values = new Uint8Array(byteLength);
  crypto.getRandomValues(values);
  let binary = '';
  for (const value of values) binary += String.fromCharCode(value);
  return prefix + btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function requiredReactionEmoji(value: unknown) {
  if (typeof value !== 'string' || !REACTION_EMOJIS.has(value)) {
    throw new RequestError(400, 'Choose one of Relay’s supported reactions.');
  }
  return value;
}

function optionalAiHandle(value: unknown) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw new RequestError(400, 'AI handle must be text.');
  const handle = value.trim().toLowerCase();
  if (!AI_HANDLE_PATTERN.test(handle)) {
    throw new RequestError(400, 'AI handles use 3 to 24 lowercase letters, numbers, or underscores and must start with a letter.');
  }
  return handle;
}

function optionalAiResponseMode(value: unknown) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !AI_RESPONSE_MODES.has(value)) {
    throw new RequestError(400, 'Choose mention-only, questions and mentions, or every human message for the AI user.');
  }
  return value;
}

function generatedAiHandle(displayName: string) {
  let base = displayName.toLowerCase().replace(/[^a-z0-9_]+/g, '');
  if (!/^[a-z]/.test(base)) base = 'helper';
  base = base.slice(0, 17);
  const suffix = crypto.randomUUID().replace(/-/g, '').slice(0, 6);
  return base + '_' + suffix;
}

function banExpiryFor(payload: Payload) {
  const duration = payload.duration ?? 'permanent';
  if (typeof duration !== 'string' || !(duration in BAN_DURATIONS)) {
    throw new RequestError(400, 'Choose a supported ban duration.');
  }
  const durationMs = BAN_DURATIONS[duration];
  return durationMs === null ? null : new Date(Date.now() + durationMs).toISOString();
}

function roomNameKey(name: string) {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function generatedRoomName() {
  const values = crypto.getRandomValues(new Uint32Array(3));
  return ROOM_ADJECTIVES[values[0] % ROOM_ADJECTIVES.length]
    + '-'
    + ROOM_NOUNS[values[1] % ROOM_NOUNS.length]
    + '-'
    + String(100 + (values[2] % 900));
}

function requestedCreateRoomName(value: unknown) {
  if (value === undefined || value === null || value === '') return null;
  return normalizedText(value, 'Room name', 80);
}

function requestedUpdateRoomName(value: unknown) {
  return normalizedText(value, 'Room name', 80);
}

function requestedAccessMode(value: unknown) {
  if (value === 'public') return 'public';
  if (value === 'private' || value === 'password') return 'private';
  throw new RequestError(400, 'Choose public or private access.');
}

function externalAccessMode(value: string) {
  if (value === 'password') return 'private';
  if (value === 'public' || value === 'private') return value;
  return 'private';
}

function databaseRoleToPublic(role: string) {
  return role === 'owner' ? 'host' : role;
}

function isRegisteredUser(user: User) {
  // This is a fresh Auth user returned by requireUser()/getUserById(). Do not
  // infer privileges from a profile field, JWT metadata, or a missing flag.
  // An unknown or malformed Auth response is deliberately treated as unregistered.
  return (user as User & { is_anonymous?: unknown }).is_anonymous === false;
}

function accountCapabilities(user: User, isSiteAdmin = false) {
  const registered = isRegisteredUser(user);
  return {
    can_create_room: registered,
    can_use_friends: registered,
    can_hold_room_management_role: registered,
    can_view_platform_metrics: isSiteAdmin,
  };
}

function publicProfile(profile: Row, includePrivateOptions = false) {
  // During the private retention hold, an account is no longer a public Relay
  // identity. The raw profile is retained only for the scheduled purge and is
  // never exposed through a roster, lookup, friend, or direct-message view.
  if (profile.deletion_requested_at || profile.non_google_login_archived_at || profile.non_google_login_purge_started_at) {
    return {
      unique_id: null,
      display_name: 'Deleted account',
      account_kind: 'archived',
      created_at: null,
    };
  }
  const result: Row = {
    unique_id: profile.unique_id,
    display_name: profile.display_name,
    account_kind: profile.account_kind === 'registered' ? 'registered' : 'archived',
    created_at: profile.created_at,
  };

  if (includePrivateOptions) {
    result.profile_visibility = profile.profile_visibility;
    result.show_created_at = profile.show_created_at;
    result.show_aliases = profile.show_aliases;
    result.message_color_key = profile.message_color_key;
    result.registered_at = profile.registered_at;
    result.allow_nonfriend_dms = profile.allow_nonfriend_dms === true;
    result.profile_description = profile.profile_description ?? '';
    result.social_links = profile.social_links ?? [];
    result.show_linked_accounts = profile.show_linked_accounts === true;
  }

  return result;
}

function roomCapabilities(member: Row, _user: User) {
  const isHost = member.role === 'owner';
  const isModerator = member.role === 'moderator';
  const manager = isHost || isModerator;

  return {
    can_edit_room: manager,
    can_manage_ai: manager,
    can_manage_channels: manager,
    can_moderate: manager,
    can_manage_roles: isHost,
    can_transfer_host: isHost,
    can_delete_room: isHost,
    can_change_message_color: true,
    management_requires_account: false,
  };
}

// Keep direct-message plumbing opaque. The browser needs the channel ID to
// load its one timeline, but a direct conversation never exposes a channel
// name or a community-style channel list.
function publicChannel(channel: Row, room: Row) {
  const result: Row = {
    id: channel.id,
    is_default: Boolean(channel.is_default),
  };
  if (room.room_kind !== 'direct') {
    result.name = channel.name;
    result.channel_type = 'text';
    result.position = Math.max(0, Number(channel.position) || 0);
    result.archived = Boolean(channel.archived_at);
    result.created_at = channel.created_at;
    result.updated_at = channel.updated_at;
  }
  return result;
}

function publicRoom(
  room: Row,
  member?: Row,
  user?: User,
  directPeer?: Row | null,
  channels: Row[] = [],
) {
  const result: Row = {
    id: room.id,
    name: room.name,
    room_kind: room.room_kind === 'direct' ? 'direct' : 'community',
    access_mode: externalAccessMode(room.access_mode),
    assistant_enabled: Boolean(room.assistant_enabled),
    ai_user_enabled: Boolean(room.ai_user_enabled),
    allow_author_colors: Boolean(room.allow_author_colors),
    typing_preview_enabled: Boolean(room.typing_preview_enabled),
    settings_revision: room.settings_revision,
    created_at: room.created_at,
    updated_at: room.updated_at,
    channels: channels.map((channel) => publicChannel(channel, room)),
  };

  if (member && user) {
    result.member_role = databaseRoleToPublic(member.role);
    result.capabilities = roomCapabilities(member, user);
  }
  if (room.room_kind === 'direct') {
    result.direct_peer = directPeer ? publicProfile(directPeer) : null;
  }
  return result;
}

function publicMessage(message: Row, senderProfile: Row | null, reactionSummary: Row[] = []) {
  return {
    id: message.id,
    room_id: message.room_id,
    channel_id: message.channel_id,
    client_message_id: message.client_message_id,
    sender_unique_id: senderProfile?.unique_id ?? null,
    body: message.body,
    author_display_name: message.author_display_name,
    author_account_kind: message.message_kind === 'user'
      ? (senderProfile?.account_kind === 'registered' ? 'registered' : 'archived')
      : null,
    author_color_key: message.author_color_key,
    message_kind: message.message_kind,
    ai_user_id: message.ai_user_id,
    reply_to_message_id: message.reply_to_message_id ?? null,
    ai_provenance: message.message_kind === 'ai_user' && message.ai_provider && message.ai_model
      ? { provider: message.ai_provider, model: message.ai_model }
      : null,
    created_at: message.created_at,
    edited_at: message.edited_at,
    reaction_summary: reactionSummary.map((reaction) => ({
      emoji: reaction.emoji,
      count: Math.max(0, Number(reaction.count) || 0),
      reacted_by_me: Boolean(reaction.reacted_by_me),
      updated_at: reaction.updated_at ?? null,
    })),
  };
}

async function requireUser(request: Request): Promise<User> {
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) throw new RequestError(401, 'Sign in is required.');

  const token = authorization.slice('Bearer '.length);
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) throw new RequestError(401, 'Your sign-in session is no longer valid.');
  return data.user;
}

async function siteAdminRoleFor(user: User): Promise<'owner' | 'admin' | null> {
  if (!isRegisteredUser(user)) return null;
  const { data, error } = await admin
    .from('site_admins')
    .select('role')
    .eq('user_id', user.id)
    .maybeSingle();
  if (error || !data) return null;
  return data.role === 'owner' || data.role === 'admin' ? data.role : null;
}

async function requirePlatformAdmin(user: User): Promise<'owner' | 'admin'> {
  const role = await siteAdminRoleFor(user);
  if (!role) throw new RequestError(403, 'Site administrator access is required.');
  return role;
}

async function requirePlatformOwner(user: User) {
  const role = await siteAdminRoleFor(user);
  if (role !== 'owner') throw new RequestError(403, 'Only the site owner can manage administrators.');
}

async function profileFor(userId: string) {
  const { data, error } = await admin
    .from('profiles')
    .select(PROFILE_FIELDS)
    .eq('user_id', userId)
    .single();

  if (error || !data) {
    throw new RequestError(409, 'Your account profile is still being prepared. Please try again.');
  }
  return data as Row;
}

async function profileForUniqueId(uniqueId: string) {
  const { data, error } = await admin
    .from('profiles')
    .select(PROFILE_FIELDS)
    .eq('unique_id', uniqueId)
    .is('deletion_requested_at', null)
    .is('non_google_login_archived_at', null)
    .is('non_google_login_purge_started_at', null)
    .maybeSingle();
  if (error) throw new RequestError(500, 'Could not load that profile.');
  return data as Row | null;
}

async function profileForFriendIdentifier(value: unknown) {
  const identifier = normalizedText(value, 'Display name or Unique ID', 40);
  if (UNIQUE_ID_PATTERN.test(identifier.toUpperCase())) {
    return profileForUniqueId(identifier.toUpperCase());
  }
  const { data, error } = await admin
    .from('profiles')
    .select(PROFILE_FIELDS)
    .eq('display_name_key', identifier.toLowerCase())
    .is('deletion_requested_at', null)
    .is('non_google_login_archived_at', null)
    .is('non_google_login_purge_started_at', null)
    .maybeSingle();
  if (error) throw new RequestError(500, 'Could not find that person.');
  return data as Row | null;
}

// The channel-safe aggregate projection is readable only by the service role
// here. Convert it to a compact message-local summary before it leaves this
// function; no reaction actor identifier is returned to the caller.
async function reactionSummaryForMessages(userId: string, messageIds: string[]) {
  const ids = Array.from(new Set(messageIds.filter((id) => UUID_PATTERN.test(id))));
  const summaries = new Map<string, Row[]>();
  if (!ids.length) return summaries;

  const [eventsResult, ownReactionsResult] = await Promise.all([
    admin
      .from('channel_message_reaction_events')
      .select('message_id, emoji, reaction_count, updated_at')
      .in('message_id', ids)
      .gt('reaction_count', 0),
    admin
      .from('message_reactions')
      .select('message_id, emoji')
      .eq('user_id', userId)
      .in('message_id', ids)
      .eq('active', true),
  ]);
  if (eventsResult.error || ownReactionsResult.error) {
    throw new RequestError(500, 'Could not load message reactions.');
  }

  const ownReactionKeys = new Set((ownReactionsResult.data ?? [])
    .filter((reaction) => REACTION_EMOJIS.has(reaction.emoji))
    .map((reaction) => reaction.message_id + ':' + reaction.emoji));
  const byMessage = new Map<string, Map<string, Row>>();
  for (const event of eventsResult.data ?? []) {
    if (!REACTION_EMOJIS.has(event.emoji)) continue;
    const perEmoji = byMessage.get(event.message_id) ?? new Map<string, Row>();
    perEmoji.set(event.emoji, {
      emoji: event.emoji,
      count: Math.max(0, Number(event.reaction_count) || 0),
      reacted_by_me: ownReactionKeys.has(event.message_id + ':' + event.emoji),
      updated_at: event.updated_at ?? null,
    });
    byMessage.set(event.message_id, perEmoji);
  }

  for (const [messageId, perEmoji] of byMessage) {
    summaries.set(messageId, Array.from(REACTION_EMOJIS)
      .map((emoji) => perEmoji.get(emoji))
      .filter((summary): summary is Row => Boolean(summary)));
  }
  return summaries;
}

async function activeMembership(roomId: string, userId: string) {
  const { data, error } = await admin
    .from('room_members')
    .select('room_id, user_id, role, joined_at, left_at')
    .eq('room_id', roomId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw new RequestError(500, 'Could not verify room access.');
  if (!data || data.left_at) {
    throw new RequestError(403, 'Join this room before viewing or sending messages.');
  }
  return data as Row;
}

async function availableRoomById(roomId: string) {
  const { data, error } = await admin
    .from('rooms')
    .select(ROOM_FIELDS)
    .eq('id', roomId)
    .is('archived_at', null)
    .is('deleted_at', null)
    .maybeSingle();

  if (error) throw new RequestError(500, 'Could not load the room.');
  if (!data) throw new RequestError(404, 'That room is no longer available.');
  return data as Row;
}

async function requireManager(roomId: string, user: User) {
  const membership = await activeMembership(roomId, user.id);
  if (!isRegisteredUser(user)) {
    throw new RequestError(403, 'Create an account to manage a room. Your current chat history will stay with this account.');
  }
  if (membership.role !== 'owner' && membership.role !== 'moderator') {
    throw new RequestError(403, 'Only the host or a moderator can change room settings.');
  }
  return membership;
}

async function requireHost(roomId: string, user: User) {
  const membership = await requireManager(roomId, user);
  if (membership.role !== 'owner') {
    throw new RequestError(403, 'Only the host can do that.');
  }
  return membership;
}

async function ensureNotBanned(roomId: string, userId: string, genericJoinFailure = false) {
  const { data, error } = await admin
    .from('room_bans')
    .select('expires_at')
    .eq('room_id', roomId)
    .eq('user_id', userId)
    .is('revoked_at', null)
    .maybeSingle();

  if (error) throw new RequestError(500, 'Could not check room access.');
  if (!data) return;
  if (!data.expires_at || new Date(data.expires_at).getTime() > Date.now()) {
    throw new RequestError(
      genericJoinFailure ? 404 : 403,
      genericJoinFailure
        ? 'We could not join that room with those details.'
        : 'You no longer have access to this room.',
    );
  }
}

async function touchActivity(user: User) {
  const timestamp = new Date().toISOString();
  const activeOn = timestamp.slice(0, 10);
  const profileActivity = admin
    .from('profiles')
    .update({ last_seen_at: timestamp, account_kind: 'registered' })
    .eq('user_id', user.id);
  const registrationStamp = admin
    .from('profiles')
    .update({ registered_at: timestamp })
    .eq('user_id', user.id)
    .is('registered_at', null);
  const dailyActivity = admin.from('daily_user_activity').upsert(
    { user_id: user.id, active_on: activeOn, account_kind: 'registered' },
    { onConflict: 'user_id,active_on', ignoreDuplicates: false },
  );
  const results = await Promise.all([
    profileActivity,
    registrationStamp,
    dailyActivity,
  ]);

  if (results.some((result) => result.error)) {
    console.error('chat-api activity update failed');
  }
}

async function recordModeration(
  roomId: string,
  actorId: string,
  subjectId: string | null,
  action: string,
  metadata: Row = {},
) {
  const { error } = await admin.from('room_moderation_events').insert({
    room_id: roomId,
    actor_id: actorId,
    subject_user_id: subjectId,
    action,
    metadata,
  });
  if (error) console.error('chat-api moderation audit failed');
}

async function directPeersForRooms(rooms: Row[], userId: string) {
  const directRoomIds = rooms
    .filter((room) => room.room_kind === 'direct')
    .map((room) => room.id);
  if (!directRoomIds.length) return new Map<string, Row>();

  const { data: conversations, error: conversationError } = await admin
    .from('direct_conversations')
    .select('room_id, user_low, user_high')
    .in('room_id', directRoomIds);
  if (conversationError) throw new RequestError(500, 'Could not load direct conversations.');

  const peerIdByRoom = new Map<string, string>();
  for (const conversation of conversations ?? []) {
    const peerId = conversation.user_low === userId ? conversation.user_high : conversation.user_low;
    peerIdByRoom.set(conversation.room_id, peerId);
  }
  const peerIds = Array.from(new Set(peerIdByRoom.values()));
  if (!peerIds.length) return new Map<string, Row>();

  const { data: peers, error: peerError } = await admin
    .from('profiles')
    .select(PROFILE_FIELDS)
    .in('user_id', peerIds);
  if (peerError) throw new RequestError(500, 'Could not load direct conversations.');
  const peerById = new Map((peers ?? []).map((peer: Row) => [peer.user_id, peer]));
  return new Map(Array.from(peerIdByRoom, ([roomId, peerId]) => [roomId, peerById.get(peerId) ?? {}]));
}

async function channelsForRooms(rooms: Row[], includeArchived = false) {
  const roomIds = rooms.map((room) => room.id).filter((id): id is string => typeof id === 'string');
  const channelsByRoom = new Map<string, Row[]>();
  if (!roomIds.length) return channelsByRoom;

  let query = admin
    .from('room_channels')
    .select(CHANNEL_FIELDS)
    .in('room_id', roomIds)
    .order('position', { ascending: true })
    .order('created_at', { ascending: true })
    .order('id', { ascending: true });
  if (!includeArchived) query = query.is('archived_at', null);
  const { data, error } = await query;
  if (error) throw new RequestError(500, 'Could not load room channels.');

  for (const channel of data ?? []) {
    const roomChannels = channelsByRoom.get(channel.room_id) ?? [];
    roomChannels.push(channel as Row);
    channelsByRoom.set(channel.room_id, roomChannels);
  }
  return channelsByRoom;
}

async function publicRoomWithChannels(
  room: Row,
  member?: Row,
  user?: User,
  directPeer?: Row | null,
) {
  const channelsByRoom = await channelsForRooms([room]);
  return publicRoom(room, member, user, directPeer, channelsByRoom.get(room.id) ?? []);
}

// A channel always belongs to the already-authorized room. The default
// fallback preserves old browser/API requests during the rollout, while an
// explicit channel is checked server-side instead of trusting the browser.
async function channelForRoom(room: Row, requestedChannelId: unknown, allowArchived = false) {
  const channelId = requestedChannelId === undefined || requestedChannelId === null || requestedChannelId === ''
    ? null
    : requiredUuid(requestedChannelId, 'Channel');
  let query = admin
    .from('room_channels')
    .select(CHANNEL_FIELDS)
    .eq('room_id', room.id);

  if (!allowArchived) query = query.is('archived_at', null);

  if (channelId) {
    query = query.eq('id', channelId);
  } else {
    query = query.eq('is_default', true);
  }
  if (room.room_kind === 'direct') {
    query = query.eq('is_default', true).eq('is_hidden', true);
  }

  const { data, error } = await query.maybeSingle();
  if (error) throw new RequestError(500, 'Could not load that channel.');
  if (!data) throw new RequestError(404, 'That channel is no longer available.');
  return data as Row;
}

function requireCommunityRoom(room: Row) {
  if (room.room_kind === 'direct') {
    throw new RequestError(400, 'Direct conversations do not use community channels.');
  }
}

async function listRooms(user: User) {
  const profile = await profileFor(user.id);
  const [membershipResult, adminResult] = await Promise.all([
    admin
      .from('room_members')
      .select('room_id, user_id, role, joined_at, left_at')
      .eq('user_id', user.id)
      .is('left_at', null),
    admin.from('site_admins').select('user_id, role').eq('user_id', user.id).maybeSingle(),
  ]);
  const { data: memberships, error: membershipError } = membershipResult;
  const siteRole = isRegisteredUser(user) && !adminResult.error
    && (adminResult.data?.role === 'owner' || adminResult.data?.role === 'admin')
    ? adminResult.data.role
    : null;
  const isSiteAdmin = Boolean(siteRole);
  const capabilities = accountCapabilities(user, isSiteAdmin);

  if (membershipError) throw new RequestError(500, 'Could not load your rooms.');
  const roomIds = (memberships ?? []).map((member: Row) => member.room_id);
  if (roomIds.length === 0) {
    return {
      profile: publicProfile(profile, true),
      account_capabilities: capabilities,
      site_admin: isSiteAdmin,
      site_role: siteRole,
      rooms: [],
    };
  }

  const { data: rooms, error: roomError } = await admin
    .from('rooms')
    .select(ROOM_FIELDS)
    .in('id', roomIds)
    .is('archived_at', null)
    .is('deleted_at', null)
    .order('updated_at', { ascending: false });

  if (roomError) throw new RequestError(500, 'Could not load your rooms.');
  const membershipByRoom = new Map((memberships ?? []).map((member: Row) => [member.room_id, member]));
  const visibleRooms = rooms ?? [];
  const [directPeerByRoom, channelsByRoom] = await Promise.all([
    directPeersForRooms(visibleRooms, user.id),
    channelsForRooms(visibleRooms),
  ]);

  return {
    profile: publicProfile(profile, true),
    account_capabilities: capabilities,
    site_admin: isSiteAdmin,
    site_role: siteRole,
    rooms: visibleRooms.map((room: Row) => publicRoom(
      room,
      membershipByRoom.get(room.id),
      user,
      directPeerByRoom.get(room.id),
      channelsByRoom.get(room.id) ?? [],
    )),
  };
}

async function listPublicRooms(_user: User, payload: Payload) {
  const query = typeof payload.query === 'string' ? payload.query.trim().replace(/\s+/g, ' ') : '';
  if (query.length > 80) throw new RequestError(400, 'Search is too long.');

  let roomQuery = admin
    .from('rooms')
    .select('id, name, assistant_enabled, ai_user_enabled, allow_author_colors, updated_at')
    .eq('room_kind', 'community')
    .eq('access_mode', 'public')
    .is('archived_at', null)
    .is('deleted_at', null)
    .order('updated_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(50);

  if (query) roomQuery = roomQuery.ilike('name', '%' + query.replace(/[%_]/g, '') + '%');
  const { data: rooms, error } = await roomQuery;
  if (error) throw new RequestError(500, 'Could not load public rooms.');

  const roomIds = (rooms ?? []).map((room: Row) => room.id);
  let countsByRoom = new Map<string, number>();
  if (roomIds.length) {
    const { data: members, error: membersError } = await admin
      .from('room_members')
      .select('room_id')
      .in('room_id', roomIds)
      .is('left_at', null);
    if (membersError) throw new RequestError(500, 'Could not load public rooms.');
    for (const member of members ?? []) {
      countsByRoom.set(member.room_id, (countsByRoom.get(member.room_id) ?? 0) + 1);
    }
  }

  return {
    rooms: (rooms ?? []).map((room: Row) => ({
      name: room.name,
      access_mode: 'public',
      assistant_enabled: Boolean(room.assistant_enabled),
      ai_user_enabled: Boolean(room.ai_user_enabled),
      member_count: countsByRoom.get(room.id) ?? 0,
      updated_at: room.updated_at,
    })),
  };
}

async function createRoom(user: User, payload: Payload) {
  const requestedName = requestedCreateRoomName(payload.name);
  const accessMode = requestedAccessMode(payload.accessMode ?? 'public');
  const password = optionalRoomPassword(payload.password);
  const assistantEnabled = optionalBoolean(payload.assistantEnabled, 'Enable AI assistant') ?? false;
  const aiUserEnabled = optionalBoolean(payload.aiUserEnabled, 'Enable AI user') ?? false;
  const allowAuthorColors = optionalBoolean(payload.allowAuthorColors, 'Font colors') ?? true;
  const typingPreviewEnabled = optionalBoolean(payload.typingPreviewEnabled, 'Live typing previews') ?? false;
  const clientRequestId = requiredUuid(payload.clientRequestId, 'Client request ID');

  const { data: existing, error: existingError } = await admin
    .from('rooms')
    .select(ROOM_FIELDS)
    .eq('created_by', user.id)
    .eq('client_request_id', clientRequestId)
    .maybeSingle();

  if (existingError) throw new RequestError(500, 'Could not check the room request.');
  if (existing) {
    const membership = await activeMembership(existing.id, user.id);
    return await publicRoomWithChannels(existing, membership, user);
  }

  // Check the durable request key before requiring the private-room secret.
  // If the first request succeeded but its network response was lost, a retry
  // can safely recover the room without storing a password in browser storage.
  if (accessMode === 'private' && !password) {
    throw new RequestError(400, 'Private rooms need a password.');
  }

  const passwordHash = accessMode === 'private' ? await bcrypt.hash(password, 12) : null;
  let room: Row | null = null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const name = requestedName ?? generatedRoomName();
    const { data, error } = await admin
      .from('rooms')
      .insert({
        name,
        access_mode: accessMode,
        ai_mode: assistantEnabled ? 'on_demand' : 'off',
        assistant_enabled: assistantEnabled,
        ai_user_enabled: aiUserEnabled,
        allow_author_colors: allowAuthorColors,
        typing_preview_enabled: typingPreviewEnabled,
        created_by: user.id,
        client_request_id: clientRequestId,
        room_kind: 'community',
      })
      .select(ROOM_FIELDS)
      .maybeSingle();

    if (data) {
      room = data as Row;
      break;
    }
    if (error?.code === '23505' && !requestedName) continue;
    if (error?.code === '23505') throw new RequestError(409, 'That room name is already in use.');
    throw new RequestError(500, 'Could not create the room.');
  }

  if (!room) throw new RequestError(409, 'A room with that generated name already exists. Please try again.');

  const { error: memberError } = await admin
    .from('room_members')
    .insert({ room_id: room.id, user_id: user.id, role: 'owner' });
  if (memberError) {
    await admin.from('rooms').update({ archived_at: new Date().toISOString() }).eq('id', room.id);
    throw new RequestError(500, 'Could not create room membership.');
  }

  if (passwordHash) {
    const { error: passwordError } = await admin
      .from('room_passwords')
      .insert({ room_id: room.id, password_hash: passwordHash });
    if (passwordError) {
      await admin.from('rooms').update({ archived_at: new Date().toISOString() }).eq('id', room.id);
      throw new RequestError(500, 'Could not secure the room password.');
    }
  }

  const member: Row = { role: 'owner' };
  await recordModeration(room.id, user.id, null, 'room_created');
  return await publicRoomWithChannels(room, member, user);
}

async function updateRoom(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  const membership = await requireManager(roomId, user);
  const current = await availableRoomById(roomId);

  const requestedAccess = payload.accessMode === undefined
    ? null
    : requestedAccessMode(payload.accessMode);
  const accessMode = requestedAccess ?? externalAccessMode(current.access_mode);
  const password = optionalRoomPassword(payload.password);
  if (password && accessMode !== 'private') throw new RequestError(400, 'Choose private access before setting a password.');

  const changes: Row = {};
  if (payload.name !== undefined) changes.name = requestedUpdateRoomName(payload.name);
  const assistantEnabled = optionalBoolean(payload.assistantEnabled, 'Enable AI assistant');
  const aiUserEnabled = optionalBoolean(payload.aiUserEnabled, 'Enable AI user');
  const allowAuthorColors = optionalBoolean(payload.allowAuthorColors, 'Font colors');
  const typingPreviewEnabled = optionalBoolean(payload.typingPreviewEnabled, 'Live typing previews');
  if (assistantEnabled !== undefined) {
    changes.assistant_enabled = assistantEnabled;
    changes.ai_mode = assistantEnabled ? 'on_demand' : 'off';
  }
  if (aiUserEnabled !== undefined) changes.ai_user_enabled = aiUserEnabled;
  if (allowAuthorColors !== undefined) changes.allow_author_colors = allowAuthorColors;
  if (typingPreviewEnabled !== undefined) changes.typing_preview_enabled = typingPreviewEnabled;

  if (Object.keys(changes).length) {
    const { data, error } = await admin
      .from('rooms')
      .update(changes)
      .eq('id', roomId)
      .select(ROOM_FIELDS)
      .maybeSingle();
    if (error?.code === '23505') throw new RequestError(409, 'That room name is already in use.');
    if (error || !data) throw new RequestError(500, 'Could not update the room.');
    Object.assign(current, data);
  }

  if (requestedAccess || password) {
    const passwordHash = password ? await bcrypt.hash(password, 12) : null;
    const { error } = await admin.rpc('set_room_access', {
      p_room_id: roomId,
      p_access_mode: accessMode,
      p_password_hash: passwordHash,
    });
    if (error) throw new RequestError(400, 'Could not update private room access. Set a password when making a room private.');
    Object.assign(current, await availableRoomById(roomId));
  }

  await recordModeration(roomId, user.id, null, 'room_settings_updated');
  return await publicRoomWithChannels(current, membership, user);
}

async function joinRoom(user: User, payload: Payload) {
  const roomName = normalizedText(payload.roomName, 'Room name', 80);
  const { data: room, error: roomError } = await admin
    .from('rooms')
    .select(ROOM_FIELDS)
    .eq('name_key', roomNameKey(roomName))
    .is('archived_at', null)
    .is('deleted_at', null)
    .maybeSingle();

  if (roomError) throw new RequestError(500, 'Could not join the room.');
  if (!room) throw new RequestError(404, 'We could not join that room with those details.');
  if (room.room_kind === 'direct') throw new RequestError(404, 'We could not join that room with those details.');

  await ensureNotBanned(room.id, user.id, true);
  const { data: priorMembership, error: priorMembershipError } = await admin
    .from('room_members')
    .select('room_id, user_id, role, joined_at, left_at')
    .eq('room_id', room.id)
    .eq('user_id', user.id)
    .maybeSingle();
  if (priorMembershipError) throw new RequestError(500, 'Could not join the room.');
  if (priorMembership && !priorMembership.left_at) return await publicRoomWithChannels(room, priorMembership, user);

  const access = externalAccessMode(room.access_mode);
  if (access !== 'public') {
    const password = optionalRoomPassword(payload.password);
    const { data: secret, error: secretError } = await admin
      .from('room_passwords')
      .select('password_hash')
      .eq('room_id', room.id)
      .maybeSingle();
    const accepted = Boolean(
      !room.private_pending_password
      && password
      && secret
      && !secretError
      && await bcrypt.compare(password, secret.password_hash),
    );
    if (!accepted) throw new RequestError(404, 'We could not join that room with those details.');
  }

  const { data: role, error: joinError } = await admin.rpc('join_room_member', {
    p_room_id: room.id,
    p_user_id: user.id,
  });
  if (joinError || !role) throw new RequestError(500, 'Could not join the room.');

  const member: Row = { role };
  return await publicRoomWithChannels(room, member, user);
}

async function createDirectConversation(user: User, payload: Payload) {
  const target = await profileForFriendIdentifier(payload.identifier ?? payload.uniqueId);
  if (!target || target.user_id === user.id) {
    throw new RequestError(400, 'Choose another registered Relay account.');
  }
  const { data: targetUser, error: targetUserError } = await admin.auth.admin.getUserById(target.user_id);
  if (targetUserError || !targetUser.user || !isRegisteredUser(targetUser.user)) {
    throw new RequestError(400, 'Choose another registered Relay account.');
  }
  const pair = friendshipPair(user.id, target.user_id);
  const { data: prior, error: priorError } = await admin.from('direct_conversations').select('room_id').eq('user_low', pair.user_low).eq('user_high', pair.user_high).maybeSingle();
  if (priorError) throw new RequestError(503, 'Could not check conversation safety.');
  if (!prior) {
    const { data: friendship, error: friendError } = await admin.from('friendships').select('status').eq('user_low', pair.user_low).eq('user_high', pair.user_high).maybeSingle();
    if (friendError) throw new RequestError(503, 'Could not check messaging permissions.');
    if (!target.allow_nonfriend_dms && friendship?.status !== 'accepted') throw new RequestError(403, 'This person accepts messages from friends only.');
    await checkSpam(user, 'new_dm');
  }
  const { data: roomId, error } = await admin.rpc('create_direct_conversation', {
    p_user_id: user.id,
    p_peer_id: target.user_id,
  });
  if (error || !roomId) throw new RequestError(403, 'This conversation is unavailable. The recipient must allow non-friend messages or accept your friend request.');
  const room = await availableRoomById(roomId);
  const membership = await activeMembership(roomId, user.id);
  return { room: await publicRoomWithChannels(room, membership, user, target) };
}

async function listChannels(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  await activeMembership(roomId, user.id);
  await ensureNotBanned(roomId, user.id);
  const room = await availableRoomById(roomId);
  const includeArchived = optionalBoolean(payload.includeArchived, 'Archived channels') ?? false;
  const channelsByRoom = await channelsForRooms([room], includeArchived);
  return {
    channels: (channelsByRoom.get(roomId) ?? []).map((channel) => publicChannel(channel, room)),
  };
}

async function createChannel(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  await requireManager(roomId, user);
  const room = await availableRoomById(roomId);
  requireCommunityRoom(room);
  if (payload.position !== undefined) {
    throw new RequestError(400, 'New channels are added at the end. Reorder it after creating it.');
  }
  const name = normalizedText(payload.name, 'Channel name', 80);
  const { data, error } = await admin.rpc('create_room_channel', {
    p_room_id: roomId,
    p_actor_id: user.id,
    p_name: name,
  });
  if (error?.code === '23505') throw new RequestError(409, 'That channel name is already in use in this room.');
  if (error || !data) throw new RequestError(400, 'Could not create that channel.');
  const channel = (Array.isArray(data) ? data[0] : data) as Row;
  return { channel: publicChannel(channel, room) };
}

async function updateChannel(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  const channelId = requiredUuid(payload.channelId, 'Channel');
  await requireManager(roomId, user);
  const room = await availableRoomById(roomId);
  requireCommunityRoom(room);
  const hasName = payload.name !== undefined;
  const position = optionalChannelPosition(payload.position);
  if (!hasName && position === undefined) {
    throw new RequestError(400, 'Choose a channel name or position to change.');
  }
  const name = hasName ? normalizedText(payload.name, 'Channel name', 80) : null;
  const { data, error } = await admin.rpc('update_room_channel', {
    p_room_id: roomId,
    p_channel_id: channelId,
    p_actor_id: user.id,
    p_name: name,
    p_position: position ?? null,
  });
  if (error?.code === '23505') throw new RequestError(409, 'That channel name is already in use in this room.');
  if (error || !data) throw new RequestError(400, 'Could not update that channel.');
  const channel = (Array.isArray(data) ? data[0] : data) as Row;
  return { channel: publicChannel(channel, room) };
}

async function archiveChannel(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  const channelId = requiredUuid(payload.channelId, 'Channel');
  await requireManager(roomId, user);
  const room = await availableRoomById(roomId);
  requireCommunityRoom(room);
  const channel = await channelForRoom(room, channelId);
  if (channel.is_default) throw new RequestError(400, 'The default channel cannot be archived.');

  const { data, error } = await admin.rpc('archive_room_channel', {
    p_room_id: roomId,
    p_channel_id: channelId,
    p_actor_id: user.id,
  });
  if (error) throw new RequestError(400, 'Could not archive that channel.');
  if (!data) throw new RequestError(404, 'That channel is no longer available.');
  return { archived: true, channel: { ...publicChannel(channel, room), archived: true } };
}

async function restoreChannel(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  const channelId = requiredUuid(payload.channelId, 'Channel');
  await requireManager(roomId, user);
  await ensureNotBanned(roomId, user.id);
  const room = await availableRoomById(roomId);
  requireCommunityRoom(room);
  const channel = await channelForRoom(room, channelId, true);
  const { data, error } = await admin.rpc('restore_room_channel', {
    p_room_id: roomId, p_channel_id: channelId, p_actor_id: user.id,
  });
  if (error) throw new RequestError(409, error.code === '23505'
    ? 'An active channel already uses that name. Rename it before restoring this channel.'
    : 'Could not restore that channel. Refresh and try again.');
  if (!data) throw new RequestError(404, 'Channel unavailable.');
  return { restored: true, channel: { ...publicChannel(channel, room), archived: false } };
}

async function deleteChannel(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  const channelId = requiredUuid(payload.channelId, 'Channel');
  await requireManager(roomId, user);
  await ensureNotBanned(roomId, user.id);
  const room = await availableRoomById(roomId);
  requireCommunityRoom(room);
  const channel = await channelForRoom(room, channelId, true);
  if (channel.is_default) throw new RequestError(400, 'The default channel cannot be deleted.');
  const confirmName = normalizedText(payload.confirmName, 'Confirmation', 80);
  if (confirmName !== channel.name) throw new RequestError(400, 'Type the exact channel name to confirm.');
  const { data, error } = await admin.rpc('delete_room_channel', {
    p_room_id: roomId, p_channel_id: channelId, p_actor_id: user.id, p_confirm_name: confirmName,
  });
  if (error) throw new RequestError(409, 'Channel deletion is unavailable or blocked by a retention hold. No deletion was committed; Archive is still available.');
  if (!data) throw new RequestError(404, 'Channel unavailable.');
  let imageCleanupPending = false;
  try {
    const { error } = await admin.storage.from('relay-images').remove(['channels/' + roomId + '/' + channelId + '.webp']);
    if (error) {
      const status = error as { status?: number | string; statusCode?: number | string };
      imageCleanupPending = String(status.status ?? status.statusCode) !== '404';
    }
  } catch { imageCleanupPending = true; }
  return { deleted: true, channel_id: channelId, image_cleanup_pending: imageCleanupPending };
}

async function listMessages(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  await activeMembership(roomId, user.id);
  await ensureNotBanned(roomId, user.id);
  const room = await availableRoomById(roomId);
  // An archived channel remains readable so members do not lose history. It
  // is still rejected by write/reaction paths below.
  const channel = await channelForRoom(room, payload.channelId, true);
  const before = payload.before;
  // Recover a helper reply if the original sender lost its network response
  // after the human message was saved. Jobs are database-idempotent. Older
  // history pages skip this tiny recovery check during a long scrollback load.
  if (before === undefined && !channel.archived_at) await processPendingAiReplyJobs(roomId, channel.id);
  let beforeCursor: { createdAt: string; id: string } | null = null;
  if (before !== undefined) {
    const beforeRow = before && typeof before === 'object' ? before as Row : null;
    if (!beforeRow || typeof beforeRow.created_at !== 'string'
      || !TIMESTAMPTZ_CURSOR_PATTERN.test(beforeRow.created_at)
      || typeof beforeRow.id !== 'string' || !UUID_PATTERN.test(beforeRow.id)) {
      throw new RequestError(400, 'Message history cursor is invalid.');
    }
    // The timestamp comes from a prior API page. Preserve its exact PostgreSQL
    // precision: Date#toISOString() would truncate microseconds and could skip
    // rows sharing the same millisecond at a page boundary.
    beforeCursor = { createdAt: beforeRow.created_at, id: beforeRow.id };
  }

  let query = admin
    .from('messages')
    .select(MESSAGE_FIELDS)
    .eq('room_id', roomId)
    .eq('channel_id', channel.id)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(201);
  if (beforeCursor) {
    query = query.or(
      'created_at.lt.' + beforeCursor.createdAt
      + ',and(created_at.eq.' + beforeCursor.createdAt + ',id.lt.' + beforeCursor.id + ')',
    );
  }
  const { data: messages, error } = await query;
  if (error) throw new RequestError(500, 'Could not load messages.');

  const page = (messages ?? []).slice(0, 200) as Row[];
  const hasMore = (messages ?? []).length > page.length;

  const senderIds = Array.from(new Set(
    page
      .map((message: Row) => message.sender_id)
      .filter((value: unknown): value is string => typeof value === 'string'),
  ));
  const profilesBySender = new Map<string, Row>();
  if (senderIds.length) {
    const { data: profiles, error: profileError } = await admin
      .from('profiles')
      .select('user_id, unique_id, account_kind')
      .in('user_id', senderIds);
    if (profileError) throw new RequestError(500, 'Could not prepare message identities.');
    for (const profile of profiles ?? []) profilesBySender.set(profile.user_id, profile as Row);
  }
  const reactionsByMessage = await reactionSummaryForMessages(
    user.id,
    page.map((message: Row) => message.id),
  );

  const oldest = page[page.length - 1] ?? null;

  return {
    channel: publicChannel(channel, room),
    messages: page
      .map((message: Row) => publicMessage(
        message,
        profilesBySender.get(message.sender_id) ?? null,
        reactionsByMessage.get(message.id) ?? [],
      ))
      .reverse(),
    next_cursor: hasMore && oldest
      ? { created_at: oldest.created_at, id: oldest.id }
      : null,
  };
}

async function listInbox(user: User) {
  const { data, error } = await admin.rpc('channel_inbox_summary', {
    p_user_id: user.id,
  });
  if (error) throw new RequestError(500, 'Could not load your inbox activity.');

  // Keep the per-channel records authoritative. The room-level aggregate is
  // retained temporarily so an older deployed browser can still render one
  // badge per room while newer clients can show the channel that needs them.
  const channels = (data ?? [])
    .filter((row: Row) => typeof row.room_id === 'string' && typeof row.channel_id === 'string')
    .map((row: Row) => ({
      room_id: row.room_id,
      channel_id: row.channel_id,
      unread_count: Math.max(0, Number(row.unread_count) || 0),
      last_message_at: typeof row.last_message_at === 'string' ? row.last_message_at : null,
    }));
  const roomsById = new Map<string, {
    room_id: string;
    unread_count: number;
    last_message_at: string | null;
  }>();
  for (const entry of channels) {
    const room = roomsById.get(entry.room_id) ?? {
      room_id: entry.room_id,
      unread_count: 0,
      last_message_at: null,
    };
    room.unread_count += entry.unread_count;
    if (!room.last_message_at || (entry.last_message_at && entry.last_message_at > room.last_message_at)) {
      room.last_message_at = entry.last_message_at;
    }
    roomsById.set(entry.room_id, room);
  }

  return {
    channels,
    rooms: Array.from(roomsById.values()),
  };
}

async function markRoomRead(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  await activeMembership(roomId, user.id);
  await ensureNotBanned(roomId, user.id);
  const room = await availableRoomById(roomId);
  // Older browser tabs predate channel IDs and still mean "this whole room is
  // read". Preserve that contract while new clients send an explicit channel
  // ID and advance only the conversation they actually opened.
  if (payload.channelId === undefined || payload.channelId === null || payload.channelId === '') {
    const { error } = await admin.rpc('mark_room_read', {
      p_user_id: user.id,
      p_room_id: roomId,
    });
    if (error) throw new RequestError(500, 'Could not update the room read state.');
    return { marked: true };
  }
  // Archived channels remain readable history, so opening one can safely mark
  // its existing activity as read.
  const channel = await channelForRoom(room, payload.channelId, true);
  const { error } = await admin.rpc('mark_channel_read', {
    p_user_id: user.id,
    p_room_id: roomId,
    p_channel_id: channel.id,
  });
  if (error) throw new RequestError(500, 'Could not update the channel read state.');
  return { marked: true, channel_id: channel.id };
}

async function validatedReplyTarget(value: unknown, roomId: string, channelId: string) {
  if (value === undefined || value === null) return null;
  const id = requiredUuid(value, 'Reply message');
  const { data, error } = await admin.from('messages')
    .select('id')
    .eq('id', id)
    .eq('room_id', roomId)
    .eq('channel_id', channelId)
    .is('deleted_at', null)
    .maybeSingle();
  if (error) throw new RequestError(500, 'Could not check the reply message.');
  if (!data) throw new RequestError(400, 'That message is no longer available in this channel. Cancel the reply to send normally.');
  return data.id;
}

async function sendMessage(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  const clientMessageId = requiredUuid(payload.clientMessageId, 'Message');
  const body = normalizedText(payload.body, 'Message', 2000);
  await ensureNotBanned(roomId, user.id);
  await activeMembership(roomId, user.id);
  const room = await availableRoomById(roomId);
  const channel = await channelForRoom(room, payload.channelId);
  const profile = await profileFor(user.id);

  const { data: existing, error: existingError } = await admin
    .from('messages')
    .select(MESSAGE_FIELDS)
    .eq('room_id', roomId)
    .eq('sender_id', user.id)
    .eq('client_message_id', clientMessageId)
    .maybeSingle();
  if (existingError) throw new RequestError(500, 'Could not check the message request.');
  if (existing) {
    if (existing.channel_id !== channel.id) {
      throw new RequestError(409, 'That message request is already being used in another channel.');
    }
    const aiReplies = await processAiReplyJobs(roomId, existing.id, existing.channel_id);
    const reactions = await reactionSummaryForMessages(user.id, [existing.id]);
    return { message: publicMessage(existing, profile, reactions.get(existing.id) ?? []), ai_replies: aiReplies };
  }

  const thirtySecondsAgo = new Date(Date.now() - 30_000).toISOString();
  await checkSpam(user, 'message', roomId, channel.id, body);
  const { count, error: rateError } = await admin
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .eq('sender_id', user.id)
    .gte('created_at', thirtySecondsAgo);
  if (rateError) throw new RequestError(500, 'Could not check the message rate.');
  if ((count ?? 0) >= 20) throw new RequestError(429, 'Please wait a moment before sending more messages.');

  const color = room.allow_author_colors ? profile.message_color_key : 'slate';
  const replyToMessageId = await validatedReplyTarget(payload.replyToMessageId, roomId, channel.id);
  const { data: message, error: messageError } = await admin
    .from('messages')
    .insert({
      room_id: roomId,
      channel_id: channel.id,
      sender_id: user.id,
      client_message_id: clientMessageId,
      reply_to_message_id: replyToMessageId,
      body,
      author_display_name: profile.display_name,
      author_color_key: color,
      message_kind: 'user',
  })
    .select(MESSAGE_FIELDS)
    .single();
  if (messageError || !message) throw new RequestError(500, 'Could not save the message.');
  const aiReplies = await processAiReplyJobs(roomId, message.id, channel.id);
  return { message: publicMessage(message, profile), ai_replies: aiReplies };
}

async function editMessage(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  const messageId = requiredUuid(payload.messageId, 'Message');
  const body = normalizedText(payload.body, 'Message', 2000);
  await activeMembership(roomId, user.id);
  await ensureNotBanned(roomId, user.id);
  const room = await availableRoomById(roomId);
  // Archived channels are read-only retained history. Their messages remain
  // available for audit/context but cannot be changed after archival.
  const channel = await channelForRoom(room, payload.channelId);

  const { data: message, error: messageError } = await admin
    .from('messages')
    .select(MESSAGE_FIELDS)
    .eq('id', messageId)
    .eq('room_id', roomId)
    .eq('channel_id', channel.id)
    .maybeSingle();
  if (messageError) throw new RequestError(500, 'Could not load that message.');
  if (!message || message.deleted_at) throw new RequestError(404, 'That message is no longer available.');
  if (message.message_kind !== 'user' || message.sender_id !== user.id) {
    throw new RequestError(403, 'You can edit only your own messages.');
  }

  const editedAt = new Date().toISOString();
  if (body !== message.body) await checkSpam(user, 'edit', roomId, channel.id, body);
  const { data: edited, error } = await admin
    .from('messages')
    .update({ body, edited_at: editedAt })
    .eq('id', messageId)
    .eq('room_id', roomId)
    .eq('channel_id', channel.id)
    .eq('sender_id', user.id)
    .eq('message_kind', 'user')
    .is('deleted_at', null)
    .select(MESSAGE_FIELDS)
    .maybeSingle();
  if (error) throw new RequestError(500, 'Could not edit that message.');
  if (!edited) throw new RequestError(409, 'That message changed before the edit could be saved.');
  const reactions = await reactionSummaryForMessages(user.id, [messageId]);
  return { message: publicMessage(edited as Row, await profileFor(user.id), reactions.get(messageId) ?? []) };
}

// `active` is deliberately a requested end state instead of a server-side
// toggle. A retry from a poor connection stays idempotent.
async function setMessageReaction(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  const messageId = requiredUuid(payload.messageId, 'Message');
  const emoji = requiredReactionEmoji(payload.emoji);
  const active = requiredBoolean(payload.active, 'Reaction state');
  await activeMembership(roomId, user.id);
  await ensureNotBanned(roomId, user.id);
  const room = await availableRoomById(roomId);
  // Archived channels are read-only retained history. The database trigger
  // repeats the no-new-activity protection for defense in depth.
  const channel = await channelForRoom(room, payload.channelId);

  const { data: message, error: messageError } = await admin
    .from('messages')
    .select('id, room_id, channel_id, deleted_at')
    .eq('id', messageId)
    .eq('room_id', roomId)
    .eq('channel_id', channel.id)
    .maybeSingle();
  if (messageError) throw new RequestError(500, 'Could not load that message.');
  if (!message || message.deleted_at) throw new RequestError(404, 'That message is no longer available.');

  const { data: existing, error: existingError } = await admin
    .from('message_reactions')
    .select('message_id, user_id, emoji, active')
    .eq('message_id', messageId)
    .eq('user_id', user.id)
    .eq('emoji', emoji)
    .maybeSingle();
  if (existingError) throw new RequestError(500, 'Could not check that reaction.');

  const currentActive = Boolean(existing?.active);
  if (currentActive !== active) {
    const thirtySecondsAgo = new Date(Date.now() - 30_000).toISOString();
    const { count, error: rateError } = await admin
      .from('message_reactions')
      .select('message_id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .gte('updated_at', thirtySecondsAgo);
    if (rateError) throw new RequestError(500, 'Could not check the reaction rate.');
    if ((count ?? 0) >= 60) throw new RequestError(429, 'Please wait a moment before changing more reactions.');

    const updatedAt = new Date().toISOString();
    const mutation = active
      ? admin
        .from('message_reactions')
        .upsert({
          message_id: messageId,
          user_id: user.id,
          emoji,
          active: true,
          updated_at: updatedAt,
        }, { onConflict: 'message_id,user_id,emoji' })
        .select('message_id')
        .maybeSingle()
      : admin
        .from('message_reactions')
        .update({ active: false, updated_at: updatedAt })
        .eq('message_id', messageId)
        .eq('user_id', user.id)
        .eq('emoji', emoji)
        .eq('active', true)
        .select('message_id')
        .maybeSingle();
    const { data: savedReaction, error: reactionError } = await mutation;
    if (reactionError) throw new RequestError(400, 'Could not save that reaction.');
    if (!savedReaction && active) throw new RequestError(409, 'That reaction changed before it could be saved.');
  }

  const reactions = await reactionSummaryForMessages(user.id, [messageId]);
  const summary = reactions.get(messageId) ?? [];
  const reaction = summary.find((entry) => entry.emoji === emoji) ?? {
    emoji,
    count: 0,
    reacted_by_me: false,
    updated_at: null,
  };
  return { message_id: messageId, reactions: summary, reaction };
}

async function deleteMessage(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  const messageId = requiredUuid(payload.messageId, 'Message');
  const membership = await activeMembership(roomId, user.id);
  await ensureNotBanned(roomId, user.id);
  const room = await availableRoomById(roomId);
  const channel = await channelForRoom(room, payload.channelId);

  const { data: message, error: messageError } = await admin
    .from('messages')
    .select(MESSAGE_FIELDS)
    .eq('id', messageId)
    .eq('room_id', roomId)
    .eq('channel_id', channel.id)
    .maybeSingle();
  if (messageError) throw new RequestError(500, 'Could not load that message.');
  if (!message || message.deleted_at) throw new RequestError(404, 'That message is no longer available.');

  const ownMessage = message.message_kind === 'user' && message.sender_id === user.id;
  const canModerate = membership.role === 'owner' || membership.role === 'moderator';
  if (!ownMessage && !canModerate) {
    throw new RequestError(403, 'You can remove only your own messages.');
  }

  if (!ownMessage && membership.role === 'moderator' && message.sender_id) {
    const { data: authorMembership, error: authorError } = await admin
      .from('room_members')
      .select('role')
      .eq('room_id', roomId)
      .eq('user_id', message.sender_id)
      .is('left_at', null)
      .maybeSingle();
    if (authorError) throw new RequestError(500, 'Could not verify the message author.');
    if (authorMembership?.role === 'owner' || authorMembership?.role === 'moderator') {
      throw new RequestError(403, 'Moderators can remove messages from regular members only.');
    }
  }

  const deletedAt = new Date().toISOString();
  const { data: deleted, error } = await admin
    .from('messages')
    .update({ deleted_at: deletedAt, deleted_by: user.id })
    .eq('id', messageId)
    .eq('room_id', roomId)
    .eq('channel_id', channel.id)
    .is('deleted_at', null)
    .select('id, sender_id, author_display_name, message_kind, deleted_at')
    .maybeSingle();
  if (error) throw new RequestError(500, 'Could not remove that message.');
  if (!deleted) throw new RequestError(409, 'That message changed before it could be removed.');

  if (!ownMessage) {
    await recordModeration(roomId, user.id, deleted.sender_id ?? null, 'message_removed', {
      message_id: deleted.id,
      author_display_name: deleted.author_display_name,
      message_kind: deleted.message_kind,
    });
  }
  return { message_id: deleted.id, deleted_at: deleted.deleted_at };
}

function roomHelperCommand(body: string, handle: string) {
  const match = new RegExp('@' + handle + '(?=$|[^a-z0-9_])', 'i').exec(body);
  if (!match) return 'help';
  const remainder = body.slice((match.index ?? 0) + match[0].length)
    .replace(/^[^a-z]+/i, '')
    .trim()
    .toLowerCase();
  const command = remainder.split(/\s+/, 1)[0] ?? '';
  return ['help', 'brief', 'topics', 'rules', 'status'].includes(command) ? command : 'help';
}

function roomHelperTopics(messages: Row[]) {
  const ignored = new Set([
    'about', 'after', 'again', 'also', 'been', 'being', 'because', 'could', 'from', 'have', 'here', 'into', 'just',
    'like', 'more', 'need', 'only', 'other', 'should', 'that', 'their', 'there', 'these', 'they', 'this', 'those',
    'through', 'today', 'under', 'want', 'were', 'what', 'when', 'where', 'which', 'with', 'would', 'your', 'you',
    'chat', 'room', 'message', 'messages', 'relay', 'helper', 'help', 'brief', 'topics', 'rules', 'status',
  ]);
  const counts = new Map<string, number>();
  for (const message of messages) {
    for (const term of String(message.body ?? '').toLowerCase().match(/[a-z0-9][a-z0-9'-]{2,}/g) ?? []) {
      if (ignored.has(term)) continue;
      counts.set(term, (counts.get(term) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .filter(([, count]) => count > 1)
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, 5)
    .map(([term]) => term);
}

async function recentChannelHelperContext(roomId: string, channelId: string) {
  const { data, error } = await admin
    .from('messages')
    .select('body, author_display_name, created_at')
    .eq('room_id', roomId)
    .eq('channel_id', channelId)
    .eq('message_kind', 'user')
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new Error('Could not prepare the room helper context.');
  return (data ?? []) as Row[];
}

async function deterministicRoomHelperReply(job: Row) {
  const helperName = normalizedText(job.ai_display_name, 'AI user name', 40);
  const handle = optionalAiHandle(job.ai_handle);
  if (!handle) throw new Error('The room helper is missing a handle.');
  const triggerMode = String(job.trigger_mode ?? 'mention');
  const responseMode = AI_RESPONSE_MODES.has(String(job.response_mode))
    ? String(job.response_mode)
    : 'mention_only';
  const command = roomHelperCommand(String(job.trigger_body ?? ''), handle);
  const prefix = helperName + ' is Relay\'s free, rule-based Room Helper.';

  // Automatic replies are intentionally transparent: this helper has no
  // external model behind it and should not pretend to answer arbitrary human
  // questions. Explicit mentions retain the existing useful room commands.
  if (triggerMode === 'auto_question') {
    return prefix + ' I noticed a question. I am set to answer questions and mentions, but I do not call an outside AI service. Mention @'
      + handle + ' with brief, topics, rules, or status for a deterministic room response.';
  }
  if (triggerMode === 'auto_every') {
    return prefix + ' I noted a new human message. I am set to respond to every human message, but I do not call an outside AI service. Mention @'
      + handle + ' with brief, topics, rules, or status for a deterministic room response.';
  }

  if (command === 'help') {
    return prefix + ' Mention @' + handle + ' followed by brief, topics, rules, or status. It only posts when someone mentions it and does not call an outside AI service.';
  }
  if (command === 'rules') {
    return prefix + ' Room basics: respect the people here, follow host and moderator directions, keep private-room details private, and use a report/ban decision only when it is necessary.';
  }
  if (command === 'status') {
    const modeLabel = responseMode === 'questions_and_mentions'
      ? 'questions and mentions'
      : responseMode === 'every_human_message'
        ? 'every human message'
        : 'mention-only';
    return prefix + ' I am enabled in ' + modeLabel + ' mode. Disabling or removing me stops future replies; the messages already in this room remain part of its history.';
  }

  const channelId = requiredUuid(job.channel_id, 'Channel');
  const history = await recentChannelHelperContext(job.room_id, channelId);
  const participants = new Set(history.map((message) => String(message.author_display_name ?? '').trim()).filter(Boolean));
  const topics = roomHelperTopics(history);
  if (command === 'topics') {
    return topics.length
      ? prefix + ' Repeated topics across the last ' + history.length + ' user messages: ' + topics.join(', ') + '.'
      : prefix + ' I could not find a repeated topic in the last ' + history.length + ' user messages yet.';
  }

  const oldest = history[history.length - 1]?.created_at;
  const newest = history[0]?.created_at;
  const timeRange = oldest && newest
    ? ' from ' + new Date(oldest).toLocaleDateString('en-US') + ' to ' + new Date(newest).toLocaleDateString('en-US')
    : '';
  const topicLine = topics.length ? ' Repeated topics: ' + topics.join(', ') + '.' : ' No repeated topic stands out yet.';
  return prefix + ' Brief: ' + history.length + ' recent user message' + (history.length === 1 ? '' : 's')
    + ' from ' + participants.size + ' participant' + (participants.size === 1 ? '' : 's') + timeRange + '.' + topicLine
    + ' This summary is deterministic and does not quote the room.';
}

function delay(milliseconds: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
}

// AI users are durable message authors, but their typing indicator is purely
// ephemeral. The same server-derived event reaches Relay members over private
// Realtime and consented Connected Apps through the short-retention bridge.
async function publishAiUserTyping(roomId: string, channelId: string, job: Row, typing: boolean) {
  // Broadcast permissions can be cached by existing sockets. Pause globally,
  // including approved testers, rather than exposing their activity.
  if ((await maintenanceStatus()).active) return;
  const aiUserId = typeof job.ai_user_id === 'string' && UUID_PATTERN.test(job.ai_user_id)
    ? job.ai_user_id
    : '';
  const displayName = typeof job.ai_display_name === 'string' ? job.ai_display_name.trim().slice(0, 40) : '';
  if (!aiUserId || !displayName) return;

  const eventPublish = admin.rpc('relay_connect_publish_ai_typing', {
    p_ai_user_id: aiUserId,
    p_room_id: roomId,
    p_channel_id: channelId,
    p_typing: typing,
  }).then(({ error }) => {
    if (error) console.error('Connected Apps AI typing delivery failed');
  }).catch(() => console.error('Connected Apps AI typing delivery failed'));

  const relayPublish = fetch(
    SUPABASE_URL + '/realtime/v1/api/broadcast/'
      + encodeURIComponent('relay:room:' + roomId + ':typing')
      + '/events/typing?private=true',
    {
      method: 'POST',
      headers: {
        apikey: SERVICE_KEY,
        authorization: 'Bearer ' + SERVICE_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        v: 2,
        actor_type: 'ai_user',
        actor_id: aiUserId,
        display_name: displayName,
        channel_id: channelId,
        typing,
      }),
    },
  ).then((response) => {
    if (!response.ok) console.error('Relay AI typing broadcast failed', response.status);
  }).catch(() => console.error('Relay AI typing broadcast failed'));

  await Promise.all([eventPublish, relayPublish]);
}

const PAID_AI_MODELS: Record<string, { input: number; output: number }> = {
  'gpt-4.1-nano': { input: 0.10, output: 0.40 },
  'gpt-4o-mini': { input: 0.15, output: 0.60 },
};

function aiModelChoice(value: unknown) {
  const model = value === undefined ? 'gpt-4.1-nano' : String(value);
  if (model !== 'deterministic-v1' && !Object.hasOwn(PAID_AI_MODELS, model)) {
    throw new RequestError(400, 'Choose an available AI model.');
  }
  return model;
}

async function paidAiReply(job: Row, leaseToken: string) {
  const model = aiModelChoice(job.ai_model);
  const key = Deno.env.get('OPENAI_API_KEY');
  if (!key) return 'AI replies are not configured yet. The site owner needs to add the server API key.';
  const prompt = 'You are a friendly AI participant named ' + String(job.ai_display_name).slice(0,40)
    + '. Reply briefly to this human message. Do not claim to be human or take administrative actions. '
    + 'You can only see this message, not the rest of the channel. Keep the answer under 150 words.';
  const messages = [{ role: 'system', content: prompt }, { role: 'user', content: String(job.trigger_body).slice(0,2000) }];
  // UTF-8 bytes upper-bound text tokens; overhead fits well within this reserve.
  // Max 12 KB input + 1,024 output tokens costs < $0.005 on either allowlisted model.
  if (new TextEncoder().encode(JSON.stringify(messages)).length > 12000) throw new Error('AI input too large');
  const { data: reserved, error } = await admin.rpc('reserve_ai_request', {
    p_job_id: job.job_id, p_lease_token: leaseToken, p_model: model,
  });
  if (error) throw new Error('AI budget checks unavailable');
  if (!reserved) return 'Paid AI replies are paused: the daily allowance is used, or this request was already attempted. No additional API request was sent.';
  let input = 0, output = 0, cost = 0, outcome = 'failed';
  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(10000),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, max_completion_tokens: 1024, store: false }),
    });
    if (!response.ok) throw new Error('AI provider request failed');
    const result = await response.json();
    input = Number(result.usage?.prompt_tokens) || 0;
    output = Number(result.usage?.completion_tokens) || 0;
    cost = (input * PAID_AI_MODELS[model].input + output * PAID_AI_MODELS[model].output) / 1000000;
    const body = result.choices?.[0]?.message?.content;
    if (typeof body !== 'string' || !body.trim()) throw new Error('Empty AI response');
    outcome = 'generated';
    return body.trim().slice(0,2000);
  } catch {
    return 'I could not get an AI reply this time. This paid request will not be retried automatically.';
  } finally {
    const { error: usageError } = await admin.rpc('record_ai_request', {
      p_job_id: job.job_id, p_input: input, p_output: output, p_cost: cost, p_outcome: outcome,
    });
    if (usageError) console.error('AI usage recording failed; budget reservation retained');
  }
}

async function processAiReplyJobs(roomId: string, triggerMessageId: string, channelId: string | null = null) {
  const replies: Row[] = [];
  const claimedJobs = new Set<string>();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      if ((await maintenanceStatus()).active) break;
      const leaseToken = crypto.randomUUID();
      const { data: claimedData, error: claimError } = await admin.rpc('claim_ai_reply_job', {
        p_room_id: roomId,
        p_trigger_message_id: triggerMessageId,
        p_lease_token: leaseToken,
      });
      if (claimError) throw claimError;
      const job = (Array.isArray(claimedData) ? claimedData[0] : claimedData) as Row | null;
      if (!job?.job_id || claimedJobs.has(job.job_id)) break;
      claimedJobs.add(job.job_id);

      let sourceChannelId = channelId;
      if (!sourceChannelId) {
        const { data: source, error: sourceError } = await admin
          .from('messages')
          .select('channel_id')
          .eq('id', triggerMessageId)
          .eq('room_id', roomId)
          .maybeSingle();
        if (sourceError || !source?.channel_id) {
          throw sourceError ?? new Error('Could not find the room helper source channel.');
        }
        sourceChannelId = source.channel_id;
      }

      await publishAiUserTyping(roomId, sourceChannelId, job, true);
      let completionData: unknown;
      let completionError: unknown;
      try {
        // A short, consistent delay makes the indicator visible without
        // pretending that this deterministic helper is streaming a model.
        await delay(420);
        const body = job.ai_provider === 'openai' ? await paidAiReply(job, leaseToken) : await deterministicRoomHelperReply({
          ...job,
          room_id: roomId,
          channel_id: sourceChannelId,
        });
        const completion = await admin.rpc('complete_ai_reply_job', {
          p_job_id: job.job_id,
          p_lease_token: leaseToken,
          p_body: body,
        });
        completionData = completion.data;
        completionError = completion.error;
      } finally {
        await publishAiUserTyping(roomId, sourceChannelId, job, false);
      }
      if (completionError) throw completionError;
      const completion = (Array.isArray(completionData) ? completionData[0] : completionData) as Row | null;
      if (completion?.completion_state !== 'completed' || !completion.message_id) continue;

      const { data: reply, error: replyError } = await admin
        .from('messages')
        .select(MESSAGE_FIELDS)
        .eq('id', completion.message_id)
        .eq('room_id', roomId)
        .eq('channel_id', sourceChannelId)
        .maybeSingle();
      if (replyError || !reply) throw replyError ?? new Error('Could not read the room helper reply.');
      replies.push(publicMessage(reply as Row, null));
    } catch (error) {
      // A saved human message must not become an HTTP failure just because a
      // helper is temporarily busy. Its job remains durable for a later retry.
      console.error('Room helper reply processing failed', error);
      break;
    }
  }
  return replies;
}

async function processPendingAiReplyJobs(roomId: string, channelId: string | null = null) {
  let query = admin
    .from('ai_reply_jobs')
    .select('trigger_message_id, channel_id')
    .eq('room_id', roomId)
    .in('state', ['pending', 'processing']);
  if (channelId) query = query.eq('channel_id', channelId);
  const { data, error } = await query
    .order('created_at', { ascending: true })
    .limit(3);
  if (error) {
    console.error('Could not check pending room helper replies', error);
    return [];
  }
  const replies: Row[] = [];
  for (const job of data ?? []) {
    replies.push(...await processAiReplyJobs(roomId, job.trigger_message_id, job.channel_id ?? channelId));
  }
  return replies;
}

function validatedSocialLinks(value: unknown) {
  if (!Array.isArray(value) || value.length > 3) throw new RequestError(400,'Add up to three public links.');
  return Array.from(new Set(value.map(entry=>{
    if(typeof entry !== 'string' || entry.length>500) throw new RequestError(400,'Use a valid HTTPS profile link under 500 characters.');
    let url: URL;
    try { url=new URL(entry); } catch { throw new RequestError(400,'Use a complete HTTPS profile link.'); }
    if(url.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.')) throw new RequestError(400,'Use an HTTPS profile link without credentials.');
    return url.href;
  })));
}

function normalizedProfileDescription(value: unknown) {
  if (typeof value !== 'string') throw new RequestError(400, 'Profile description must be text.');
  const cleaned = value
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\r\n]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (cleaned.length > 320) throw new RequestError(400, 'Profile description must be 320 characters or fewer.');
  return cleaned;
}

async function updateProfile(user: User, payload: Payload) {
  const changes: Row = {};
  if(payload.profileDescription !== undefined) changes.profile_description=normalizedProfileDescription(payload.profileDescription);
  if(payload.socialLinks !== undefined) changes.social_links=validatedSocialLinks(payload.socialLinks);
  if(payload.showLinkedAccounts !== undefined) changes.show_linked_accounts=requiredBoolean(payload.showLinkedAccounts,'Show linked accounts');
  if (payload.allowNonfriendDms !== undefined) changes.allow_nonfriend_dms = requiredBoolean(payload.allowNonfriendDms, 'Non-friend messages');
  if (payload.displayName !== undefined) changes.display_name = normalizedText(payload.displayName, 'Display name', 40);
  if (payload.messageColorKey !== undefined) {
    if (typeof payload.messageColorKey !== 'string' || !COLOR_KEYS.has(payload.messageColorKey)) {
      throw new RequestError(400, 'Choose a supported font color.');
    }
    changes.message_color_key = payload.messageColorKey;
  }
  if (!Object.keys(changes).length) return { profile: publicProfile(await profileFor(user.id), true) };
  if (changes.display_name && changes.display_name !== (await profileFor(user.id)).display_name) await checkSpam(user, 'profile_change');
  const { data, error } = await admin
    .from('profiles')
    .update(changes)
    .eq('user_id', user.id)
    .select(PROFILE_FIELDS)
    .maybeSingle();
  if (error?.code === '23505') throw new RequestError(409, 'That display name is already in use.');
  if (error || !data) throw new RequestError(500, 'Could not update your profile.');
  return {
    profile: publicProfile(data, true),
  };
}

async function accountDeletionStatus(user: User) {
  const { data, error } = await admin.rpc('account_deletion_status', {
    p_user_id: user.id,
  });
  if (error || !data || typeof data !== 'object') {
    throw new RequestError(503, 'Account deletion status is temporarily unavailable.');
  }
  return data as Row;
}

async function requireAccountNotPendingDeletion(user: User) {
  const status = await accountDeletionStatus(user);
  if (status.pending === true) {
    throw new RequestError(
      410,
      'This account is scheduled for deletion. Its Relay data remains privately retained until the scheduled purge.',
    );
  }
}

async function beginAccountDeletion(user: User) {
  const { data, error } = await admin.rpc('begin_account_deletion', {
    p_user_id: user.id,
  });
  if (error || !data || typeof data !== 'object') {
    throw new RequestError(503, 'Account deletion could not be scheduled.');
  }
  const result = data as Row;
  if (result.started !== true) {
    if (result.reason === 'platform_owner') {
      throw new RequestError(
        403,
        'The Relay site owner cannot delete this account while platform ownership transfer is disabled.',
      );
    }
    if (result.reason === 'hosted_communities') return result;
    throw new RequestError(409, 'Account deletion could not be scheduled.');
  }

  // Retire credentials and identities, preserving the Auth row and its
  // FK-linked Relay data for the existing 30-day private retention hold.
  // A later Google login creates a NEW user ID, not a restored account.
  const { error: retireError } = await admin.auth.admin.deleteUser(user.id, true);
  if (retireError) {
    console.error('Could not retire pending-deletion sign-in identity.');
    throw new RequestError(503, 'Your data is hidden, but sign-in cleanup needs a retry. Please try deleting the account again.');
  }

  return result;
}

async function listRoomMembers(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  await activeMembership(roomId, user.id);
  await ensureNotBanned(roomId, user.id);
  await availableRoomById(roomId);
  const { data: members, error: memberError } = await admin
    .from('room_members')
    .select('room_id, user_id, role, joined_at')
    .eq('room_id', roomId)
    .is('left_at', null)
    .order('joined_at', { ascending: true });
  if (memberError) throw new RequestError(500, 'Could not load room members.');

  const userIds = (members ?? []).map((member: Row) => member.user_id);
  const { data: profiles, error: profileError } = await admin
    .from('profiles')
    .select(PROFILE_FIELDS)
    .in('user_id', userIds);
  if (profileError) throw new RequestError(500, 'Could not load room members.');
  const profileById = new Map((profiles ?? []).map((profile: Row) => [profile.user_id, profile]));

  return {
    members: (members ?? []).map((member: Row) => {
      const profile = profileById.get(member.user_id);
      return {
        ...publicProfile(profile ?? {}, member.user_id === user.id),
        account_kind: profile?.account_kind === 'registered' ? 'registered' : 'archived',
        role: databaseRoleToPublic(member.role),
        joined_at: member.joined_at,
        is_current_user: member.user_id === user.id,
      };
    }),
  };
}

async function assertModerationTarget(roomId: string, actor: Row, targetUniqueId: string) {
  const target = await profileForUniqueId(targetUniqueId);
  if (!target) throw new RequestError(404, 'That room member could not be found.');
  const { data: member, error } = await admin
    .from('room_members')
    .select('room_id, user_id, role, joined_at, left_at')
    .eq('room_id', roomId)
    .eq('user_id', target.user_id)
    .is('left_at', null)
    .maybeSingle();
  if (error || !member) throw new RequestError(404, 'That room member could not be found.');
  if (member.role === 'owner') throw new RequestError(400, 'Transfer host before changing the current host.');
  if (actor.role === 'moderator' && member.role !== 'member') {
    throw new RequestError(403, 'Moderators can only act on regular members.');
  }
  return { target, member: member as Row };
}

async function setMemberRole(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  await requireHost(roomId, user);
  const role = payload.role;
  if (role !== 'moderator' && role !== 'member') throw new RequestError(400, 'Choose member or moderator.');
  const target = await profileForUniqueId(requiredUniqueId(payload.uniqueId));
  if (!target) throw new RequestError(404, 'That room member could not be found.');

  const { data: targetUser, error: targetUserError } = await admin.auth.admin.getUserById(target.user_id);
  if (targetUserError || !targetUser.user) throw new RequestError(404, 'That room member could not be found.');
  if (!isRegisteredUser(targetUser.user)) {
    throw new RequestError(400, 'Only registered Relay accounts can become a moderator or host.');
  }

  const { data: targetMember, error: memberError } = await admin
    .from('room_members')
    .select('role')
    .eq('room_id', roomId)
    .eq('user_id', target.user_id)
    .is('left_at', null)
    .maybeSingle();
  if (memberError || !targetMember) throw new RequestError(404, 'That room member could not be found.');
  if (targetMember.role === 'owner') throw new RequestError(400, 'Use host transfer instead.');

  const { error } = await admin
    .from('room_members')
    .update({ role })
    .eq('room_id', roomId)
    .eq('user_id', target.user_id)
    .is('left_at', null);
  if (error) throw new RequestError(500, 'Could not update that member.');
  await recordModeration(roomId, user.id, target.user_id, role === 'moderator' ? 'moderator_granted' : 'moderator_removed');
  return { unique_id: target.unique_id, role };
}

async function transferHost(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  await requireHost(roomId, user);
  const target = await profileForUniqueId(requiredUniqueId(payload.uniqueId));
  if (!target) throw new RequestError(404, 'That room member could not be found.');

  const { data: targetUser, error: targetUserError } = await admin.auth.admin.getUserById(target.user_id);
  if (targetUserError || !targetUser.user || !isRegisteredUser(targetUser.user)) {
    throw new RequestError(400, 'Only registered Relay accounts can become a moderator or host.');
  }

  const { error } = await admin.rpc('transfer_room_owner', {
    p_room_id: roomId,
    p_current_owner: user.id,
    p_new_owner: target.user_id,
  });
  if (error) throw new RequestError(400, 'Could not transfer host. Choose an active permanent member.');
  await recordModeration(roomId, user.id, target.user_id, 'host_transferred');
  return { unique_id: target.unique_id, role: 'host' };
}

async function removeMember(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  const actor = await requireManager(roomId, user);
  const { target, member } = await assertModerationTarget(roomId, actor, requiredUniqueId(payload.uniqueId));
  const { data: left, error } = await admin.rpc('leave_room_member', {
    p_room_id: roomId,
    p_user_id: member.user_id,
    p_left_reason: 'removed',
    p_left_by: user.id,
  });
  if (error || !left) throw new RequestError(500, 'Could not remove that member.');
  await recordModeration(roomId, user.id, target.user_id, 'member_removed');
  return { unique_id: target.unique_id };
}

async function banMember(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  const actor = await requireManager(roomId, user);
  const { target, member } = await assertModerationTarget(roomId, actor, requiredUniqueId(payload.uniqueId));
  const reason = optionalText(payload.reason, 240);
  const expiresAt = banExpiryFor(payload);

  const { data: banned, error: banError } = await admin.rpc('ban_room_member', {
    p_room_id: roomId,
    p_actor_id: user.id,
    p_target_user_id: member.user_id,
    p_reason: reason,
    p_expires_at: expiresAt,
  });
  if (banError || !banned) throw new RequestError(400, 'Could not ban that member.');
  return { unique_id: target.unique_id };
}

async function unbanMember(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  await requireManager(roomId, user);
  const target = await profileForUniqueId(requiredUniqueId(payload.uniqueId));
  if (!target) throw new RequestError(404, 'That user could not be found.');
  const reason = optionalText(payload.reason, 240);

  const { data: unbanned, error } = await admin.rpc('unban_room_member', {
    p_room_id: roomId,
    p_actor_id: user.id,
    p_target_user_id: target.user_id,
    p_reason: reason,
  });
  if (error || !unbanned) throw new RequestError(404, 'That active ban could not be found.');
  return { unique_id: target.unique_id };
}

async function listRoomBans(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  await requireManager(roomId, user);
  const { data: bans, error } = await admin
    .from('room_bans')
    .select('id, user_id, banned_by, reason, created_at, expires_at, target_role_at_ban')
    .eq('room_id', roomId)
    .is('revoked_at', null)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new RequestError(500, 'Could not load room bans.');

  const activeBans = (bans ?? []).filter((ban: Row) => (
    !ban.expires_at || new Date(ban.expires_at).getTime() > Date.now()
  ));
  const profileIds = Array.from(new Set(activeBans.flatMap((ban: Row) => [ban.user_id, ban.banned_by])
    .filter((value: unknown): value is string => typeof value === 'string')));
  const { data: profiles, error: profileError } = profileIds.length
    ? await admin.from('profiles').select('user_id, unique_id, display_name').in('user_id', profileIds)
    : { data: [], error: null };
  if (profileError) throw new RequestError(500, 'Could not prepare room bans.');
  const profilesById = new Map((profiles ?? []).map((profile: Row) => [profile.user_id, profile]));

  return {
    bans: activeBans.map((ban: Row) => {
      const subject = profilesById.get(ban.user_id) ?? {};
      const actor = profilesById.get(ban.banned_by) ?? {};
      return {
        id: ban.id,
        unique_id: subject.unique_id ?? null,
        display_name: subject.display_name ?? 'Unknown user',
        banned_by_display_name: actor.display_name ?? 'Unknown moderator',
        reason: ban.reason ?? null,
        created_at: ban.created_at,
        expires_at: ban.expires_at,
        target_role_at_ban: ban.target_role_at_ban ?? null,
      };
    }),
  };
}

async function listRoomModerationEvents(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  await requireManager(roomId, user);
  const { data: events, error } = await admin
    .from('room_moderation_events')
    .select('id, actor_id, subject_user_id, action, metadata, created_at')
    .eq('room_id', roomId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(80);
  if (error) throw new RequestError(500, 'Could not load room activity.');

  const profileIds = Array.from(new Set((events ?? []).flatMap((event: Row) => [event.actor_id, event.subject_user_id])
    .filter((value: unknown): value is string => typeof value === 'string')));
  const { data: profiles, error: profileError } = profileIds.length
    ? await admin.from('profiles').select('user_id, unique_id, display_name').in('user_id', profileIds)
    : { data: [], error: null };
  if (profileError) throw new RequestError(500, 'Could not prepare room activity.');
  const profilesById = new Map((profiles ?? []).map((profile: Row) => [profile.user_id, profile]));

  return {
    events: (events ?? []).map((event: Row) => {
      const actor = profilesById.get(event.actor_id) ?? {};
      const subject = profilesById.get(event.subject_user_id) ?? {};
      return {
        id: event.id,
        action: event.action,
        metadata: event.metadata ?? {},
        created_at: event.created_at,
        actor_display_name: actor.display_name ?? 'System',
        actor_unique_id: actor.unique_id ?? null,
        subject_display_name: subject.display_name ?? null,
        subject_unique_id: subject.unique_id ?? null,
      };
    }),
  };
}

async function leaveRoom(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  const membership = await activeMembership(roomId, user.id);
  if (membership.role === 'owner') {
    const { data: otherMembers, error } = await admin
      .from('room_members')
      .select('user_id')
      .eq('room_id', roomId)
      .is('left_at', null);
    if (error) throw new RequestError(500, 'Could not leave the room.');
    if ((otherMembers ?? []).some((member: Row) => member.user_id !== user.id)) {
      throw new RequestError(400, 'Transfer host before leaving a room that still has members.');
    }
  }

  const { data: left, error } = await admin.rpc('leave_room_member', {
    p_room_id: roomId,
    p_user_id: user.id,
    p_left_reason: 'left',
    p_left_by: user.id,
  });
  if (error || !left) throw new RequestError(500, 'Could not leave the room.');
  return { left: true };
}

async function deleteRoom(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  await requireHost(roomId, user);
  const timestamp = new Date().toISOString();
  const { error: roomError } = await admin
    .from('rooms')
    .update({ deleted_at: timestamp, deleted_by: user.id, archived_at: timestamp })
    .eq('id', roomId)
    .is('deleted_at', null);
  if (roomError) throw new RequestError(500, 'Could not delete the room.');

  const { error: membersError } = await admin
    .from('room_members')
    .update({ left_at: timestamp, left_reason: 'room_deleted', left_by: user.id })
    .eq('room_id', roomId)
    .is('left_at', null);
  if (membersError) throw new RequestError(500, 'Could not close room membership.');
  await recordModeration(roomId, user.id, null, 'room_deleted');
  return { deleted: true };
}

async function listAiUsers(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  await activeMembership(roomId, user.id);
  await ensureNotBanned(roomId, user.id);
  const { data, error } = await admin
    .from('room_ai_users')
    .select(AI_USER_FIELDS)
    .eq('room_id', roomId)
    .order('created_at', { ascending: true });
  if (error) throw new RequestError(500, 'Could not load AI users.');
  return { ai_users: data ?? [] };
}

async function addAiUser(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  await requireManager(roomId, user);
  const displayName = normalizedText(payload.displayName, 'AI user name', 40);
  const requestedHandle = optionalAiHandle(payload.handle);
  const model = aiModelChoice(payload.model);
  const responseMode = optionalAiResponseMode(payload.responseMode) ?? 'mention_only';
  let data: Row | null = null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const handle = requestedHandle ?? generatedAiHandle(displayName);
    const { data: created, error } = await admin
      .from('room_ai_users')
      .insert({
        room_id: roomId,
        display_name: displayName,
        handle,
        response_mode: responseMode,
        enabled: true,
        provider: model === 'deterministic-v1' ? 'relay-rules' : 'openai',
        model,
        created_by: user.id,
      })
      .select(AI_USER_FIELDS)
      .maybeSingle();
    if (created) {
      data = created as Row;
      break;
    }
    if (error?.code === '23505' && error?.constraint === 'room_ai_users_one_active_auto_responder_per_room') {
      throw new RequestError(409, 'Only one enabled AI user can automatically reply in this community. Keep other AI users mention-only.');
    }
    if (error?.code === '23505' && !requestedHandle) continue;
    if (error?.code === '23505') throw new RequestError(409, 'That AI handle is already used in this room.');
    throw new RequestError(500, 'Could not add the AI user.');
  }
  if (!data) throw new RequestError(409, 'Could not reserve a unique AI handle. Please try again.');
  await admin.from('rooms').update({ ai_user_enabled: true }).eq('id', roomId);
  await recordModeration(roomId, user.id, null, 'ai_user_added', {
    display_name: displayName,
    handle: data.handle,
    response_mode: data.response_mode,
  });
  return { ai_user: data };
}

async function updateAiUser(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  await requireManager(roomId, user);
  const aiUserId = requiredUuid(payload.aiUserId, 'AI user');
  const enabled = optionalBoolean(payload.enabled, 'AI user enabled');
  const responseMode = optionalAiResponseMode(payload.responseMode);
  const changes: Row = {};
  if (payload.model !== undefined) {
    changes.model = aiModelChoice(payload.model);
    changes.provider = changes.model === 'deterministic-v1' ? 'relay-rules' : 'openai';
  }
  if (enabled !== undefined) {
    changes.enabled = enabled;
    changes.disabled_at = enabled ? null : new Date().toISOString();
  }
  if (payload.displayName !== undefined) changes.display_name = normalizedText(payload.displayName, 'AI user name', 40);
  if (payload.handle !== undefined) {
    const handle = optionalAiHandle(payload.handle);
    if (!handle) throw new RequestError(400, 'AI handle is required.');
    changes.handle = handle;
  }
  if (responseMode !== undefined) changes.response_mode = responseMode;
  if (!Object.keys(changes).length) throw new RequestError(400, 'Choose an AI user setting to change.');
  const { data, error } = await admin
    .from('room_ai_users')
    .update(changes)
    .eq('id', aiUserId)
    .eq('room_id', roomId)
    .select(AI_USER_FIELDS)
    .maybeSingle();
  if (error?.code === '23505' && error?.constraint === 'room_ai_users_one_active_auto_responder_per_room') {
    throw new RequestError(409, 'Only one enabled AI user can automatically reply in this community. Keep other AI users mention-only.');
  }
  if (error?.code === '23505') throw new RequestError(409, 'That AI handle is already used in this room.');
  if (error || !data) throw new RequestError(404, 'That AI user could not be found.');
  await recordModeration(roomId, user.id, null,
    enabled === undefined ? 'ai_user_updated' : (enabled ? 'ai_user_enabled' : 'ai_user_disabled'),
    { ai_user_id: aiUserId, handle: data.handle, response_mode: data.response_mode });
  return { ai_user: data };
}

async function removeAiUser(user: User, payload: Payload) {
  const roomId = requiredUuid(payload.roomId, 'Room');
  await requireManager(roomId, user);
  const aiUserId = requiredUuid(payload.aiUserId, 'AI user');
  const { data, error } = await admin
    .from('room_ai_users')
    .update({ enabled: false, disabled_at: new Date().toISOString() })
    .eq('id', aiUserId)
    .eq('room_id', roomId)
    .select(AI_USER_FIELDS)
    .maybeSingle();
  if (error || !data) throw new RequestError(404, 'That AI user could not be found.');
  const { count, error: countError } = await admin
    .from('room_ai_users')
    .select('id', { count: 'exact', head: true })
    .eq('room_id', roomId)
    .eq('enabled', true);
  if (countError) throw new RequestError(500, 'Could not update AI users.');
  if ((count ?? 0) === 0) {
    const { error: roomError } = await admin.from('rooms').update({ ai_user_enabled: false }).eq('id', roomId);
    if (roomError) throw new RequestError(500, 'Could not update AI users.');
  }
  await recordModeration(roomId, user.id, null, 'ai_user_removed', { display_name: data.display_name, handle: data.handle });
  return { removed: true };
}

async function requirePlatformAccess(user: User) {
  const { data, error } = await admin.rpc('platform_access_status', { p_user_id: user.id });
  if (error || !data) throw new RequestError(503, 'Account safety checks are unavailable.');
  if (data.legacy_purge_in_progress) {
    throw new RequestError(403, 'This legacy Relay account is being permanently removed. Sign in with Google to create a new Relay account after removal finishes.');
  }
  if (data.archived_non_google_login) {
    throw new RequestError(403, 'This non-Google Relay account has been archived. Sign in with Google to use Relay.');
  }
  if (data.blocked) throw new RequestError(403, 'Your account is suspended or banned. Contact a platform administrator for review.');
}

function messageSpamSignals(body: string) {
  const links = body.match(/https?:\/\/[^\s<>]+|discord\.gg\/[^\s<>]+/gi) ?? [];
  const mentions = body.match(/@(everyone|here)\b|<@!?[a-z0-9-]+>|@[\p{L}\p{N}_-]+/giu) ?? [];
  return { link: links.length ? links[0].toLowerCase().replace(/[.,!?;)]+$/, '').slice(0, 128) : null, mentions: new Set(mentions.map(x => x.toLowerCase())).size + mentions.filter(x => /^@(everyone|here)$/i.test(x)).length };
}

async function checkSpam(user: User, kind: string, roomId: string | null = null, channelId: string | null = null, body = '') {
  const signal = messageSpamSignals(body);
  const linkKey = signal.link ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(signal.link))), byte => byte.toString(16).padStart(2, '0')).join('') : null;
  const { data, error } = await admin.rpc('check_platform_spam', {
    p_user_id: user.id, p_kind: kind, p_room_id: roomId, p_channel_id: channelId,
    p_link_key: linkKey, p_mentions: signal.mentions,
  });
  if (error || !data) throw new RequestError(503, 'Safety checks are unavailable. Please retry later.');
  if (!data.allowed) throw new RequestError(data.rate_limited ? 429 : 403, data.rate_limited
    ? 'Too many uploads. Please wait a minute.'
    : 'Sending is suspended for safety review. Contact a platform administrator.');
}

async function platformSafety(user: User, payload: Payload) {
  await requirePlatformAdmin(user);
  if (payload.operation === 'list') {
    const { data, error } = await admin.rpc('list_platform_suspensions', { p_actor_id: user.id });
    if (error) throw new RequestError(503, 'Could not load suspended accounts.');
    return { accounts: data ?? [] };
  }
  const target = await profileForFriendIdentifier(payload.identifier);
  if (!target) throw new RequestError(404, 'Account unavailable.');
  if (!['suspend', 'unsuspend', 'ban_email'].includes(String(payload.operation))) throw new RequestError(400, 'Choose a moderation action.');
  const { data, error } = await admin.rpc('moderate_platform_account', {
    p_actor_id: user.id, p_target_id: target.user_id, p_action: payload.operation, p_reason: optionalText(payload.reason, 240),
  });
  if (error || !data) throw new RequestError(403, 'Action not allowed. Owners and your own account are protected; permanent email bans cannot be unsuspended.');
  return { updated: true };
}

async function requireRegistered(user: User) {
  if (!isRegisteredUser(user)) {
    throw new RequestError(403, 'This browser session is no longer supported. Sign in with a registered Relay account.');
  }
}

function friendshipPair(left: string, right: string) {
  return left.toLowerCase() < right.toLowerCase()
    ? { user_low: left, user_high: right }
    : { user_low: right, user_high: left };
}

async function listFriends(user: User) {
  await requireRegistered(user);
  const { data: friendships, error } = await admin
    .from('friendships')
    .select('user_low, user_high, requested_by, status, created_at, responded_at')
    .or('user_low.eq.' + user.id + ',user_high.eq.' + user.id)
    .order('created_at', { ascending: false });
  if (error) throw new RequestError(500, 'Could not load friends.');

  const otherIds = Array.from(new Set((friendships ?? []).map((friendship: Row) => (
    friendship.user_low === user.id ? friendship.user_high : friendship.user_low
  ))));
  const { data: profiles, error: profileError } = otherIds.length
    ? await admin.from('profiles').select(PROFILE_FIELDS).in('user_id', otherIds)
    : { data: [], error: null };
  if (profileError) throw new RequestError(500, 'Could not load friends.');
  const profileById = new Map((profiles ?? []).map((profile: Row) => [profile.user_id, profile]));

  return {
    friends: (friendships ?? []).map((friendship: Row) => {
      const otherId = friendship.user_low === user.id ? friendship.user_high : friendship.user_low;
      const profile = profileById.get(otherId) ?? {};
      return {
        ...publicProfile(profile),
        status: friendship.status,
        direction: friendship.requested_by === user.id ? 'outgoing' : 'incoming',
        created_at: friendship.created_at,
        responded_at: friendship.responded_at,
      };
    }),
  };
}

async function requestFriend(user: User, payload: Payload) {
  await requireRegistered(user);
  // Older clients and profile actions still send uniqueId.
  const target = await profileForFriendIdentifier(payload.identifier ?? payload.uniqueId);
  if (!target || target.user_id === user.id) throw new RequestError(400, 'Choose another registered user.');
  const { data: targetUser, error: targetUserError } = await admin.auth.admin.getUserById(target.user_id);
  if (targetUserError || !targetUser.user || !isRegisteredUser(targetUser.user)) {
    throw new RequestError(400, 'Choose another registered user.');
  }

  const pair = friendshipPair(user.id, target.user_id);
  const { data: existing, error: existingError } = await admin
    .from('friendships')
    .select('requested_by, status')
    .eq('user_low', pair.user_low)
    .eq('user_high', pair.user_high)
    .maybeSingle();
  if (existingError) throw new RequestError(500, 'Could not send the friend request.');
  if (existing?.status === 'accepted') return { status: 'accepted', unique_id: target.unique_id };
  if (existing?.status === 'pending' && existing.requested_by !== user.id) {
    const { error } = await admin
      .from('friendships')
      .update({ status: 'accepted', responded_at: new Date().toISOString() })
      .eq('user_low', pair.user_low)
      .eq('user_high', pair.user_high);
    if (error) throw new RequestError(500, 'Could not accept the friend request.');
    return { status: 'accepted', unique_id: target.unique_id };
  }
  if (existing) return { status: 'pending', unique_id: target.unique_id };

  const { error } = await admin.from('friendships').insert({
    ...pair,
    requested_by: user.id,
    status: 'pending',
  });
  if (error) throw new RequestError(500, 'Could not send the friend request.');
  return { status: 'pending', unique_id: target.unique_id };
}

async function acceptFriend(user: User, payload: Payload) {
  await requireRegistered(user);
  const target = await profileForUniqueId(requiredUniqueId(payload.uniqueId));
  if (!target || target.user_id === user.id) throw new RequestError(400, 'That friend request could not be found.');
  const pair = friendshipPair(user.id, target.user_id);
  const { data, error } = await admin
    .from('friendships')
    .update({ status: 'accepted', responded_at: new Date().toISOString() })
    .eq('user_low', pair.user_low)
    .eq('user_high', pair.user_high)
    .eq('requested_by', target.user_id)
    .eq('status', 'pending')
    .select('status')
    .maybeSingle();
  if (error || !data) throw new RequestError(404, 'That friend request could not be found.');
  return { status: 'accepted', unique_id: target.unique_id };
}

async function removeFriend(user: User, payload: Payload) {
  await requireRegistered(user);
  const target = await profileForUniqueId(requiredUniqueId(payload.uniqueId));
  if (!target || target.user_id === user.id) throw new RequestError(404, 'That friendship could not be found.');
  const pair = friendshipPair(user.id, target.user_id);
  const { error } = await admin
    .from('friendships')
    .delete()
    .eq('user_low', pair.user_low)
    .eq('user_high', pair.user_high);
  if (error) throw new RequestError(500, 'Could not remove that friendship.');
  return { removed: true, unique_id: target.unique_id };
}

async function getProfile(user: User, payload: Payload) {
  const target = await profileForUniqueId(requiredUniqueId(payload.uniqueId));
  if (!target) throw new RequestError(404, 'That profile could not be found.');
  const { data: aliases, error } = await admin
    .from('profile_display_name_history')
    .select('display_name, changed_at')
    .eq('user_id', target.user_id)
    .order('changed_at', { ascending: false })
    .limit(12);
  if (error) throw new RequestError(500, 'Could not load that profile.');

  // Only return social relationships shared WITH the requesting member.
  // Never expose the target's complete friend list or private server list.
  const [ownFriends, targetFriends, ownRooms, targetRooms, presence] = await Promise.all([
    admin.from('friendships').select('user_low,user_high').eq('status','accepted').or('user_low.eq.'+user.id+',user_high.eq.'+user.id).limit(1000),
    admin.from('friendships').select('user_low,user_high').eq('status','accepted').or('user_low.eq.'+target.user_id+',user_high.eq.'+target.user_id).limit(1000),
    admin.from('room_members').select('room_id').eq('user_id',user.id).is('left_at',null).limit(1000),
    admin.from('room_members').select('room_id').eq('user_id',target.user_id).is('left_at',null).limit(1000),
    admin.rpc('get_member_presence',{p_unique_ids:[target.unique_id]}),
  ]);
  if ([ownFriends,targetFriends,ownRooms,targetRooms,presence].some(result=>result.error)) throw new RequestError(503,'Could not load profile connections.');
  const ownFriendIds = new Set((ownFriends.data ?? []).map((row: Row)=>row.user_low===user.id?row.user_high:row.user_low));
  const mutualFriendIds = (targetFriends.data ?? []).map((row: Row)=>row.user_low===target.user_id?row.user_high:row.user_low)
    .filter((id: string)=>ownFriendIds.has(id) && id!==user.id && id!==target.user_id).slice(0,100);
  const ownRoomIds = new Set((ownRooms.data ?? []).map((row: Row)=>row.room_id));
  const mutualRoomIds = (targetRooms.data ?? []).map((row: Row)=>row.room_id).filter((id:string)=>ownRoomIds.has(id)).slice(0,100);
  const [friends, servers] = await Promise.all([
    mutualFriendIds.length ? admin.from('profiles').select('unique_id,display_name').in('user_id',mutualFriendIds).is('deletion_requested_at',null).order('display_name') : {data:[],error:null},
    mutualRoomIds.length ? admin.from('rooms').select('id,name').in('id',mutualRoomIds).eq('room_kind','community').is('deleted_at',null).is('archived_at',null).order('name') : {data:[],error:null},
  ]);
  if(friends.error || servers.error) throw new RequestError(503,'Could not load mutual connections.');
  return {
    profile: {
      ...publicProfile(target),
      presence: presence.data?.[0]?.status ?? 'offline',
      mutual_friends: friends.data ?? [],
      mutual_servers: servers.data ?? [],
      profile_description: target.profile_description ?? '',
      social_links: target.social_links ?? [],
      aliases: (aliases ?? []).map((alias: Row) => ({
        display_name: alias.display_name,
        changed_at: alias.changed_at,
      })),
    },
  };
}

async function listExternalAppConnections(user: User) {
  await requireRegistered(user);
  const { data, error } = await admin.rpc('list_external_app_connections', {
    p_owner_id: user.id,
  });
  if (error) throw new RequestError(500, 'Could not load connected apps.');
  return { connections: Array.isArray(data) ? data : [] };
}

async function createExternalAppPairing(user: User, payload: Payload) {
  await requireRegistered(user);
  const roomId = requiredUuid(payload.roomId, 'Room');
  const channelId = requiredUuid(payload.channelId, 'Channel');
  const appName = normalizedText(payload.appName, 'App name', 48);
  const typingEnabled = optionalBoolean(payload.typingEnabled, 'Live typing') ?? true;

  await activeMembership(roomId, user.id);
  await ensureNotBanned(roomId, user.id);
  const room = await availableRoomById(roomId);
  requireCommunityRoom(room);
  const channel = await channelForRoom(room, channelId);
  if (channel.is_hidden) {
    throw new RequestError(400, 'Choose a visible community channel.');
  }

  // The code is returned once to the website, but only its digest reaches the
  // database. The durable app token is created later by relay-bridge and is
  // never stored in browser state.
  const pairingCode = opaqueSecret('relay-pair_', 24);
  const pairingHash = await sha256Hex(pairingCode);
  const { data, error } = await admin.rpc('create_external_app_pairing', {
    p_owner_id: user.id,
    p_room_id: roomId,
    p_channel_id: channelId,
    p_app_name: appName,
    p_typing_enabled: typingEnabled,
    p_pairing_hash: pairingHash,
  });
  if (error) throw new RequestError(400, 'Could not create the app pairing. Check the room and try again.');
  const connection = Array.isArray(data) ? data[0] : data;
  if (!connection) throw new RequestError(500, 'Could not create the app pairing.');
  return { connection, pairing_code: pairingCode };
}

async function setExternalAppConnectionTyping(user: User, payload: Payload) {
  await requireRegistered(user);
  const connectionId = requiredUuid(payload.connectionId, 'Connected app');
  const typingEnabled = requiredBoolean(payload.typingEnabled, 'Live typing');
  const { data, error } = await admin.rpc('set_external_app_connection_typing', {
    p_owner_id: user.id,
    p_connection_id: connectionId,
    p_typing_enabled: typingEnabled,
  });
  if (error) throw new RequestError(400, 'Could not update that connected app.');
  if (!data) throw new RequestError(404, 'That connected app is no longer available.');
  return { updated: true, typing_enabled: typingEnabled };
}

async function revokeExternalAppConnection(user: User, payload: Payload) {
  await requireRegistered(user);
  const connectionId = requiredUuid(payload.connectionId, 'Connected app');
  const { data, error } = await admin.rpc('revoke_external_app_connection', {
    p_owner_id: user.id,
    p_connection_id: connectionId,
  });
  if (error) throw new RequestError(400, 'Could not revoke that connected app.');
  if (!data) throw new RequestError(404, 'That connected app is no longer available.');
  return { revoked: true };
}

async function heartbeat(user: User, payload: Payload) {
  const clientSessionId = requiredUuid(payload.clientSessionId, 'Session');
  const timestamp = new Date().toISOString();
  const { error } = await admin
    .from('presence_heartbeats')
    .upsert(
      { user_id: user.id, client_session_id: clientSessionId, last_seen_at: timestamp },
      { onConflict: 'user_id,client_session_id' },
    );
  if (error) throw new RequestError(500, 'Could not update presence.');
  return { ok: true, at: timestamp };
}

async function memberPresence(user: User, payload: Payload) {
  const profile = await profileFor(user.id);
  if (payload.status !== undefined) {
    if (!['online','busy','dnd','offline'].includes(String(payload.status))) throw new RequestError(400, 'Choose a presence status.');
    const { error } = await admin.rpc('set_member_presence', { p_user_id: user.id, p_status: payload.status });
    if (error) throw new RequestError(503, 'Could not save your status.');
  }
  const ids = Array.isArray(payload.uniqueIds) ? payload.uniqueIds.filter(id => typeof id === 'string' && UNIQUE_ID_PATTERN.test(id)).slice(0,99) : [];
  const { data, error } = await admin.rpc('get_member_presence', { p_unique_ids: [profile.unique_id, ...ids] });
  if (error) throw new RequestError(503, 'Could not load presence.');
  return { members: data ?? [] };
}

async function findPerson(user: User, payload: Payload) {
  await requireRegistered(user);
  const profile = await profileForFriendIdentifier(payload.identifier);
  if (!profile || profile.user_id === user.id) return { person: null };
  return { person: { unique_id: profile.unique_id, display_name: profile.display_name } };
}

async function platformMetrics(user: User) {
  const role = await requirePlatformAdmin(user);

  const { data, error } = await admin.rpc('platform_metrics');
  if (error) throw new RequestError(500, 'Could not load platform metrics.');
  return { metrics: data, site_role: role };
}

async function serviceStatus() {
  const { data, error } = await admin.rpc('relay_service_status');
  if (error) throw new RequestError(500, 'Could not load Relay service status.');
  return { status: data ?? {} };
}

async function listPlatformAdmins(user: User) {
  const role = await requirePlatformAdmin(user);
  const { data: grants, error } = await admin
    .from('site_admins')
    .select('user_id, role, granted_at')
    .order('granted_at', { ascending: true });
  if (error) throw new RequestError(500, 'Could not load platform administrators.');
  const userIds = (grants ?? []).map((grant: Row) => grant.user_id);
  const { data: profiles, error: profileError } = userIds.length
    ? await admin.from('profiles').select('user_id, unique_id, display_name').in('user_id', userIds)
    : { data: [], error: null };
  if (profileError) throw new RequestError(500, 'Could not load platform administrators.');
  const profileById = new Map((profiles ?? []).map((profile: Row) => [profile.user_id, profile]));
  return {
    site_role: role,
    administrators: (grants ?? []).map((grant: Row) => {
      const profile = profileById.get(grant.user_id) ?? {};
      return {
        unique_id: profile.unique_id ?? null,
        display_name: profile.display_name ?? 'Unavailable account',
        role: grant.role,
        granted_at: grant.granted_at,
        is_self: grant.user_id === user.id,
      };
    }),
  };
}

function platformAccountStatus(profile: Row) {
  if (profile.deletion_requested_at) return 'deletion_pending';
  if (profile.non_google_login_archived_at || profile.non_google_login_purge_started_at) return 'retired';
  if (profile.suspended_at) return 'suspended';
  return 'active';
}

// This is intentionally a metadata directory, not a backdoor into private
// conversations. Site administrators can locate every community server,
// including private ones, and take a documented moderation action. Direct
// conversations and message bodies remain outside the platform directory.
async function listPlatformUsers(user: User, payload: Payload) {
  const role = await requirePlatformAdmin(user);
  const page = platformDirectoryPage(payload);
  const search = platformDirectorySearch(payload.query);
  const userFields = [
    'user_id', 'unique_id', 'display_name', 'account_kind', 'created_at', 'last_seen_at',
    'suspended_at', 'suspension_reason', 'deletion_requested_at',
    'non_google_login_archived_at', 'non_google_login_purge_started_at',
  ].join(', ');

  let query = admin
    .from('profiles')
    .select(userFields, { count: 'exact' })
    .order('created_at', { ascending: false })
    .order('user_id', { ascending: false })
    .range(page.from, page.to);

  if (search) {
    query = /^U-/i.test(search)
      ? query.ilike('unique_id', '%' + search.toUpperCase() + '%')
      : query.ilike('display_name', '%' + search + '%');
  }
  const { data: profiles, error, count } = await query;
  if (error) throw new RequestError(500, 'Could not load the account directory.');

  const userIds = (profiles ?? []).map((profile: Row) => profile.user_id);
  const { data: grants, error: grantError } = userIds.length
    ? await admin.from('site_admins').select('user_id, role').in('user_id', userIds)
    : { data: [], error: null };
  if (grantError) throw new RequestError(500, 'Could not load the account directory.');
  const roleByUserId = new Map((grants ?? []).map((grant: Row) => [grant.user_id, grant.role]));
  const users = (profiles ?? []).map((profile: Row) => ({
    unique_id: profile.unique_id,
    display_name: profile.display_name,
    account_kind: profile.account_kind === 'registered' ? 'registered' : 'retired',
    created_at: profile.created_at,
    last_seen_at: profile.last_seen_at,
    suspended_at: profile.suspended_at ?? null,
    suspension_reason: profile.suspension_reason ?? null,
    account_status: platformAccountStatus(profile),
    site_role: roleByUserId.get(profile.user_id) ?? null,
    is_self: profile.user_id === user.id,
  }));

  return {
    site_role: role,
    users,
    pagination: {
      page: page.page,
      page_size: page.limit,
      total: count ?? 0,
      has_next: page.from + users.length < (count ?? 0),
    },
  };
}

async function listPlatformRooms(user: User, payload: Payload) {
  const role = await requirePlatformAdmin(user);
  const page = platformDirectoryPage(payload);
  const search = platformDirectorySearch(payload.query);
  const includeClosed = optionalBoolean(payload.includeClosed, 'Include closed servers') ?? false;
  const roomFields = [
    'id', 'name', 'access_mode', 'created_at', 'updated_at', 'archived_at', 'deleted_at',
    'closed_at', 'closed_reason', 'closed_by',
  ].join(', ');

  let query = admin
    .from('rooms')
    .select(roomFields, { count: 'exact' })
    .eq('room_kind', 'community')
    .order('updated_at', { ascending: false })
    .order('id', { ascending: false })
    .range(page.from, page.to);
  if (!includeClosed) query = query.is('archived_at', null).is('deleted_at', null);
  if (search) query = query.ilike('name', '%' + search + '%');

  const { data: rooms, error, count } = await query;
  if (error) throw new RequestError(500, 'Could not load the server directory.');
  const roomIds = (rooms ?? []).map((room: Row) => room.id);
  const { data: memberships, error: membershipError } = roomIds.length
    ? await admin
      .from('room_members')
      .select('room_id, user_id, role')
      .in('room_id', roomIds)
      .is('left_at', null)
    : { data: [], error: null };
  if (membershipError) throw new RequestError(500, 'Could not load the server directory.');

  const memberCountByRoom = new Map<string, number>();
  const hostByRoom = new Map<string, string>();
  for (const membership of memberships ?? []) {
    memberCountByRoom.set(membership.room_id, (memberCountByRoom.get(membership.room_id) ?? 0) + 1);
    if (membership.role === 'owner') hostByRoom.set(membership.room_id, membership.user_id);
  }
  const hostIds = Array.from(new Set(hostByRoom.values()));
  const { data: hosts, error: hostError } = hostIds.length
    ? await admin.from('profiles').select('user_id, unique_id, display_name').in('user_id', hostIds)
    : { data: [], error: null };
  if (hostError) throw new RequestError(500, 'Could not load the server directory.');
  const hostProfileById = new Map((hosts ?? []).map((profile: Row) => [profile.user_id, profile]));
  const servers = (rooms ?? []).map((room: Row) => {
    const host = hostProfileById.get(hostByRoom.get(room.id) ?? '');
    const closed = Boolean(room.archived_at || room.deleted_at);
    return {
      id: room.id,
      name: room.name,
      access_mode: externalAccessMode(room.access_mode),
      member_count: memberCountByRoom.get(room.id) ?? 0,
      host_display_name: host?.display_name ?? 'Unavailable account',
      host_unique_id: host?.unique_id ?? null,
      created_at: room.created_at,
      updated_at: room.updated_at,
      closed_at: room.closed_at ?? room.deleted_at ?? room.archived_at ?? null,
      closed_reason: room.closed_reason ?? null,
      status: closed ? 'closed' : 'active',
    };
  });

  return {
    site_role: role,
    servers,
    pagination: {
      page: page.page,
      page_size: page.limit,
      total: count ?? 0,
      has_next: page.from + servers.length < (count ?? 0),
    },
  };
}

async function grantPlatformAdmin(user: User, payload: Payload) {
  await requirePlatformOwner(user);
  const target = await profileForUniqueId(requiredUniqueId(payload.uniqueId));
  if (!target || target.user_id === user.id) throw new RequestError(400, 'Choose another registered Relay account.');
  const { error } = await admin.rpc('grant_platform_admin', {
    p_actor_id: user.id,
    p_target_user_id: target.user_id,
  });
  if (error) throw new RequestError(400, 'Could not assign that administrator.');
  return { assigned: true, unique_id: target.unique_id };
}

async function revokePlatformAdmin(user: User, payload: Payload) {
  await requirePlatformOwner(user);
  const target = await profileForUniqueId(requiredUniqueId(payload.uniqueId));
  if (!target) throw new RequestError(404, 'That administrator could not be found.');
  const { data, error } = await admin.rpc('revoke_platform_admin', {
    p_actor_id: user.id,
    p_target_user_id: target.user_id,
  });
  if (error) throw new RequestError(400, 'Could not remove that administrator.');
  if (!data) throw new RequestError(404, 'That administrator could not be found.');
  return { removed: true, unique_id: target.unique_id };
}

async function closeRoomAsPlatformAdmin(user: User, payload: Payload) {
  const role = await requirePlatformAdmin(user);
  const roomId = requiredUuid(payload.roomId, 'Room');
  const reason = optionalText(payload.reason, 240);
  const { data, error } = await admin.rpc('close_room_by_platform_admin', {
    p_actor_id: user.id,
    p_room_id: roomId,
    p_reason: reason,
  });
  if (error) throw new RequestError(400, 'Could not close that room.');
  if (!data) throw new RequestError(404, 'That room is no longer available.');
  return { closed: true, site_role: role };
}

const IMAGE_BUCKET = 'relay-images';

async function imageTarget(user: User, payload: Payload, writing: boolean) {
  if (payload.kind === 'profile') {
    const profile = writing ? await profileFor(user.id) : await profileForUniqueId(requiredUniqueId(payload.uniqueId));
    if (!profile) throw new RequestError(404, 'Profile unavailable.');
    return 'profiles/' + profile.user_id + '/avatar.webp';
  }
  if (payload.kind !== 'server') throw new RequestError(400, 'Choose a profile or server image.');
  const roomId = requiredUuid(payload.roomId, 'Room');
  if (writing) await requireManager(roomId, user);
  else await activeMembership(roomId, user.id);
  await ensureNotBanned(roomId, user.id);
  const room = await availableRoomById(roomId);
  requireCommunityRoom(room);
  return 'servers/' + roomId + '/icon.webp';
}

function decodedImage(value: unknown) {
  if (typeof value !== 'string' || value.length > 140000) throw new RequestError(400, 'Image must be under 100 KB.');
  let binary: string;
  try { binary = atob(value); } catch { throw new RequestError(400, 'Invalid image.'); }
  if (binary.length < 16 || binary.length > 102400 || binary.slice(0, 4) !== 'RIFF' || binary.slice(8, 12) !== 'WEBP') {
    throw new RequestError(400, 'Use a WebP image under 100 KB.');
  }
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function readImage(user: User, payload: Payload) {
  const path = await imageTarget(user, payload, false);
  const { data } = await admin.storage.from(IMAGE_BUCKET).createSignedUrl(path, 60);
  return { url: data?.signedUrl ?? null };
}

async function uploadImage(user: User, payload: Payload) {
  await checkSpam(user, 'image');
  if (payload.kind === 'profile') await checkSpam(user, 'profile_change');
  const path = await imageTarget(user, payload, true);
  const bytes = decodedImage(payload.image);
  // Private bucket: all access is mediated by the authenticated API.
  const { data: bucket } = await admin.storage.getBucket(IMAGE_BUCKET);
  if (!bucket) {
    const { error } = await admin.storage.createBucket(IMAGE_BUCKET, {
      public: false, fileSizeLimit: 102400, allowedMimeTypes: ['image/webp'],
    });
    if (error && !(await admin.storage.getBucket(IMAGE_BUCKET)).data) throw new RequestError(500, 'Image storage is unavailable.');
  }
  const { error } = await admin.storage.from(IMAGE_BUCKET).upload(path, bytes, {
    contentType: 'image/webp', upsert: true, cacheControl: '0',
  });
  if (error) throw new RequestError(500, 'Could not save image.');
  return { saved: true };
}

async function removeImage(user: User, payload: Payload) {
  const path = await imageTarget(user, payload, true);
  const { error } = await admin.storage.from(IMAGE_BUCKET).remove([path]);
  if (error) throw new RequestError(500, 'Could not remove image.');
  return { removed: true };
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: responseHeaders(request) });
  }
  if (request.method !== 'POST') {
    return json(request, { error: 'Use POST for this endpoint.' }, 405);
  }

  let action = 'unknown';
  try {
    const payload = await request.json() as Payload;
    action = typeof payload.action === 'string' ? payload.action : 'unknown';
    const user = await requireUser(request);
    await requireRegistered(user);
    // Auth still establishes identity so owner/admin/QA accounts can enter.
    // Maintenance never trusts an identity or role supplied in the payload.
    if (action === 'maintenance_status') {
      await requirePlatformAccess(user);
      await requireAccountNotPendingDeletion(user);
      return json(request, await maintenanceStatus(user.id));
    }
    const maintenance = await maintenanceStatus(user.id);
    if (maintenance.active && !maintenance.can_access) {
      return json(request, { error: maintenance.notice, code: 'RELAY_MAINTENANCE', maintenance }, 503);
    }
    const deletionStatusAction = action === 'account_deletion_status';
    const deletionStartAction = action === 'begin_account_deletion';
    if (!deletionStatusAction && !deletionStartAction) {
      await requirePlatformAccess(user);
      await requireAccountNotPendingDeletion(user);
      await touchActivity(user);
    }

    switch (action) {
      case 'legacy_non_google_purge_status': return json(request, await legacyNonGooglePurgeStatus(user));
      case 'purge_legacy_non_google_accounts': return json(request, await purgeLegacyNonGoogleAccounts(user, payload));
      case 'maintenance_control': return json(request, await manageMaintenance(user, payload));
      case 'platform_safety': return json(request, await platformSafety(user, payload));
      case 'delete_channel': return json(request, await deleteChannel(user, payload));
      case 'read_image': return json(request, await readImage(user, payload));
      case 'upload_image': return json(request, await uploadImage(user, payload));
      case 'remove_image': return json(request, await removeImage(user, payload));
      case 'account_deletion_status':
        return json(request, await accountDeletionStatus(user));
      case 'begin_account_deletion':
        return json(request, await beginAccountDeletion(user));
      case 'bootstrap':
        return json(request, await listRooms(user));
      case 'service_status':
        return json(request, await serviceStatus());
      case 'heartbeat':
        return json(request, await heartbeat(user, payload));
      case 'list_public_rooms':
        return json(request, await listPublicRooms(user, payload));
      case 'create_room':
        return json(request, { room: await createRoom(user, payload) }, 201);
      case 'update_room':
        return json(request, { room: await updateRoom(user, payload) });
      case 'join_room':
        return json(request, { room: await joinRoom(user, payload) });
      case 'create_direct':
        return json(request, await createDirectConversation(user, payload), 201);
      case 'list_channels':
        return json(request, await listChannels(user, payload));
      case 'create_channel':
        return json(request, await createChannel(user, payload), 201);
      case 'update_channel':
        return json(request, await updateChannel(user, payload));
      case 'restore_channel':
        return json(request, await restoreChannel(user, payload));
      case 'archive_channel':
        return json(request, await archiveChannel(user, payload));
      case 'list_messages':
        return json(request, await listMessages(user, payload));
      case 'list_inbox':
        return json(request, await listInbox(user));
      case 'mark_room_read':
        return json(request, await markRoomRead(user, payload));
      case 'send_message':
        return json(request, await sendMessage(user, payload), 201);
      case 'edit_message':
        return json(request, await editMessage(user, payload));
      case 'set_message_reaction':
        return json(request, await setMessageReaction(user, payload));
      case 'delete_message':
        return json(request, await deleteMessage(user, payload));
      case 'update_profile':
        return json(request, await updateProfile(user, payload));
      case 'list_room_members':
        return json(request, await listRoomMembers(user, payload));
      case 'set_member_role':
        return json(request, await setMemberRole(user, payload));
      case 'transfer_host':
        return json(request, await transferHost(user, payload));
      case 'remove_member':
        return json(request, await removeMember(user, payload));
      case 'ban_member':
        return json(request, await banMember(user, payload));
      case 'unban_member':
        return json(request, await unbanMember(user, payload));
      case 'list_room_bans':
        return json(request, await listRoomBans(user, payload));
      case 'list_room_moderation_events':
        return json(request, await listRoomModerationEvents(user, payload));
      case 'leave_room':
        return json(request, await leaveRoom(user, payload));
      case 'delete_room':
        return json(request, await deleteRoom(user, payload));
      case 'list_ai_users':
        return json(request, await listAiUsers(user, payload));
      case 'add_ai_user':
        return json(request, await addAiUser(user, payload), 201);
      case 'update_ai_user':
        return json(request, await updateAiUser(user, payload));
      case 'remove_ai_user':
        return json(request, await removeAiUser(user, payload));
      case 'list_friends':
        return json(request, await listFriends(user));
      case 'find_person':
        return json(request, await findPerson(user, payload));
      case 'member_presence':
        return json(request, await memberPresence(user, payload));
      case 'request_friend':
        return json(request, await requestFriend(user, payload));
      case 'accept_friend':
        return json(request, await acceptFriend(user, payload));
      case 'remove_friend':
        return json(request, await removeFriend(user, payload));
      case 'get_profile':
        return json(request, await getProfile(user, payload));
      case 'list_external_app_connections':
        return json(request, await listExternalAppConnections(user));
      case 'create_external_app_pairing':
        return json(request, await createExternalAppPairing(user, payload), 201);
      case 'set_external_app_connection_typing':
        return json(request, await setExternalAppConnectionTyping(user, payload));
      case 'revoke_external_app_connection':
        return json(request, await revokeExternalAppConnection(user, payload));
      case 'platform_metrics':
        return json(request, await platformMetrics(user));
      case 'list_platform_users':
        return json(request, await listPlatformUsers(user, payload));
      case 'list_platform_rooms':
        return json(request, await listPlatformRooms(user, payload));
      case 'list_platform_admins':
        return json(request, await listPlatformAdmins(user));
      case 'grant_platform_admin':
        return json(request, await grantPlatformAdmin(user, payload));
      case 'revoke_platform_admin':
        return json(request, await revokePlatformAdmin(user, payload));
      case 'close_room_as_platform_admin':
        return json(request, await closeRoomAsPlatformAdmin(user, payload));
      default:
        throw new RequestError(400, 'That chat action is not supported.');
    }
  } catch (error) {
    const requestError = error instanceof RequestError
      ? error
      : new RequestError(500, 'The chat service could not complete that request.');
    if (requestError.status >= 500) console.error('chat-api action failed', action);
    return json(request, { error: requestError.message }, requestError.status);
  }
});
