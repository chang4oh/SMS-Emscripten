import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
const source = readFileSync(new URL('../relay-app.js', import.meta.url), 'utf8');
const code = source.match(/async function saveMessageEdit\([^]*?\n    }/)[0];
function fixture(bodies = ['first updated', 'second updated'], failAt = -1) {
    const calls = [];
    const messages = [{ id: 'a', body: 'first' }, { id: 'b', body: 'second' }];
    const target = { roomId: 'r', channelId: 'c', messageId: 'a', messages };
    const state = { editingMessage: target, cloud: { editMessage: async (payload) => {
        calls.push(payload);
        if (calls.length === failAt) throw new Error('Offline');
        return { message: { id: payload.messageId, body: payload.body } };
    } } };
    const dom = { saveEditMessage: { disabled: false }, editMessageBody: { value: bodies[0] },
        editMessageError: { textContent: '' }, editMessageDialog: { querySelectorAll: () => bodies.slice(1).map(value => ({ value })) } };
    const context = { state, dom, activeRoom: () => ({ id: 'r', remoteId: 'remote' }), activeChannel: () => ({ id: 'c' }),
        storedMessage: () => messages[0], isOwnMessage: () => true, normalizeText: value => value.trim(),
        captureRoomViewport: () => ({}), mergeMessages: () => {}, renderView: () => {}, setStatus: () => {},
        closeEditMessage: () => { state.editingMessage = null; }, errorMessage: error => error.message };
    return { run: runInNewContext(code + '; saveMessageEdit', context), calls, dom, state };
}
test('whole-comment save preserves each constituent message ID', async () => {
    const f = fixture(); await f.run();
    assert.deepEqual(f.calls.map(x => x.messageId), ['a', 'b']);
    assert.deepEqual(f.calls.map(x => x.body), ['first updated', 'second updated']);
    assert.equal(f.state.editingMessage, null);
});
test('all parts are validated before any request', async () => {
    for (const value of ['', 'x'.repeat(2001)]) {
        const f = fixture(['valid', value]); await f.run();
        assert.equal(f.calls.length, 0); assert.ok(f.dom.editMessageError.textContent);
    }
});
test('retry after partial failure skips the already saved part', async () => {
    const f = fixture(undefined, 2); await f.run();
    assert.match(f.dom.editMessageError.textContent, /remaining parts/);
    assert.equal(f.dom.saveEditMessage.disabled, false);
    await f.run();
    assert.deepEqual(f.calls.map(x => x.messageId), ['a', 'b', 'b']);
    assert.equal(f.state.editingMessage, null);
});
