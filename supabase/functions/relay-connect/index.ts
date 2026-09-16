import { createClient } from 'npm:@supabase/supabase-js@2.95.0';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PAIRING_CODE_PATTERN = /^relay-connect-pair_[A-Za-z0-9_-]{24,96}$/;
const APP_TOKEN_PATTERN = /^relay-connect_[A-Za-z0-9_-]{32,128}$/;
const EXTERNAL_CHANNEL_PATTERN = /^rch_[0-9a-f]{32}$/i;
const EXTERNAL_MESSAGE_PATTERN = /^rcm_[0-9a-f]{32}$/i;
const SCOPES = new Set(['status', 'context', 'history', 'messages', 'members', 'typing', 'live_drafts']);

type Payload = Record<string, unknown>;
type Row = Record<string, unknown>;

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

function allowedOrigin(origin: string | null) {
  if (!origin) return null;
  if (
    origin === 'http://127.0.0.1:8000'
    || origin === 'http://localhost:8000'
    || origin === 'http://127.0.0.1:4173'
    || origin === 'http://localhost:4173'
    || origin === 'https://online-chat.vercel.app'
    || origin === 'https://online-chat-green.vercel.app'
    || origin === 'https://online-chat-chang4ohs-projects.vercel.app'
    || origin === 'https://autonomycodelabs.com'
    || origin === 'https://www.autonomycodelabs.com'
  ) return origin;
  if (/^https:\/\/online-chat-[a-z0-9-]+\.vercel\.app$/i.test(origin)) return origin;
  if (/^https:\/\/online-chat-[a-z0-9-]+-chang4ohs-projects\.vercel\.app$/i.test(origin)) return origin;
  return null;
}

function responseHeaders(request: Request, extra: HeadersInit = {}) {
  const headers = new Headers(extra);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  headers.set('Vary', 'Origin');
  const origin = allowedOrigin(request.headers.get('origin'));
  if (origin) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Headers', 'authorization, content-type, apikey');
    headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  }
  return headers;
}

function json(request: Request, payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: responseHeaders(request) });
}

function bearerToken(request: Request) {
  const match = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization') ?? '');
  return match?.[1]?.trim() ?? '';
}

function uuidValue(value: unknown, label: string) {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw new RequestError(400, 'A valid ' + label + ' is required.');
  }
  return value;
}

function requiredText(value: unknown, label: string, maximum: number) {
  const text = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (!text || text.length > maximum) {
    throw new RequestError(400, label + ' must be between 1 and ' + maximum + ' characters.');
  }
  return text;
}

function externalChannelId(value: unknown) {
  const id = typeof value === 'string' ? value.trim() : '';
  if (!EXTERNAL_CHANNEL_PATTERN.test(id)) {
    throw new RequestError(400, 'A valid connected-app channel ID is required.');
  }
  return id;
}

function optionalTimestamp(value: unknown, label: string, required = false) {
  if (value === undefined || value === null || value === '') {
    if (required) throw new RequestError(400, label + ' is required.');
    return null;
  }
  if (typeof value !== 'string') throw new RequestError(400, label + ' must be an ISO timestamp.');
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new RequestError(400, label + ' must be an ISO timestamp.');
  return parsed.toISOString();
}

function messageCursor(value: unknown, label: string, required = false) {
  if (value === undefined || value === null || value === '') {
    if (required) throw new RequestError(400, label + ' is required.');
    return null;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new RequestError(400, label + ' must be a Relay message cursor.');
  }
  const cursor = value as Payload;
  const timestamp = optionalTimestamp(cursor.timestamp ?? cursor.created_at ?? cursor.occurred_at, label + '.timestamp', true);
  const messageId = typeof (cursor.messageId ?? cursor.message_id) === 'string'
    ? String(cursor.messageId ?? cursor.message_id).trim()
    : '';
  if (!EXTERNAL_MESSAGE_PATTERN.test(messageId)) {
    throw new RequestError(400, label + '.messageId must be a Relay message ID.');
  }
  return { timestamp, messageId };
}

