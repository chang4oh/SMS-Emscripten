import { createClient, type User } from 'npm:@supabase/supabase-js@2.95.0';
import bcrypt from 'npm:bcryptjs@2.4.3';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const ROOM_FIELDS = 'id, public_id, name, access_mode, ai_mode, created_at, updated_at, archived_at';
const MESSAGE_FIELDS = 'id, room_id, sender_id, client_message_id, body, author_display_name, created_at, edited_at, deleted_at';
const PROFILE_FIELDS = 'user_id, public_id, username, display_name, profile_visibility, show_created_at, show_aliases, created_at, updated_at';
const ACCESS_MODES = new Set(['public', 'unlisted', 'password', 'invite_only']);
const AI_MODES = new Set(['off', 'on_demand', 'mention_only']);
const USERNAME_PATTERN = /^[a-z][a-z0-9_-]{2,31}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ROOM_ADJECTIVES = ['amber', 'bright', 'calm', 'golden', 'quiet', 'rapid', 'silver', 'solar'];
const ROOM_NOUNS = ['comet', 'ember', 'fern', 'harbor', 'meadow', 'orbit', 'river', 'willow'];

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

  if (origin === 'http://127.0.0.1:8000' || origin === 'http://localhost:8000') {
    return origin;
  }

  if (
    origin === 'https://online-chat.vercel.app'
    || origin === 'https://online-chat-green.vercel.app'
    || origin === 'https://online-chat-chang4ohs-projects.vercel.app'
    || origin === 'https://autonomycodelabs.com'
    || origin === 'https://www.autonomycodelabs.com'
  ) {
    return origin;
  }

  return /^https:\/\/online-chat-[a-z0-9-]+\.vercel\.app$/i.test(origin)
    || /^https:\/\/online-chat-[a-z0-9-]+-chang4ohs-projects\.vercel\.app$/i.test(origin)
    ? origin
    : null;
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
  if (typeof value !== 'string') {
    throw new RequestError(400, `${field} must be text.`);
  }

  const cleaned = value.trim();
  if (!cleaned || cleaned.length > maxLength) {
    throw new RequestError(400, `${field} must be between 1 and ${maxLength} characters.`);
  }

  return cleaned;
}

function optionalRoomPassword(value: unknown) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string') {
    throw new RequestError(400, 'Room password must be text.');
  }

  const byteLength = new TextEncoder().encode(value).length;
  if (value.length < 8 || value.length > 128 || byteLength > 72) {
    throw new RequestError(400, 'Room passwords need 8 to 128 characters and may not exceed 72 UTF-8 bytes.');
  }

  return value;
}

function publicProfile(profile: Record<string, unknown>) {
  const { user_id: _userId, ...publicFields } = profile;
  return publicFields;
}

function publicMessage(message: Record<string, unknown>, senderPublicId: string | null) {
  const { sender_id: _senderId, ...publicFields } = message;
  return { ...publicFields, sender_public_id: senderPublicId };
}

function optionalRoomName(value: unknown) {
  if (value === undefined || value === null || value === '') return generatedRoomName();
  return normalizedText(value, 'Room name', 80);
}

function requiredUuid(value: unknown, field: string) {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw new RequestError(400, `${field} must be a UUID.`);
  }

  return value;
}

function accessMode(value: unknown) {
  if (typeof value !== 'string' || !ACCESS_MODES.has(value)) {
    throw new RequestError(400, 'Access mode is not supported.');
  }

  return value;
}

function aiMode(value: unknown) {
  if (typeof value !== 'string' || !AI_MODES.has(value)) {
    throw new RequestError(400, 'AI mode is not supported.');
  }

  return value;
}

function generatedRoomName() {
  const values = crypto.getRandomValues(new Uint32Array(3));
  return `${ROOM_ADJECTIVES[values[0] % ROOM_ADJECTIVES.length]}-${ROOM_NOUNS[values[1] % ROOM_NOUNS.length]}-${100 + (values[2] % 900)}`;
}

async function requireUser(request: Request): Promise<User> {
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) {
    throw new RequestError(401, 'Sign in is required.');
  }

  const token = authorization.slice('Bearer '.length);
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) {
    throw new RequestError(401, 'Your sign-in session is no longer valid.');
  }

  return data.user;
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

  return data;
}

