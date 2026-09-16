import { createClient } from 'npm:@supabase/supabase-js@2.95.0';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const PAIRING_CODE_PATTERN = /^relay-pair_[A-Za-z0-9_-]{24,64}$/;
const APP_TOKEN_PATTERN = /^relay-app_[A-Za-z0-9_-]{32,96}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

if (!SUPABASE_URL || !SERVICE_KEY) {
  throw new Error('Missing Supabase Edge Function environment configuration.');
}

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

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

function bearerToken(request: Request) {
    const match = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization') ?? '');
    return match?.[1]?.trim() ?? '';
}

function uuidValue(value: unknown) {
  return typeof value === 'string' && UUID_PATTERN.test(value) ? value : '';
}

function isRegisteredAuthUser(user: {
  is_anonymous?: boolean;
  app_metadata?: { provider?: unknown };
} | null | undefined) {
  return Boolean(user)
    && user.is_anonymous !== true
    && user.app_metadata?.provider !== 'anonymous';
}

function textPreview(value: unknown) {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ').slice(0, 240);
}

async function publishTyping(
  row: Record<string, unknown>,
  typing: boolean,
  actorType: 'external' | 'member',
  chatDraft = '',
) {
  const roomId = typeof row.room_id === 'string' ? row.room_id : '';
  const channelId = typeof row.channel_id === 'string' ? row.channel_id : '';
  const uniqueId = typeof row.sender_unique_id === 'string' ? row.sender_unique_id : '';
  if (!roomId || !channelId || !uniqueId) return false;

  let eventPayload: Record<string, unknown>;
  if (actorType === 'external') {
    const appName = typeof row.app_name === 'string' ? row.app_name : '';
    if (!appName) return false;
    // Keep the existing opaque-app broadcast format for paired desktop apps.
    eventPayload = {
      v: 1,
      source: 'external',
      source_app_name: appName,
      channel_id: channelId,
      sender_unique_id: uniqueId,
      typing,
    };
  } else {
    const actorId = typeof row.actor_id === 'string' ? row.actor_id : '';
    const displayName = typeof row.display_name === 'string' ? row.display_name : '';
    if (!UUID_PATTERN.test(actorId) || !displayName) return false;
    // All identity fields come from claim_member_typing, never the request.
    eventPayload = {
      v: 3,
      actor_type: 'member',
      preview: typing ? chatDraft : '',
      actor_id: actorId,
      sender_unique_id: uniqueId,
      display_name: displayName,
      channel_id: channelId,
      typing,
    };
  }
  // REST Broadcast forwards the event to the already-authorized private
  // WebSocket subscribers. Chat drafts require the sender's explicit opt-in;
  // Connected Apps receive their separately scoped short-lived event. The actor
  // identity and room/channel scope are derived from a server-side claim.
  const topic = 'relay:room:' + roomId + ':typing';
  const response = await fetch(
    SUPABASE_URL
      + '/realtime/v1/api/broadcast/'
      + encodeURIComponent(topic)
      + '/events/typing?private=true',
    {
      method: 'POST',
      headers: {
        apikey: SERVICE_KEY,
        authorization: 'Bearer ' + SERVICE_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(eventPayload),
    },
  );
  if (!response.ok) {
    // Do not log credential material or the private preview.
    console.error('relay-bridge Realtime broadcast failed', response.status);
    return false;
  }
  return true;
}

// Relay Connect v2 keeps a separate, short-lived polling state for explicitly
// approved apps. This secondary delivery never affects the ordinary Relay
// typing indicator: a temporary Connected Apps failure must not interrupt it.
async function publishRelayConnectMemberEvent(
  row: Record<string, unknown>,
  typing: boolean,
  draft: string,
) {
  const memberId = typeof row.actor_id === 'string' ? row.actor_id : '';
  const roomId = typeof row.room_id === 'string' ? row.room_id : '';
  const channelId = typeof row.channel_id === 'string' ? row.channel_id : '';
  if (!UUID_PATTERN.test(memberId) || !UUID_PATTERN.test(roomId) || !UUID_PATTERN.test(channelId)) return;
  const { error } = await admin.rpc('relay_connect_publish_member_typing', {
    p_member_id: memberId,
    p_room_id: roomId,
    p_channel_id: channelId,
    p_typing: typing,
    p_draft_text: typing ? draft : null,
  });
  if (error) {
    // Do not include the draft, token, identity, or database error in logs.
    console.error('relay-bridge Connected Apps typing delivery failed');
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: responseHeaders(request) });
  }
  if (request.method !== 'POST') {
    return json(request, { error: 'Use POST for this endpoint.' }, 405);
  }

  let payload: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return json(request, { error: 'A JSON object is required.' }, 400);
    }
    payload = parsed as Record<string, unknown>;
  } catch {
    return json(request, { error: 'A valid JSON body is required.' }, 400);
  }

  const action = typeof payload.action === 'string' ? payload.action : '';
  const maintenance = await admin.rpc('relay_maintenance_control');
  if (maintenance.error || !maintenance.data || maintenance.data.active) {
    return json(request, { error: 'Typing and Plugins are paused while Relay is undergoing maintenance.', code: 'RELAY_MAINTENANCE' }, 503);
  }
  if (action === 'pair') {
    const pairingCode = typeof payload.pairingCode === 'string' ? payload.pairingCode.trim() : '';
    if (!PAIRING_CODE_PATTERN.test(pairingCode)) {
      return json(request, { error: 'The pairing code is invalid or expired.' }, 401);
    }

    const token = opaqueSecret('relay-app_', 32);
    const [pairingHash, tokenHash] = await Promise.all([
      sha256Hex(pairingCode),
      sha256Hex(token),
    ]);
    const { data, error } = await admin.rpc('exchange_external_app_pairing', {
      p_pairing_hash: pairingHash,
      p_token_hash: tokenHash,
    });
    const connection = Array.isArray(data) ? data[0] : data;
    if (error || !connection || typeof connection !== 'object') {
      // The response intentionally does not distinguish invalid, expired,
      // consumed, or revoked codes.
      if (error) console.error('relay-bridge pairing exchange failed');
      return json(request, { error: 'The pairing code is invalid or expired.' }, 401);
    }

    const row = connection as Record<string, unknown>;
    return json(request, {
      token,
      connection: {
        id: row.connection_id ?? null,
        room_id: row.room_id ?? null,
        channel_id: row.channel_id ?? null,
        app_name: row.app_name ?? null,
        typing_enabled: row.typing_enabled === true,
      },
    }, 201);
  }

  if (action === 'member_typing') {
    const token = bearerToken(request);
    if (!token) {
      return json(request, { error: 'Sign in is required to publish live typing.' }, 401);
    }
    if (typeof payload.typing !== 'boolean') {
      return json(request, { error: 'typing must be true or false.' }, 400);
    }

    const roomId = uuidValue(payload.roomId);
    const channelId = uuidValue(payload.channelId);
    if (!roomId || !channelId) {
      return json(request, { error: 'A valid room and channel are required.' }, 400);
    }

    // Do not trust a body-supplied member or display identity. getUser validates
    // the bearer JWT with Supabase Auth, and the RPC re-checks active membership.
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    const user = authData.user;
    if (authError || !isRegisteredAuthUser(user) || !uuidValue(user.id)) {
      return json(request, { error: 'Your Relay sign-in session is no longer valid.' }, 401);
    }

    const { data, error } = await admin.rpc('claim_member_typing', {
      p_member_id: user.id,
      p_room_id: roomId,
      p_channel_id: channelId,
    });
    const claim = Array.isArray(data) ? data[0] : data;
    if (error) {
      console.error('relay-bridge member typing claim failed');
      return json(request, { error: 'Relay could not process live typing right now.' }, 503);
    }
    if (!claim || typeof claim !== 'object') {
      return json(request, { error: 'You cannot publish typing in that channel.' }, 403);
    }

    const row = claim as Record<string, unknown>;
    await publishRelayConnectMemberEvent(
      row,
      payload.typing,
      payload.typing ? textPreview(payload.preview) : '',
    );
    const emitted = await publishTyping(
      row,
      payload.typing,
      'member',
      payload.shareInChat === true && payload.typing ? textPreview(payload.preview) : '',
    );
    if (!emitted) {
      return json(request, { error: 'Relay could not deliver live typing right now.' }, 502);
    }
    return json(request, {
      emitted: true,
      preview_allowed: row.preview_allowed === true,
    });
  }

  if (action === 'typing') {
    const token = bearerToken(request);
    if (!APP_TOKEN_PATTERN.test(token)) {
      return json(request, { error: 'The app token is invalid or has been revoked.' }, 401);
    }
    if (typeof payload.typing !== 'boolean') {
      return json(request, { error: 'typing must be true or false.' }, 400);
    }

    const tokenHash = await sha256Hex(token);
    const { data, error } = await admin.rpc('claim_external_app_typing', {
      p_token_hash: tokenHash,
      p_typing: payload.typing,
    });
    const claim = Array.isArray(data) ? data[0] : data;
    if (error) {
      console.error('relay-bridge typing claim failed');
      return json(request, { error: 'Relay could not process live typing right now.' }, 503);
    }
    if (!claim || typeof claim !== 'object') {
      return json(request, { error: 'The app token is invalid or has been revoked.' }, 401);
    }

    const row = claim as Record<string, unknown>;
    if (row.accepted !== true) {
      return json(request, { emitted: false, retry_after_ms: 250 }, 202);
    }

    const emitted = await publishTyping(
      row,
      payload.typing,
      'external',
    );
    if (!emitted) {
      return json(request, { error: 'Relay could not deliver live typing right now.' }, 502);
    }
    return json(request, { emitted: true });
  }

  return json(request, { error: 'That bridge action is not supported.' }, 400);
});
