import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const source = readFileSync(new URL('../relay-app.js', import.meta.url), 'utf8');
const loadSource = source.match(/async function loadRoom\([^]*?\n    }/)[0];
const deferred = () => {
    let resolve, reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
};
const tick = () => new Promise(resolve => setImmediate(resolve));
function harness() {
    const live = deferred(), members = deferred(), firstPage = deferred();
    const room = { id: 'room', remoteId: 'room', kind: 'direct' };
    const rows = new Map(), calls = [], renders = [], warnings = [];
    let onMessage;
    const state = { roomLoadToken: 0, route: 'room', activeRoomId: 'room', activeChannelId: null,
        cursorsByRoom: new Map(), messagesByRoom: new Map(), rooms: [room], memberDirectoryByRoom: new Map(),
        cloud: {
            subscribeToRoom: (_room, handler) => { onMessage = handler; return live.promise; },
            listRoomMembers: () => members.promise,
            listMessages: (...args) => { calls.push(args); return calls.length === 1 ? firstPage.promise : Promise.resolve({ messages: [{ id: 'first', body: 'stale' }, { id: 'gap', body: 'caught up' }] }); }
        }
    };
    const context = {
        state, console: { warn: (...args) => warnings.push(args) },
        activeChannel: () => null, channelForRoom: () => null, conversationKey: () => 'room',
        cancelRoomHistoryLoad() {}, createRoomHistoryState: (next, token) => ({ next, token }),
        captureRoomViewport: () => ({ nearBottom: false }),
        setStatus() {}, renderAll: () => renders.push([...rows.values()]), renderView() {}, renderSidebar() {}, renderHeader() {},
        mergeMessages: (_room, messages) => { for (const row of messages) { if (row._relay_event_type === 'DELETE') rows.delete(row.id); else rows.set(row.id, row); } },
        mapMessage: row => row, receiveTyping() {}, applyReactionEvent() {}, announce() {}, scheduleChannelRead() {}, queueRoomHistoryLoad() {},
        isCurrentRoomHistoryLoad: (_room, _channel, token, pending) => token === state.roomLoadToken && state.cursorsByRoom.get('room') === pending,
        errorMessage: error => error.message
    };
    const load = runInNewContext(loadSource + '; loadRoom', context);
    return { state, rows, calls, renders, warnings, live, members, firstPage, load: () => load(room), event: event => onMessage(event) };
}

test('saved messages paint while live subscription and member lookup are still pending', async () => {
    const h = harness(); const pending = h.load();
    assert.equal(h.calls.length, 1);
    h.firstPage.resolve({ messages: [{ id: 'first', body: 'hello' }] }); await tick();
    assert.equal(h.state.cursorsByRoom.get('room').initialLoading, undefined);
    assert.equal(h.renders.at(-1)[0].body, 'hello');
    h.members.resolve({ members: [] }); h.live.resolve(); await pending; await tick();
    assert.equal(h.rows.get('gap').body, 'caught up');
});

test('realtime failure cannot turn successfully fetched history into an error', async () => {
    const h = harness(); const pending = h.load();
    h.live.reject(new Error('timeout')); h.members.resolve(null);
    h.firstPage.resolve({ messages: [{ id: 'first', body: 'saved' }] });
    await pending; await tick();
    assert.equal(h.rows.get('first').body, 'saved');
    assert.equal(h.state.cursorsByRoom.get('room').initialError, undefined);
    assert.equal(h.calls.length, 1);
    assert.equal(h.warnings.length, 1);
});

test('live edits and deletes win over both initial and catch-up snapshots', async () => {
    const h = harness(); const pending = h.load();
    h.event({ id: 'first', body: 'edited', _relay_event_type: 'UPDATE' });
    h.event({ id: 'gap', _relay_event_type: 'DELETE' });
    h.firstPage.resolve({ messages: [{ id: 'first', body: 'old' }] }); await tick();
    assert.equal(h.rows.get('first').body, 'edited');
    h.members.resolve(null); h.live.resolve(); await pending; await tick();
    assert.equal(h.rows.get('first').body, 'edited');
    assert.equal(h.rows.has('gap'), false);
});

test('navigation invalidates delayed history, events and catch-up work', async () => {
    const h = harness(); const pending = h.load();
    h.state.roomLoadToken++;
    h.event({ id: 'ignored', body: 'old room' });
    h.firstPage.resolve({ messages: [{ id: 'first' }] });
    h.live.resolve(); h.members.resolve(null); await pending; await tick();
    assert.equal(h.rows.size, 0); assert.equal(h.calls.length, 1);
});

test('a real history failure retains the retry error state', async () => {
    const h = harness(); const pending = h.load();
    h.firstPage.reject(new Error('history unavailable'));
    h.live.resolve(); h.members.resolve(null); await pending;
    assert.equal(h.state.cursorsByRoom.get('room').initialError, true);
});
