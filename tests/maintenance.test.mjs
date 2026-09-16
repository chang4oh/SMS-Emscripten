import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
const api = readFileSync(new URL('../supabase/functions/chat-api/index.ts', import.meta.url), 'utf8');
const app = readFileSync(new URL('../relay-app.js', import.meta.url), 'utf8');
const extract = (source, name) => stripTypeScriptTypes(source.match(new RegExp(`(?:async )?function ${name}\\([^]*?\\n}`))[0]);
class RequestError extends Error { constructor(status, message) { super(message); this.status = status; } }

test('maintenance status fails closed on missing configuration and database errors', async () => {
    for (const result of [{ data: null, error: null }, { data: null, error: {} }]) {
        const run = runInNewContext(extract(api, 'maintenanceStatus') + '; maintenanceStatus', { RequestError, admin: { rpc: async () => result } });
        await assert.rejects(run('user'), { status: 503 });
    }
});
test('maintenance manager rejects ordinary members before invoking privileged RPC', async () => {
    let called = false;
    const run = runInNewContext(extract(api, 'manageMaintenance') + '; manageMaintenance', {
        RequestError, requirePlatformAdmin: async () => { throw new RequestError(403, 'Denied'); },
        admin: { rpc: async () => { called = true; } }
    });
    await assert.rejects(run({ id: 'member' }, { operation: 'configure', enabled: true }), { status: 403 });
    assert.equal(called, false);
});
test('maintenance operations use authenticated actor, never payload actor or role', async () => {
    let sent;
    const run = runInNewContext(extract(api, 'manageMaintenance') + '; manageMaintenance', {
        RequestError, requirePlatformAdmin: async () => 'admin',
        admin: { rpc: async (name, args) => { sent = args; return { data: { active: false } }; } }
    });
    await run({ id: 'actual' }, { operation: 'configure', p_actor: 'owner', role: 'owner', enabled: false });
    assert.equal(sent.p_actor, 'actual');
    assert.equal(sent.p_options.role, undefined);
    await assert.rejects(run({ id: 'actual' }, { operation: 'delete_all' }), { status: 400 });
});
test('maintenance gate precedes chat reads, writes, and administrative action dispatch', () => {
    const handler = api.slice(api.indexOf('Deno.serve'));
    assert.ok(handler.indexOf('maintenance.active && !maintenance.can_access') < handler.indexOf('switch (action)'));
    assert.match(handler, /RELAY_MAINTENANCE/);
    assert.ok(handler.indexOf('requireUser(request)') < handler.indexOf('maintenanceStatus(user.id)'));
});
test('maintenance pauses AI typing before any broadcast or Plugin event', async () => {
    const run = runInNewContext(extract(api, 'publishAiUserTyping') + '; publishAiUserTyping', {
        maintenanceStatus: async () => ({ active: true })
    });
    await run('room', 'channel', {}, true);
});
test('blocked accounts cannot reach the action handler; status remains available', async () => {
    for (const action of ['bootstrap', 'send_message', 'maintenance_control', 'maintenance_status']) {
        let serve;
        const handler = stripTypeScriptTypes(api.slice(api.indexOf('Deno.serve')));
        runInNewContext(handler, {
            Deno: { serve: fn => { serve = fn; } }, RequestError, console,
            requireUser: async () => ({ id: 'ordinary' }), requireRegistered: async () => {},
            requirePlatformAccess: async () => {}, requireAccountNotPendingDeletion: async () => {},
            maintenanceStatus: async () => ({ active: true, can_access: false, notice: 'Testing' }),
            json: (_, body, status = 200) => ({ body, status })
        });
        const result = await serve({ method: 'POST', json: async () => ({ action }) });
        assert.equal(result.status, action === 'maintenance_status' ? 200 : 503);
        if (action !== 'maintenance_status') assert.equal(result.body.code, 'RELAY_MAINTENANCE');
    }
});
test('maintenance screen stops subscriptions and heartbeat without signing the user out', () => {
    const show = app.slice(app.indexOf('function showMaintenance'), app.indexOf('async function checkMaintenance'));
    assert.match(show, /stopHeartbeat\(\)/);
    assert.match(show, /unsubscribe\(\)/);
    assert.match(show, /dom.app.inert = true/);
    assert.match(show, /30_000/);
    assert.match(app, /maintenanceBlocked\) \{ void checkMaintenance\(\); return; \}/);
});
