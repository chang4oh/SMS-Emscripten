import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const api = read('supabase/functions/chat-api/index.ts');
const apiV2 = read('supabase/functions/chat-api/index-v2.ts');
const worker = read('supabase/functions/relay-account-maintenance/index.ts');
const purgeMigration = read('supabase/migrations/20260917214538_permanent_non_google_account_purge.sql');
const hardeningMigration = read('supabase/migrations/20260917215546_harden_legacy_non_google_purge_execution.sql');
const extract = (source, name) => stripTypeScriptTypes(source.match(new RegExp(`async function ${name}\\([^]*?\\n}`))[0]);
class RequestError extends Error { constructor(status, message) { super(message); this.status = status; } }

test('permanent legacy purge is Google-safe, bounded, and service-only', () => {
    for (const source of [purgeMigration, hardeningMigration]) {
        assert.match(source, /not exists \(select 1 from auth\.identities i where i\.user_id = [a-z_\.]+ and i\.provider = 'google'\)/);
        assert.match(source, /not exists \(select 1 from public\.site_admins a/);
        assert.match(source, /p\.deletion_requested_at is null/);
    }
    assert.match(purgeMigration, /alter table private\.legacy_non_google_purge_queue enable row level security/);
    assert.match(purgeMigration, /revoke all on table private\.legacy_non_google_purge_queue from public, anon, authenticated/);
    assert.match(purgeMigration, /returns table\(account_id uuid\)/);
    assert.match(hardeningMigration, /least\(coalesce\(p_limit, 100\), 100\)/);
    assert.match(hardeningMigration, /for update of q, u skip locked/);
    assert.match(hardeningMigration, /non_google_login_purge_started_at/);
    assert.match(hardeningMigration, /delete from public\.room_moderation_events/);
    assert.match(hardeningMigration, /delete from public\.messages m where m\.sender_id = p_user_id/);
    assert.match(hardeningMigration, /delete from public\.direct_conversations d/);
    assert.match(hardeningMigration, /set closed_at = coalesce/);
    assert.doesNotMatch(purgeMigration + hardeningMigration, /delete\s+from\s+auth\.(users|identities)/i);
    for (const name of ['legacy_non_google_purge_summary', 'claim_legacy_non_google_account_purges', 'prepare_legacy_non_google_account_purge', 'release_legacy_non_google_account_purge', 'retry_legacy_non_google_account_purge']) {
        assert.match(hardeningMigration + purgeMigration, new RegExp(`revoke all on function public\\.${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    }
});

test('only the owner can retrieve or start the legacy purge', async () => {
    let called = false;
    const status = runInNewContext(extract(api, 'legacyNonGooglePurgeStatus') + '; legacyNonGooglePurgeStatus', {
        requirePlatformOwner: async () => { throw new RequestError(403, 'Denied'); },
        admin: { rpc: async () => { called = true; } },
        RequestError,
        legacyPurgeSummaryData: value => value
    });
    await assert.rejects(status({ id: 'not-owner' }), { status: 403 });
    assert.equal(called, false);
    assert.match(api, /await requirePlatformOwner\(user\);[\s\S]*?purgeLegacyNonGoogleAccounts/);
});

test('purge confirmation uses a fresh count, exact phrase, and account_id claim rows', () => {
    assert.match(api, /payload\.expectedCount !== before\.eligibleAccounts/);
    assert.match(api, /payload\.confirmation !== 'PURGE ' \+ before\.eligibleAccounts \+ ' LEGACY ACCOUNTS'/);
    assert.match(api, /payload\.confirmed !== true/);
    assert.match(api, /row\?\.account_id/);
    assert.doesNotMatch(api.slice(api.indexOf('async function purgeLegacyNonGoogleAccounts'), api.indexOf('async function allowedOrigin')), /row\?\.user_id/);
    assert.match(api, /admin\.auth\.admin\.deleteUser\(userId\)/);
    assert.doesNotMatch(api.slice(api.indexOf('async function purgeLegacyNonGoogleCandidate'), api.indexOf('async function purgeLegacyNonGoogleAccounts')), /deleteUser\(userId,\s*true\)/);
});

test('claimed accounts are hidden and blocked while their permanent purge runs', async () => {
    const access = runInNewContext(extract(api, 'requirePlatformAccess') + '; requirePlatformAccess', {
        RequestError,
        admin: { rpc: async () => ({ data: { blocked: true, legacy_purge_in_progress: true }, error: null }) }
    });
    await assert.rejects(access({ id: 'claimed' }), /being permanently removed/);
    assert.match(api, /profile\.non_google_login_purge_started_at/);
    assert.match(api, /\.is\('non_google_login_purge_started_at', null\)/);
});

test('the scheduled maintenance worker cannot archive or purge legacy sign-ins', () => {
    assert.doesNotMatch(worker, /claim_non_google_identity_archives|archiveNonGoogleLogins|claim_legacy_non_google_account_purges|purgeLegacyNonGoogle/i);
    assert.match(worker, /retirePendingIdentities/);
});

test('the owner-only purge panel is present and both API variants are identical', () => {
    const app = read('relay-app.js');
    assert.match(app, /state\.siteRole === 'owner'\) dom\.profileForm\.append\(renderLegacyNonGooglePurgePanel\(\)\)/);
    assert.match(app, /PURGE ' \+ \(summary\?\.eligibleAccounts/);
    assert.match(app, /purge_legacy_non_google_accounts/);
    assert.equal(api, apiV2);
});