function boundedInteger(value: unknown, fallback: number, maximum: number, label: string) {
  if (value === undefined || value === null || value === '') return fallback;
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(number) || number < 1 || number > maximum) {
    throw new RequestError(400, label + ' must be a whole number from 1 to ' + maximum + '.');
  }
  return number;
}

function cursorValue(value: unknown) {
  if (value === undefined || value === null || value === '') return 0;
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isSafeInteger(number) || number < 0) {
    throw new RequestError(400, 'afterCursor must be a non-negative cursor.');
  }
  return number;
}

function requestedScopes(value: unknown) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 7) {
    throw new RequestError(400, 'Choose one or more Connected App permissions.');
  }
  const scopes = value.map((entry) => typeof entry === 'string' ? entry.trim() : '');
  if (scopes.some((scope) => !SCOPES.has(scope)) || new Set(scopes).size !== scopes.length) {
    throw new RequestError(400, 'The requested Connected App permissions are invalid.');
  }
  if (scopes.includes('live_drafts') && !scopes.includes('typing')) {
    throw new RequestError(400, 'Live drafts require typing access.');
  }
  return scopes;
}

function requestedChannelIds(value: unknown) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 25) {
    throw new RequestError(400, 'Choose one to 25 community channels.');
  }
  const ids = value.map((entry) => uuidValue(entry, 'channel'));
  if (new Set(ids).size !== ids.length) throw new RequestError(400, 'Choose each channel only once.');
  return ids;
}

function opaqueSecret(prefix: string, byteLength: number) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return prefix + btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function isRegisteredAuthUser(user: {
  is_anonymous?: boolean;
  app_metadata?: { provider?: unknown };
} | null | undefined) {
  return Boolean(user) && user.is_anonymous !== true && user.app_metadata?.provider !== 'anonymous';
}

async function requireSignedUser(request: Request) {
  const token = bearerToken(request);
  if (!token) throw new RequestError(401, 'Sign in is required.');
  const { data, error } = await admin.auth.getUser(token);
  if (error || !isRegisteredAuthUser(data.user) || !UUID_PATTERN.test(data.user.id)) {
    throw new RequestError(401, 'Your Relay sign-in session is no longer valid.');
  }
  return data.user;
}

async function resolveExternalToken(request: Request) {
  const token = bearerToken(request);
  if (!APP_TOKEN_PATTERN.test(token)) throw new RequestError(401, 'The Connected App token is invalid or revoked.');
  return sha256Hex(token);
}

async function rpc(name: string, params: Payload) {
  const { data, error } = await admin.rpc(name, params);
  if (error) {
    console.error('relay-connect RPC failed', name);
    throw new RequestError(503, 'Relay Connect is temporarily unavailable.');
  }
  return data;
}

async function publishAppTyping(row: Row, typing: boolean) {
  const roomId = typeof row.room_id === 'string' ? row.room_id : '';
  const channelId = typeof row.channel_id === 'string' ? row.channel_id : '';
  const actorId = typeof row.actor_external_id === 'string' ? row.actor_external_id : '';
  const appName = typeof row.app_name === 'string' ? row.app_name : '';
  if (!UUID_PATTERN.test(roomId) || !UUID_PATTERN.test(channelId) || !actorId || !appName) return false;

  const response = await fetch(
    SUPABASE_URL + '/realtime/v1/api/broadcast/' + encodeURIComponent('relay:room:' + roomId + ':typing') + '/events/typing?private=true',
    {
      method: 'POST',
      headers: {
        apikey: SERVICE_KEY,
        authorization: 'Bearer ' + SERVICE_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        v: 2,
        actor_type: 'connected_app',
        actor_id: actorId,
        display_name: appName,
        channel_id: channelId,
        typing,
      }),
    },
  );
  if (!response.ok) {
    console.error('relay-connect Realtime app-typing broadcast failed', response.status);
    return false;
  }
  return true;
}

