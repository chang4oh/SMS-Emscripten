import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
const source = readFileSync(new URL('../supabase/functions/chat-api/index.ts', import.meta.url), 'utf8');
function extract(name) {
    return stripTypeScriptTypes(source.match(new RegExp(`(?:async )?function ${name}\\([^]*?\\n}`))[0]);
}
class RequestError extends Error { constructor(status, message) { super(message); this.status = status; } }
const decode = runInNewContext(extract('decodedImage') + '; decodedImage', { RequestError, atob, Uint8Array });
test('image validation rejects invalid encodings, non-WebP and oversized data', () => {
    for (const input of [null, '', '%', btoa('<svg>not allowed</svg>'), 'a'.repeat(140001)]) {
        assert.throws(() => decode(input), { status: 400 });
    }
});
test('bounded WebP header is accepted', () => {
    const payload = 'RIFF1234WEBPVP8 data';
    assert.equal(decode(btoa(payload)).length, payload.length);
});
function targetFixture(manager = true) {
    const calls = [];
    const context = {
        RequestError,
        requiredUuid: value => value,
        requiredUniqueId: value => value,
        profileFor: async id => ({ user_id: id }),
        profileForUniqueId: async () => ({ user_id: 'other' }),
        requireManager: async () => { calls.push('manager'); if (!manager) throw new RequestError(403, 'Forbidden'); },
        activeMembership: async () => { calls.push('member'); },
        ensureNotBanned: async () => { calls.push('ban'); },
        availableRoomById: async id => ({ id }),
        requireCommunityRoom: () => { calls.push('community'); },
        channelForRoom: async (_, id) => ({ id }),
    };
    return { calls, target: runInNewContext(extract('imageTarget') + '; imageTarget', context) };
}
test('profile writes always use authenticated identity, ignoring supplied target', async () => {
    const { target } = targetFixture();
    assert.equal(await target({ id: 'self' }, { kind: 'profile', uniqueId: 'other' }, true), 'profiles/self/avatar.webp');
});
test('channel writes require manager authorization', async () => {
    const denied = targetFixture(false);
    await assert.rejects(denied.target({ id: 'self' }, { kind: 'channel', roomId: 'room', channelId: 'channel' }, true), { status: 403 });
    const allowed = targetFixture();
    assert.equal(await allowed.target({ id: 'self' }, { kind: 'channel', roomId: 'room', channelId: 'channel' }, true), 'channels/room/channel.webp');
    assert.deepEqual(allowed.calls, ['manager', 'ban', 'community']);
});
test('channel reads require membership and ban checks', async () => {
    const { calls, target } = targetFixture();
    await target({ id: 'self' }, { kind: 'channel', roomId: 'room', channelId: 'channel' }, false);
    assert.deepEqual(calls, ['member', 'ban', 'community']);
});
test('unknown image target kinds fail closed', async () => {
    await assert.rejects(targetFixture().target({ id: 'self' }, { kind: 'arbitrary-path' }, true), { status: 400 });
});
