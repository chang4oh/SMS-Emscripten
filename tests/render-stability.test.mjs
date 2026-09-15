import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
const source = readFileSync(new URL('../relay-app.js', import.meta.url), 'utf8');
const extract = name => source.match(new RegExp(`function ${name}\\([^]*?\\n    }`))[0];

test('unchanged message groups keep the same DOM node and open menu', () => {
    const old = { dataset: { messageGroupSignature: 'same' }, openMenu: true };
    const stable = runInNewContext(extract('stableMessageGroup') + '; stableMessageGroup', {
        previousMessageGroups: new Map([['group', old]]),
        renderMessageGroup() { throw new Error('Unchanged messages must not be rebuilt'); }
    });
    assert.equal(stable('group', 'same', []), old);
    assert.equal(old.openMenu, true);
});

test('edited messages or changed permissions rebuild only the affected group', () => {
    const old = { dataset: { messageGroupSignature: 'before' } };
    const replacement = { dataset: {} };
    let retained;
    const stable = runInNewContext(extract('stableMessageGroup') + '; stableMessageGroup', {
        previousMessageGroups: new Map([['group', old]]),
        retainImagesDuringRender(roots, render) { retained = roots[0]; return render(); },
        renderMessageGroup() { return replacement; }
    });
    assert.equal(stable('group', 'after', []), replacement);
    assert.equal(retained, old);
    assert.equal(replacement.dataset.messageGroupSignature, 'after');
});

test('avatar redraw reuses the loaded image immediately, before an expiring URL refresh', () => {
    const img = { getAttribute: () => 'old-signed-url' };
    const target = { kind: 'profile', uniqueId: 'U-test' };
    const old = { dataset: { imageTarget: JSON.stringify(target) }, querySelector: () => img };
    const root = { querySelectorAll: () => [old] };
    const fresh = { dataset: {}, replaceChildren(value) { this.image = value; } };
    const state = { cloud: { request: () => new Promise(() => {}) }, auth: { userId: 'actor' }, imageRequests: new Map() };
    const render = runInNewContext('let retainedImages = new Map();' + extract('retainImagesDuringRender')
        + '\n' + extract('attachImage') + '; (root, node, target) => retainImagesDuringRender([root], () => attachImage(node, target))',
        { state, memberStatuses: new Map() });
    render(root, fresh, target);
    assert.equal(fresh.image, img);
});

test('transient presence failure retains the last known status', async () => {
    const statuses = new Map([['U-test', 'online']]);
    const refresh = runInNewContext('let presenceRefreshAt = 0, presenceRequest = null;'
        + 'async ' + extract('refreshPresence') + '; refreshPresence', {
        state: { auth: { userId: 'actor' }, cloud: { request: () => Promise.reject(new Error('temporary')) } },
        memberStatuses: statuses, document: { querySelectorAll: () => [] }, paintPresence() {}
    });
    await refresh(true);
    assert.equal(statuses.get('U-test'), 'online');
});