async function createInstallation(request: Request, payload: Payload) {
  const user = await requireSignedUser(request);
  const roomId = uuidValue(payload.roomId, 'community ID');
  const appName = requiredText(payload.appName, 'App name', 80);
  const accessMode = payload.accessMode === 'community' ? 'community'
    : payload.accessMode === 'channels' ? 'channels'
      : null;
  if (!accessMode) throw new RequestError(400, 'Choose a community or selected-channel connection.');
  const channelIds = accessMode === 'channels' ? requestedChannelIds(payload.channelIds) : [];
  const scopes = requestedScopes(payload.scopes);
  const pairingCode = opaqueSecret('relay-connect-pair_', 24);
  const pairingHash = await sha256Hex(pairingCode);
  const data = await rpc('create_relay_connect_installation', {
    p_actor_id: user.id,
    p_room_id: roomId,
    p_app_name: appName,
    p_access_mode: accessMode,
    p_channel_ids: channelIds,
    p_scopes: scopes,
    p_pairing_hash: pairingHash,
  });
  const installation = Array.isArray(data) ? data[0] : data;
  if (!installation || typeof installation !== 'object') throw new RequestError(503, 'Relay could not create the pairing.');
  return { installation, pairing_code: pairingCode };
}

async function listInstallations(request: Request, payload: Payload) {
  const user = await requireSignedUser(request);
  const roomId = uuidValue(payload.roomId, 'community ID');
  const data = await rpc('list_relay_connect_installations', { p_actor_id: user.id, p_room_id: roomId });
  return { installations: Array.isArray(data) ? data : [] };
}

async function revokeInstallation(request: Request, payload: Payload) {
  const user = await requireSignedUser(request);
  const installationId = uuidValue(payload.installationId, 'Connected App ID');
  const data = await rpc('revoke_relay_connect_installation', {
    p_actor_id: user.id,
    p_installation_id: installationId,
  });
  if (!data) throw new RequestError(404, 'That Connected App is no longer available.');
  return { revoked: true };
}

async function pair(request: Request, payload: Payload) {
  const pairingCode = typeof payload.pairingCode === 'string' ? payload.pairingCode.trim() : '';
  if (!PAIRING_CODE_PATTERN.test(pairingCode)) throw new RequestError(401, 'The pairing code is invalid or expired.');
  const token = opaqueSecret('relay-connect_', 32);
  const data = await rpc('exchange_relay_connect_pairing', {
    p_pairing_hash: await sha256Hex(pairingCode),
    p_token_hash: await sha256Hex(token),
  });
  const connection = Array.isArray(data) ? data[0] : data;
  if (!connection || typeof connection !== 'object') throw new RequestError(401, 'The pairing code is invalid or expired.');
  return { token, connection };
}

async function status(request: Request) {
  const data = await rpc('relay_connect_read_status', { p_token_hash: await resolveExternalToken(request) });
  if (!data) throw new RequestError(401, 'The Connected App token is invalid or revoked.');
  return data;
}

async function context(request: Request) {
  const data = await rpc('relay_connect_read_context', { p_token_hash: await resolveExternalToken(request) });
  if (!data) throw new RequestError(401, 'The Connected App token is invalid or revoked.');
  return data;
}

async function history(request: Request, payload: Payload) {
  const before = messageCursor(payload.before, 'before');
  const data = await rpc('relay_connect_read_history', {
    p_token_hash: await resolveExternalToken(request),
    p_channel_external_id: externalChannelId(payload.channelId),
    p_before: before?.timestamp ?? null,
    p_before_message_external_id: before?.messageId ?? null,
    p_limit: boundedInteger(payload.limit, 50, 100, 'limit'),
  });
  if (!data) throw new RequestError(401, 'The Connected App token is invalid, revoked, or out of scope.');
  return data;
}

