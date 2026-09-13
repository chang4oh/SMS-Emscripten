import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
const api = readFileSync(new URL('../supabase/functions/chat-api/index.ts', import.meta.url), 'utf8');
const extract = (source, name) => stripTypeScriptTypes(source.match(new RegExp(`(?:async )?function ${name}\\([^]*?\\n}`))[0]);
const signals = runInNewContext(extract(api, 'messageSpamSignals') + '; messageSpamSignals');
test('spam signals detect URLs and mass mentions without retaining full messages', () => {
    assert.equal(signals('Hello there').link, null);
    assert.equal(signals('https://EXAMPLE.invalid/test.').link, 'https://example.invalid/test');
    assert.equal(signals('@bob @bob @alice').mentions, 2);
    assert.equal(signals('@everyone @everyone @here').mentions, 5);
});
test('access checks fail closed and reject suspended accounts', async () => {
    class RequestError extends Error { constructor(status, message) { super(message); this.status = status; } }
    for (const result of [{ data: null, error: {} }, { data: { blocked: true }, error: null }]) {
        const run = runInNewContext(extract(api, 'requirePlatformAccess') + '; requirePlatformAccess', { RequestError, admin: { rpc: async () => result } });
        await assert.rejects(run({ id: 'actor' }));
    }
});
const bridge = readFileSync(new URL('../supabase/functions/relay-bridge/index.ts', import.meta.url), 'utf8');
test('typing broadcasts expose draft only when explicitly supplied and clear it on stop', async () => {
    const payloads = [];
    const run = runInNewContext(extract(bridge, 'publishTyping') + '; publishTyping', {
        UUID_PATTERN: /^[a-z]+$/, SUPABASE_URL: 'https://example.invalid', SERVICE_KEY: 'test', console,
        fetch: async (_, options) => { payloads.push(JSON.parse(options.body)); return { ok: true }; }
    });
    const actor = { room_id: 'room', channel_id: 'channel', sender_unique_id: 'U-TEST', actor_id: 'actor', display_name: 'Member' };
    await run(actor, true, 'member');
    await run(actor, true, 'member', 'draft');
    await run(actor, false, 'member', 'must clear');
    assert.deepEqual(payloads.map(x => x.preview), ['', 'draft', '']);
    assert.equal(payloads[1].v, 3);
});
test('retired image cleanup rejects unexpected object paths', async () => {
    const source = readFileSync(new URL('../supabase/functions/relay-account-maintenance/index.ts', import.meta.url), 'utf8');
    let removed;
    const valid = 'servers/' + 'a'.repeat(36) + '/icon.webp';
    const run = runInNewContext(extract(source, 'cleanupRetiredImages') + '; cleanupRetiredImages', { admin: {
        rpc: async () => ({ data: [{ path: valid }, { path: 'profiles/actor/avatar.webp' }, { path: '../secret' }], error: null }),
        storage: { from: () => ({ remove: async paths => { removed = paths; return { error: null }; } }) }
    } });
    assert.equal(await run(), true);
    assert.deepEqual(Array.from(removed), [valid]);
});
