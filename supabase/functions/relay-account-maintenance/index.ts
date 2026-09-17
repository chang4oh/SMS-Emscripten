import { createClient } from 'npm:@supabase/supabase-js@2.95.0';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const MAINTENANCE_SECRET_PATTERN = /^[0-9a-f]{64}$/i;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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

function response(status: number, payload: Record<string, unknown>) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function requireMaintenanceCredential(request: Request) {
  const rawSecret = request.headers.get('x-relay-maintenance-key')?.trim() ?? '';
  if (!MAINTENANCE_SECRET_PATTERN.test(rawSecret)) {
    throw new RequestError(401, 'Unauthorized maintenance request.');
  }

  const { data, error } = await admin.rpc('verify_account_deletion_maintenance_secret', {
    p_secret_hash: await sha256Hex(rawSecret),
  });
  if (error || data !== true) {
    throw new RequestError(401, 'Unauthorized maintenance request.');
  }
}

async function releaseClaim(userId: string, reason: string) {
  const { error } = await admin.rpc('release_account_deletion_purge', {
    p_user_id: userId,
    p_error: reason,
  });
  if (error) console.error('Could not release an account-deletion maintenance claim.');
}

async function retirePendingIdentities() {
  const { data, error } = await admin.rpc('pending_account_identity_retirements', { p_limit: 20 });
  if (error) return false;
  let succeeded = true;
  for (const row of Array.isArray(data) ? data : []) {
    const userId = typeof row?.user_id === 'string' ? row.user_id : '';
    if (!UUID_PATTERN.test(userId)) continue;
    // Soft deletion retires sign-in identities, not the retained account row.
    const { error: retireError } = await admin.auth.admin.deleteUser(userId, true);
    if (retireError) succeeded = false;
  }
  return succeeded;
}

async function purgeAccount(userId: string) {
  const { data: prepared, error: prepareError } = await admin.rpc('prepare_account_deletion_purge', {
    p_user_id: userId,
  });
  if (prepareError) {
    await releaseClaim(userId, 'Database preparation failed.');
    console.error('Account-deletion database preparation failed.');
    return false;
  }
  if (prepared !== true) return true;

  // Avatar content follows the same 30-day hold as the account. Signed image
  // URLs cannot be renewed after deletion starts; remove the object at purge.
  if (!await removeAccountAvatar(userId)) {
    await releaseClaim(userId, 'Account image cleanup failed.');
    return false;
  }

  // Auth Admin deletion is the only supported route for permanently removing
  // an Auth account. The preceding RPC already deletes authored messages and
  // removes direct-conversation links so a peer's direct-message history is
  // never cascaded away with this user.
  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
  if (deleteError) {
    await releaseClaim(userId, 'Auth account deletion failed.');
    console.error('Account-deletion Auth cleanup failed.');
    return false;
  }
  return true;
}

async function removeAccountAvatar(userId: string) {
  const { data: bucket, error: bucketError } = await admin.storage.getBucket('relay-images');
  if (bucketError) {
    const status = bucketError as { status?: number | string; statusCode?: number | string };
    return String(status.status) === '404' || String(status.statusCode) === '404';
  }
  if (!bucket) return false;
  const { error } = await admin.storage.from('relay-images').remove(['profiles/' + userId + '/avatar.webp']);
  return !error;
}

async function cleanupRetiredImages() {
  const { data, error } = await admin.rpc('relay_image_cleanup_candidates');
  if (error) return false;
  const paths = (Array.isArray(data) ? data : []).map(row => row?.path).filter((path): path is string =>
    typeof path === 'string' && /^(servers\/[0-9a-f-]{36}\/icon\.webp|channels\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp)$/.test(path));
  if (!paths.length) return true;
  const { error: removalError } = await admin.storage.from('relay-images').remove(paths);
  return !removalError;
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return response(405, { error: 'Use POST for this endpoint.' });

  try {
    await requireMaintenanceCredential(request);
    const identitiesRetired = await retirePendingIdentities();
    const { data, error } = await admin.rpc('claim_due_account_deletions', { p_limit: 20 });
    if (error) throw new RequestError(503, 'Account maintenance is temporarily unavailable.');

    for (const row of Array.isArray(data) ? data : []) {
      const userId = typeof row?.user_id === 'string' ? row.user_id : '';
      if (!UUID_PATTERN.test(userId)) continue;
      await purgeAccount(userId);
    }

    // Unrelated image errors must not postpone due account purges.
    if (!await cleanupRetiredImages()) throw new RequestError(503, 'Image cleanup needs a retry.');
    const { error: signalError } = await admin.rpc('cleanup_relay_spam_signals');
    if (signalError) console.error('Expired spam-signal cleanup needs a retry.');
    if (!identitiesRetired) throw new RequestError(503, 'Deleted-account sign-in cleanup needs a retry.');
    // Keep the response intentionally non-enumerating. A valid scheduler can
    // observe job health in Cron/Function logs; callers learn no account data.
    return response(200, { ok: true });
  } catch (error) {
    const requestError = error instanceof RequestError
      ? error
      : new RequestError(500, 'Account maintenance could not run.');
    if (requestError.status >= 500) console.error('Account-deletion maintenance request failed.');
    return response(requestError.status, { error: requestError.message });
  }
});
