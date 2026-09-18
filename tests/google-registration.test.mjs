import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const api = read('supabase/functions/chat-api/index.ts');
const worker = read('supabase/functions/relay-account-maintenance/index.ts');
const extract = (source, name) => stripTypeScriptTypes(source.match(new RegExp(`async function ${name}\\([^]*?\\n}`))[0]);
class RequestError extends Error { constructor(status, message) { super(message); this.status = status; } }

test('Google always requests account selection; Relay exposes no non-Google sign-in or recovery UI', () => {
    assert.match(read('cloud.js'), /queryParams: \{ prompt: 'select_account' \}/);
    const html = read('index.html');
    assert.match(html, /id="auth-google-sign-in"/);
    assert.doesNotMatch(html, /id="auth-sign-in-(email|password|submit)"/);
    assert.doesNotMatch(html, /id="auth-(sign-up|recovery|new-password)/);
    assert.doesNotMatch(html, /id="auth-google-sign-up"/);
    for (const source of [read('cloud.js'), read('relay-app.js')]) {
        assert.doesNotMatch(source, /signInWithPassword|signUpWithPassword|requestPasswordReset|setPassword|linkGoogleIdentity|hasGoogleIdentity/);
    }
});
test('deletion retires identity only after retention request succeeds', async () => {
    for (const result of [{ started: true }, { started: true, already_pending: true }]) {
        const calls = [];
        const run = runInNewContext(extract(api, 'beginAccountDeletion') + '; beginAccountDeletion', {
            RequestError, console,
            admin: { rpc: async () => { calls.push('retention'); return { data: result }; },
                auth: { admin: { deleteUser: async (...args) => { calls.push(args); return {}; } } } }
        });
        await run({ id: 'old-account' });
        assert.deepEqual(calls, ['retention', ['old-account', true]]);
    }
});
test('owner and server-transfer blockers never retire sign-in', async () => {
    for (const reason of ['platform_owner', 'hosted_communities']) {
        let retired = false;
        const run = runInNewContext(extract(api, 'beginAccountDeletion') + '; beginAccountDeletion', {
            RequestError, console,
            admin: { rpc: async () => ({ data: { started: false, reason } }),
                auth: { admin: { deleteUser: async () => { retired = true; return {}; } } } }
        });
        if (reason === 'platform_owner') await assert.rejects(run({ id: 'owner' }), { status: 403 });
        else assert.equal((await run({ id: 'host' })).reason, reason);
        assert.equal(retired, false);
    }
});
test('retirement failure reports retry rather than success', async () => {
    const run = runInNewContext(extract(api, 'beginAccountDeletion') + '; beginAccountDeletion', {
        RequestError, console: { error() {} },
        admin: { rpc: async () => ({ data: { started: true } }),
            auth: { admin: { deleteUser: async () => ({ error: {} }) } } }
    });
    await assert.rejects(run({ id: 'old-account' }), { status: 503 });
});
test('maintenance retries soft retirement without hard deleting retained data', async () => {
    const id = '12345678-1234-4234-8234-123456789abc';
    const calls = [];
    const run = runInNewContext(extract(worker, 'retirePendingIdentities') + '; retirePendingIdentities', {
        UUID_PATTERN: /^[0-9a-f-]{36}$/,
        admin: { rpc: async () => ({ data: [{ user_id: id }, { user_id: 'invalid' }] }),
            auth: { admin: { deleteUser: async (...args) => { calls.push(args); return {}; } } } }
    });
    assert.equal(await run(), true);
    assert.deepEqual(calls, [[id, true]]);
    assert.match(extract(worker, 'purgeAccount'), /prepare_account_deletion_purge/);
    assert.match(extract(worker, 'purgeAccount'), /deleteUser\(userId\)/);
});
test('Google registration guard trusts only Auth-managed metadata', () => {
    const sql = read('supabase/migrations/20260917014132_google_registration_and_deleted_identity_retirement.sql');
    assert.match(sql, /new.raw_app_meta_data ->> 'provider'/);
    assert.doesNotMatch(sql, /new.raw_user_meta_data/);
    assert.match(sql, /before insert on auth.users/);
    assert.match(sql, /from public, anon, authenticated/);
    assert.match(sql, /u.deleted_at is null and p.deletion_requested_at is not null/);
    assert.equal(api, read('supabase/functions/chat-api/index-v2.ts'));
});