async function messages(request: Request, payload: Payload) {
  const after = messageCursor(payload.after, 'after');
  const data = await rpc('relay_connect_read_messages', {
    p_token_hash: await resolveExternalToken(request),
    p_channel_external_id: externalChannelId(payload.channelId),
    p_after: after?.timestamp ?? null,
    p_after_message_external_id: after?.messageId ?? null,
    p_limit: boundedInteger(payload.limit, 50, 100, 'limit'),
  });
  if (!data) throw new RequestError(401, 'The Connected App token is invalid, revoked, or out of scope.');
  return data;
}

async function members(request: Request) {
  const data = await rpc('relay_connect_read_members', { p_token_hash: await resolveExternalToken(request) });
  if (!data) throw new RequestError(401, 'The Connected App token is invalid or revoked.');
  return data;
}

async function events(request: Request, payload: Payload) {
  const data = await rpc('relay_connect_read_events', {
    p_token_hash: await resolveExternalToken(request),
    p_after_cursor: cursorValue(payload.afterCursor),
    p_limit: boundedInteger(payload.limit, 50, 100, 'limit'),
  });
  if (!data) throw new RequestError(401, 'The Connected App token is invalid, revoked, or lacks typing access.');
  return data;
}

async function appTyping(request: Request, payload: Payload) {
  if (typeof payload.typing !== 'boolean') throw new RequestError(400, 'typing must be true or false.');
  const draft = typeof payload.draft === 'string' ? payload.draft.trim().replace(/\s+/g, ' ').slice(0, 240) : null;
  const data = await rpc('relay_connect_claim_app_typing', {
    p_token_hash: await resolveExternalToken(request),
    p_channel_external_id: externalChannelId(payload.channelId),
    p_typing: payload.typing,
    p_draft_text: payload.typing ? draft : null,
  });
  const claim = Array.isArray(data) ? data[0] : data;
  if (!claim || typeof claim !== 'object') throw new RequestError(401, 'The Connected App token is invalid, revoked, or out of scope.');
  const row = claim as Row;
  if (row.accepted !== true) return { emitted: false, retry_after_ms: 250 };
  const broadcast = await publishAppTyping(row, payload.typing);
  if (!broadcast) throw new RequestError(502, 'Relay could not deliver live typing right now.');
  return { emitted: true };
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: responseHeaders(request) });
  if (request.method !== 'POST') return json(request, { error: 'Use POST for this endpoint.' }, 405);

  try {
    const parsed = await request.json();
    const maintenance = await rpc('relay_maintenance_control', {});
    if (maintenance.active) throw new RequestError(503, 'Plugins are paused while Relay is undergoing maintenance.');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new RequestError(400, 'A JSON object is required.');
    const payload = parsed as Payload;
    const action = typeof payload.action === 'string' ? payload.action : '';
    const result = action === 'create_installation' ? await createInstallation(request, payload)
      : action === 'list_installations' ? await listInstallations(request, payload)
        : action === 'revoke_installation' ? await revokeInstallation(request, payload)
          : action === 'pair' ? await pair(request, payload)
            : action === 'status' ? await status(request)
              : action === 'context' ? await context(request)
                : action === 'history' ? await history(request, payload)
                  : action === 'messages' ? await messages(request, payload)
                    : action === 'members' ? await members(request)
                      : action === 'events' ? await events(request, payload)
                        : action === 'typing' ? await appTyping(request, payload)
                          : (() => { throw new RequestError(400, 'That Relay Connect action is not supported.'); })();
    return json(request, result, action === 'create_installation' || action === 'pair' ? 201 : 200);
  } catch (error) {
    if (error instanceof RequestError) return json(request, { error: error.message }, error.status);
    console.error('relay-connect request failed');
    return json(request, { error: 'Relay Connect is temporarily unavailable.' }, 500);
  }
});
