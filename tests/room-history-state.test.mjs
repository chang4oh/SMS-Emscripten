import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const source = readFileSync(new URL('../relay-app.js', import.meta.url), 'utf8');
const match = source.match(/function roomHistoryPresentation\([^]*?\n    }/);
assert.ok(match);
const presentation = runInNewContext(match[0] + '; roomHistoryPresentation');

test('unopened room shows loading instead of an empty welcome', () => {
    assert.equal(presentation(undefined, 0), 'loading');
});
test('loaded empty room shows the welcome', () => {
    assert.equal(presentation({ next: null }, 0), 'ready');
});
test('refresh shows loading alongside retained messages', () => {
    assert.equal(presentation({ initialLoading: true }, 12), 'loading');
});
test('failure has a distinct state even with cached messages', () => {
    for (const count of [0, 12]) assert.equal(presentation({ initialError: true }, count), 'error');
});
test('older-page loading does not hide an already loaded conversation', () => {
    assert.equal(presentation({ loading: true, next: { id: 'older' } }, 12), 'ready');
});