async function activeMembership(roomId: string, userId: string) {
  const { data, error } = await admin
    .from('room_members')
    .select('room_id, user_id, role, joined_at, left_at')
    .eq('room_id', roomId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw new RequestError(500, 'Could not verify room access.');
  if (!data || data.left_at) throw new RequestError(403, 'Join this room before viewing or sending messages.');
  return data;
}

async function ownerMembership(roomId: string, userId: string) {
  const member = await activeMembership(roomId, userId);
  if (member.role !== 'owner') throw new RequestError(403, 'Only the room owner can change these settings.');
  return member;
}

async function listRooms(user: User) {
  const profile = await profileFor(user.id);
  const { data: memberships, error: membershipError } = await admin
    .from('room_members')
    .select('room_id, role, joined_at')
    .eq('user_id', user.id)
    .is('left_at', null);

  if (membershipError) throw new RequestError(500, 'Could not load your rooms.');
  const roomIds = (memberships ?? []).map((member) => member.room_id);
  if (roomIds.length === 0) return { profile: publicProfile(profile), rooms: [] };

  const { data: rooms, error: roomError } = await admin
    .from('rooms')
    .select(ROOM_FIELDS)
    .in('id', roomIds)
    .is('archived_at', null)
    .order('updated_at', { ascending: false });

  if (roomError) throw new RequestError(500, 'Could not load your rooms.');
  const roleByRoom = new Map((memberships ?? []).map((member) => [member.room_id, member.role]));
  return {
    profile: publicProfile(profile),
    rooms: (rooms ?? []).map((room) => ({ ...room, member_role: roleByRoom.get(room.id) ?? 'member' })),
  };
}

async function createRoom(user: User, payload: Record<string, unknown>) {
  const name = optionalRoomName(payload.name);
  const requestedAccess = accessMode(payload.accessMode ?? 'public');
  const requestedAiMode = aiMode(payload.aiMode ?? 'off');
  const clientRequestId = requiredUuid(payload.clientRequestId, 'Client request ID');
  const password = optionalRoomPassword(payload.password);

  if (requestedAccess === 'password' && !password) {
    throw new RequestError(400, 'Password-protected rooms need a password.');
  }

  const { data: existing, error: existingError } = await admin
    .from('rooms')
    .select(ROOM_FIELDS)
    .eq('created_by', user.id)
    .eq('client_request_id', clientRequestId)
    .maybeSingle();

  if (existingError) throw new RequestError(500, 'Could not check the room request.');
  if (existing) return { ...existing, member_role: 'owner' };

  const passwordHash = requestedAccess === 'password' ? await bcrypt.hash(password, 12) : null;
  const { data: room, error: roomError } = await admin
    .from('rooms')
    .insert({
      name,
      access_mode: requestedAccess,
      ai_mode: requestedAiMode,
      created_by: user.id,
      client_request_id: clientRequestId,
    })
    .select(ROOM_FIELDS)
    .single();

  if (roomError || !room) throw new RequestError(500, 'Could not create the room.');

  const { error: memberError } = await admin
    .from('room_members')
    .insert({ room_id: room.id, user_id: user.id, role: 'owner' });

  if (memberError) {
    await admin.from('rooms').delete().eq('id', room.id);
    throw new RequestError(500, 'Could not create room membership.');
  }

  if (passwordHash) {
    const { error: passwordError } = await admin
      .from('room_passwords')
      .insert({ room_id: room.id, password_hash: passwordHash });

    if (passwordError) {
      await admin.from('rooms').delete().eq('id', room.id);
      throw new RequestError(500, 'Could not secure the room password.');
    }
  }

  return { ...room, member_role: 'owner' };
}

async function updateRoom(user: User, payload: Record<string, unknown>) {
  const roomId = requiredUuid(payload.roomId, 'Room ID');
  await ownerMembership(roomId, user.id);

  const { data: currentRoom, error: currentRoomError } = await admin
    .from('rooms')
    .select(ROOM_FIELDS)
    .eq('id', roomId)
    .single();
  if (currentRoomError || !currentRoom) throw new RequestError(404, 'That room does not exist.');

  const name = payload.name === undefined ? currentRoom.name : optionalRoomName(payload.name);
  const requestedAccess = payload.accessMode === undefined
    ? currentRoom.access_mode
    : accessMode(payload.accessMode);
  const requestedAiMode = payload.aiMode === undefined
    ? currentRoom.ai_mode
    : aiMode(payload.aiMode);
  const password = optionalRoomPassword(payload.password);
  const { data: passwordRow, error: passwordLookupError } = await admin
    .from('room_passwords')
    .select('room_id')
    .eq('room_id', roomId)
    .maybeSingle();

  if (passwordLookupError) throw new RequestError(500, 'Could not update the room.');
  if (requestedAccess === 'password' && !passwordRow && !password) {
    throw new RequestError(400, 'Password-protected rooms need a password.');
  }

  const passwordHash = password ? await bcrypt.hash(password, 12) : null;
  const { data: room, error: roomError } = await admin
    .from('rooms')
    .update({ name, access_mode: requestedAccess, ai_mode: requestedAiMode })
    .eq('id', roomId)
    .select(ROOM_FIELDS)
    .single();

  if (roomError || !room) throw new RequestError(500, 'Could not update the room.');

  if (requestedAccess === 'password' && passwordHash) {
    const { error } = await admin
      .from('room_passwords')
      .upsert({ room_id: roomId, password_hash: passwordHash, updated_at: new Date().toISOString() }, { onConflict: 'room_id' });
    if (error) throw new RequestError(500, 'Could not save the room password.');
  }

  if (requestedAccess !== 'password' && passwordRow) {
    const { error } = await admin.from('room_passwords').delete().eq('room_id', roomId);
    if (error) throw new RequestError(500, 'Could not remove the room password.');
  }

  return { ...room, member_role: 'owner' };
}

async function joinRoom(user: User, payload: Record<string, unknown>) {
  const requestedRoomId = typeof payload.roomId === 'string' && UUID_PATTERN.test(payload.roomId) ? payload.roomId : null;
  const requestedPublicId = !requestedRoomId && typeof payload.roomPublicId === 'string'
    ? normalizedText(payload.roomPublicId, 'Room ID', 120)
    : null;
  if (!requestedRoomId && !requestedPublicId) throw new RequestError(400, 'A room ID is required.');

  let roomQuery = admin.from('rooms').select(ROOM_FIELDS).is('archived_at', null);
  roomQuery = requestedRoomId ? roomQuery.eq('id', requestedRoomId) : roomQuery.eq('public_id', requestedPublicId!);
  const { data: room, error: roomError } = await roomQuery.maybeSingle();
  if (roomError) throw new RequestError(500, 'Could not find the room.');
  if (!room) throw new RequestError(404, 'That room does not exist.');
  if (room.access_mode === 'invite_only') throw new RequestError(403, 'This room is invite-only.');

  const { data: membership, error: membershipError } = await admin
    .from('room_members')
    .select('role, left_at')
    .eq('room_id', room.id)
    .eq('user_id', user.id)
    .maybeSingle();
  if (membershipError) throw new RequestError(500, 'Could not join the room.');
  if (membership && !membership.left_at) return { ...room, member_role: membership.role };

  if (room.access_mode === 'password') {
    const password = optionalRoomPassword(payload.password);
    const { data: secret, error: secretError } = await admin
      .from('room_passwords')
      .select('password_hash')
      .eq('room_id', room.id)
      .single();
    if (secretError || !secret || !(await bcrypt.compare(password, secret.password_hash))) {
      throw new RequestError(403, 'The room password is incorrect.');
    }
  }

  if (membership) {
    const { error } = await admin
      .from('room_members')
      .update({ left_at: null, joined_at: new Date().toISOString() })
      .eq('room_id', room.id)
      .eq('user_id', user.id);
    if (error) throw new RequestError(500, 'Could not rejoin the room.');
  } else {
    const { error } = await admin
      .from('room_members')
      .insert({ room_id: room.id, user_id: user.id, role: 'member' });
    if (error) throw new RequestError(500, 'Could not join the room.');
  }

  return { ...room, member_role: membership?.role ?? 'member' };
}

async function serializeMessages(messages: Array<Record<string, unknown>>) {
  const senderIds = Array.from(new Set(messages
    .map((message) => message.sender_id)
    .filter((value): value is string => typeof value === 'string')));

  if (senderIds.length === 0) {
    return messages.map((message) => publicMessage(message, null));
  }

  const { data: profiles, error } = await admin
    .from('profiles')
    .select('user_id, public_id')
    .in('user_id', senderIds);
  if (error) throw new RequestError(500, 'Could not prepare message identities.');

  const publicIdByUserId = new Map((profiles ?? []).map((profile) => [profile.user_id, profile.public_id]));
  return messages.map((message) => publicMessage(
    message,
    typeof message.sender_id === 'string' ? publicIdByUserId.get(message.sender_id) ?? null : null
  ));
}

async function listMessages(user: User, payload: Record<string, unknown>) {
  const roomId = requiredUuid(payload.roomId, 'Room ID');
  await activeMembership(roomId, user.id);
  const { data, error } = await admin
    .from('messages')
    .select(MESSAGE_FIELDS)
    .eq('room_id', roomId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(200);

  if (error) throw new RequestError(500, 'Could not load messages.');
  return (await serializeMessages(data ?? [])).reverse();
}

async function sendMessage(user: User, payload: Record<string, unknown>) {
  const roomId = requiredUuid(payload.roomId, 'Room ID');
  const clientMessageId = requiredUuid(payload.clientMessageId, 'Client message ID');
  const body = normalizedText(payload.body, 'Message', 2000);
  await activeMembership(roomId, user.id);
  const profile = await profileFor(user.id);

  const { data: existing, error: existingError } = await admin
    .from('messages')
    .select(MESSAGE_FIELDS)
    .eq('room_id', roomId)
    .eq('sender_id', user.id)
    .eq('client_message_id', clientMessageId)
    .maybeSingle();
  if (existingError) throw new RequestError(500, 'Could not check the message request.');
  if (existing) return publicMessage(existing, profile.public_id as string);

  const thirtySecondsAgo = new Date(Date.now() - 30_000).toISOString();
  const { count, error: rateError } = await admin
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .eq('sender_id', user.id)
    .gte('created_at', thirtySecondsAgo);
  if (rateError) throw new RequestError(500, 'Could not check the message rate.');
  if ((count ?? 0) >= 20) throw new RequestError(429, 'Please wait a moment before sending more messages.');

  const { data: message, error: messageError } = await admin
    .from('messages')
    .insert({
      room_id: roomId,
      sender_id: user.id,
      client_message_id: clientMessageId,
      body,
      author_display_name: profile.display_name,
    })
    .select(MESSAGE_FIELDS)
    .single();

  if (messageError || !message) throw new RequestError(500, 'Could not save the message.');
  return publicMessage(message, profile.public_id as string);
}

async function updateProfile(user: User, payload: Record<string, unknown>) {
  const current = await profileFor(user.id);
  const displayName = payload.displayName === undefined
    ? current.display_name
    : normalizedText(payload.displayName, 'Display name', 40);
  const username = payload.username === undefined
    ? current.username
    : String(payload.username).trim().toLowerCase();

  if (!USERNAME_PATTERN.test(username)) {
    throw new RequestError(400, 'User name must start with a letter and use 3 to 32 lowercase letters, numbers, hyphens, or underscores.');
  }

  const { data, error } = await admin
    .from('profiles')
    .update({ display_name: displayName, username })
    .eq('user_id', user.id)
    .select(PROFILE_FIELDS)
    .single();

  if (error?.code === '23505') throw new RequestError(409, 'That user name is already taken.');
  if (error || !data) throw new RequestError(500, 'Could not update your profile.');
  return publicProfile(data);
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
    const payload = await request.json() as Record<string, unknown>;
    action = typeof payload.action === 'string' ? payload.action : 'unknown';
    const user = await requireUser(request);

    switch (action) {
      case 'bootstrap':
        return json(request, await listRooms(user));
      case 'create_room':
        return json(request, { room: await createRoom(user, payload) }, 201);
      case 'update_room':
        return json(request, { room: await updateRoom(user, payload) });
      case 'join_room':
        return json(request, { room: await joinRoom(user, payload) });
      case 'list_messages':
        return json(request, { messages: await listMessages(user, payload) });
      case 'send_message':
        return json(request, { message: await sendMessage(user, payload) }, 201);
      case 'update_profile':
        return json(request, { profile: await updateProfile(user, payload) });
      default:
        throw new RequestError(400, 'That chat action is not supported.');
    }
  } catch (error) {
    const requestError = error instanceof RequestError ? error : new RequestError(500, 'The chat service could not complete that request.');
    if (requestError.status >= 500) console.error(`chat-api ${action} failed`);
    return json(request, { error: requestError.message }, requestError.status);
  }
});
