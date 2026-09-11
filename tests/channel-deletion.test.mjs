import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
const source = readFileSync(new URL('../supabase/functions/chat-api/index.ts', import.meta.url), 'utf8');
const code = stripTypeScriptTypes(source.match(/async function deleteChannel\([^]*?\n}/)[0]);
function fixture({ isDefault = false, allowed = true, rpcError = null } = {}) {
    const calls = [];
    const context = {
        RequestError: class extends Error { constructor(status, message) { super(message); this.status = status; } },
        requiredUuid: value => value, normalizedText: value => value.trim(),
        requireManager: async () => { if (!allowed) throw new Error('Forbidden'); },
        ensureNotBanned: async () => {}, availableRoomById: async () => ({}), requireCommunityRoom: () => {},
        channelForRoom: async () => ({ name: 'general-two', is_default: isDefault }),
        admin: {
            rpc: async (name, args) => { calls.push({ name, args }); return { data: true, error: rpcError }; },
            storage: { from: () => ({ remove: async () => ({ error: null }) }) },
        },
    };
    return { calls, run: runInNewContext(code + '; deleteChannel', context) };
}
const payload = { roomId: 'room', channelId: 'channel', confirmName: 'general-two' };
test('default channel and incorrect confirmation never reach deletion RPC', async () => {
    for (const [options, input] of [[{ isDefault: true }, payload], [{}, { ...payload, confirmName: 'wrong' }]]) {
        const { run, calls } = fixture(options);
        await assert.rejects(run({ id: 'actor' }, input), { status: 400 });
        assert.equal(calls.length, 0);
    }
});
test('non-manager is rejected before deletion', async () => {
    const { run, calls } = fixture({ allowed: false });
    await assert.rejects(run({ id: 'actor' }, payload), /Forbidden/);
    assert.equal(calls.length, 0);
});
test('transaction failure is not reported as successful deletion', async () => {
    await assert.rejects(fixture({ rpcError: { message: 'retention hold' } }).run({ id: 'actor' }, payload), { status: 409 });
});
test('validated deletion passes the actor and exact channel to the transaction', async () => {
    const { run, calls } = fixture();
    assert.equal((await run({ id: 'actor' }, payload)).deleted, true);
    assert.equal(calls[0].name, 'delete_room_channel');
    assert.equal(calls[0].args.p_actor_id, 'actor');
    assert.equal(calls[0].args.p_channel_id, 'channel');
    assert.equal(calls[0].args.p_confirm_name, 'general-two');
});
