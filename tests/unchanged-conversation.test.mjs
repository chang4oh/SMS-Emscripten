import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
const source = readFileSync(new URL('../relay-app.js', import.meta.url), 'utf8');
const extract = name => source.match(new RegExp(`function ${name}\\([^]*?\\n    }`))[0];
test('unchanged history refresh does not invalidate the visible conversation', () => {
    const history = { next: null };
    const rows = [{ id: 'a', body: 'hello' }];
    const state = { auth: { userId: 'user' }, profile: { uniqueId: 'U-1' }, cursorsByRoom: new Map([['key', history]]), repliesByRoom: new Map() };
    const signature = runInNewContext(extract('conversationRenderSignature') + '; conversationRenderSignature', {
        state, conversationKey: () => 'key', messagesFor: () => rows, roomCapabilities: () => ({ can_moderate: false })
    });
    const room = { id: 'r', name: 'Room', kind: 'community' }, channel = { id: 'c', name: 'general' };
    const before = signature(room, channel);
    history.initialLoading = true; history.token = 42;
    assert.equal(signature(room, channel), before);
    rows[0].body = 'edited';
    assert.notEqual(signature(room, channel), before);
    const edited = signature(room, channel);
    channel.archived = true;
    assert.notEqual(signature(room, channel), edited);
});
test('unchanged render returns without replacing DOM or closing a composer picker', () => {
    let focus = 0;
    const render = runInNewContext('let lastConversationSignature = "same";'
        + extract('renderView') + '; renderView', {
        state: { route: 'room' }, activeRoom: () => ({}), activeChannel: () => null,
        conversationRenderSignature: () => 'same', dom: { view: { querySelector: () => ({focus() { focus++; }}) } }
    });
    render(); assert.equal(focus, 0);
    render({ room: { focusComposer: true } }); assert.equal(focus, 1);
});
