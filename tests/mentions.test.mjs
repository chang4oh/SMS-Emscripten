import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
const source = readFileSync(new URL('../relay-app.js', import.meta.url), 'utf8');
const extract = name => source.match(new RegExp(`function ${name}\\([^]*?\\n    }`))[0];
const query = runInNewContext(extract('mentionQuery') + '; mentionQuery');
const candidates = runInNewContext(extract('mentionCandidates') + '; mentionCandidates');
test('mention trigger supports names and caret position but not email addresses', () => {
    assert.equal(query('hello @GPT', 10).query, 'gpt');
    assert.equal(query('hi @Jane Doe', 12).query, 'jane doe');
    assert.equal(query('mail@example.com', 16), null);
    assert.equal(query('@GPT trailing', 4).end, 4);
    assert.equal(query('plain text', 10), null);
});
test('enabled AI precede registered members and filter by name or handle', () => {
    const ai = [{ display_name: 'GPT nano', handle: 'nano_123', enabled: true }, { display_name: 'Paused', handle: 'paused', enabled: false }];
    const members = [{ display_name: 'Jane Doe', unique_id: 'U-123', account_kind: 'registered' }, { display_name: 'Old', account_kind: 'legacy' }];
    assert.deepEqual(Array.from(candidates(ai, members), item => item.kind), ['AI', 'Member']);
    assert.equal(candidates(ai, members, 'nano_')[0].handle, 'nano_123');
    assert.equal(candidates(ai, members, 'jane')[0].handle, 'Jane Doe');
    assert.equal(candidates(ai, members, 'missing').length, 0);
});
