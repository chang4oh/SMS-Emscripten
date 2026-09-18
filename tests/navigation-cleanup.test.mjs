import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../relay-app.js', import.meta.url), 'utf8');
const typing = source.slice(source.indexOf('    async function publishTyping('), source.indexOf('    function queueTyping('));

for (const connected of [false, true]) {
    test(`typing keeps chat drafts disabled with connected app permission ${connected}`, async () => {
        const calls = [];
        const context = vm.createContext({
            clearTypingTimer() {}, shouldShareConnectedAppDraft: () => connected,
            state: { typingSendTimers: new Map(), cloud: { publishChannelTyping: async (...args) => calls.push(args) } },
            console
        });
        vm.runInContext(typing + '\nthis.publish = publishTyping;', context);
        await context.publish({ id: 'local', remoteId: 'remote' }, { id: 'channel' }, 'Draft');
        assert.equal(calls[0][2].typing, true);
        assert.equal(calls[0][2].shareInChat, false);
        assert.equal(calls[0][2].preview, connected ? 'Draft' : undefined);
        await context.publish({ id: 'local', remoteId: 'remote' }, { id: 'channel' }, 'Draft', true);
        assert.equal(calls[1][2].typing, false);
        assert.equal(calls[1][2].preview, undefined);
    });
}

test('navigation uses Inbox, no draft-sharing control, and selected-row actions', () => {
    assert.ok(source.includes(".textContent = 'Inbox';"));
    assert.ok(!source.includes('Share live draft with chat'));
    assert.ok(!source.includes('chatDraftSharing'));
    assert.ok(source.includes('actions.append(dom.headerPeopleButton, dom.headerSettingsButton)'));
    assert.ok(source.includes('dom.headerMark.hidden = true'));
    assert.ok(source.includes('dom.relayHeader.hidden = !room'));
    assert.ok(source.includes("className: 'inbox-toolbar'"));
    assert.ok(!source.includes("text: '#'"));
});
