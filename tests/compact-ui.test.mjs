import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
const source = readFileSync(new URL('../relay-app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../relay.css', import.meta.url), 'utf8');
test('primary navigation follows Search, without duplicate Start chat controls', () => {
    assert.ok(source.includes("search.after(byId('sidebar-friends'), byId('sidebar-inbox'), byId('sidebar-discover'))"));
    assert.ok(!source.includes("button('Start chat'"));
    assert.ok(source.includes("button('Message', 'small-button', () => void startDirect(friend))"));
});
test('room settings identify the selected room and quiet refresh keeps errors visible', () => {
    assert.ok(source.includes("byId('settings-dialog-title').textContent = room.name"));
    assert.ok(source.includes("historyState === 'error' || (historyState === 'loading' && !messages.length)"));
    assert.ok(source.includes("button('Retry', 'small-button', () => void loadRoom(room, channel))"));
});
test('quiet loading retains a screen-reader description', () => {
    const fn = source.match(/function loadingPlaceholder\([^]*?\n    }/)[0];
    const render = runInNewContext(fn + '; loadingPlaceholder', { element: (tag, props, children) => ({tag, props, children}) });
    const node = render('Loading conversation');
    assert.equal(node.props.role, 'status');
    assert.equal(node.props.ariaLabel, 'Loading conversation');
    assert.equal(node.children[0].props['aria-hidden'], 'true');
});
test('search uses friend-style rows and compact controls preserve touch targets', () => {
    assert.ok(source.includes("className: 'content-row command-result'"));
    assert.ok(css.includes('@media (pointer: coarse)'));
    assert.ok(css.includes('.member-profile-card .profile-avatar { display: inline-grid;'));
    assert.ok(css.includes('.member-profile-panel, .profile-connections { min-width: 0; }'));
});
