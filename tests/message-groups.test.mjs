import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
const source = readFileSync(new URL('../relay-app.js', import.meta.url), 'utf8');
const code = source.match(/function groupConsecutiveMessages\([^]*?\n    }/)[0];
const group = runInNewContext(code + '; groupConsecutiveMessages');
const message = (id, minutes = 0, kind = 'user') => ({ authorUniqueId: id, authorDisplayName: 'Same name', messageKind: kind, createdAt: new Date(minutes * 60000).toISOString() });
test('consecutive messages from the same identity share one group', () => assert.equal(group([message('a'), message('a', 1)]).length, 1));
test('different identities and AI identities do not merge by display name', () => {
    assert.equal(group([message('a'), message('b')]).length, 2);
    assert.equal(group([message('a'), message('a', 0, 'ai_user')]).length, 2);
    assert.equal(group([message(null), message(null)]).length, 2);
});
test('time gaps and interleaved authors start new groups', () => {
    assert.equal(group([message('a'), message('a', 61 / 60)]).length, 2);
    assert.equal(group([message('a'), message('a', 6)]).length, 2);
    assert.equal(group([message('a'), message('b', 1), message('a', 2)]).length, 3);
});
