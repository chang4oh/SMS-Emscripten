import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const source = readFileSync(new URL('../supabase/functions/chat-api/index.ts', import.meta.url), 'utf8');
function extract(name) {
    const match = source.match(new RegExp(`(?:async )?function ${name}\\([^]*?\\n}`));
    assert.ok(match, `Missing function ${name}`);
    return stripTypeScriptTypes(match[0]);
}
function fixture(data = { user_id: 'target' }, error = null) {
    const calls = [];
    const query = {};
    for (const method of ['from', 'select', 'eq', 'is']) {
        query[method] = (...args) => { calls.push([method, ...args]); return query; };
    }
    query.maybeSingle = async () => ({ data, error });
    const context = {
        admin: query, PROFILE_FIELDS: 'safe-profile-fields',
        UNIQUE_ID_PATTERN: /^U-[0-9A-F]{12}$/,
        RequestError: class extends Error { constructor(status, message) { super(message); this.status = status; } },
    };
    const lookup = runInNewContext([
        extract('normalizedText'), extract('profileForUniqueId'),
        extract('profileForFriendIdentifier'), 'profileForFriendIdentifier',
    ].join('\n'), context);
    return { lookup, calls };
}

test('matches the current name literally, with case and whitespace normalization', async () => {
    const { lookup, calls } = fixture();
    assert.equal((await lookup('  Alice\t Example  ')).user_id, 'target');
    assert.ok(calls.some(call => call[0] === 'eq' && call[1] === 'display_name_key' && call[2] === 'alice example'));
    assert.ok(calls.some(call => call[0] === 'is' && call[1] === 'deletion_requested_at' && call[2] === null));
});

test('keeps short Unique ID lookup compatible', async () => {
    const { lookup, calls } = fixture();
    await lookup(' u-abcdef123456 ');
    assert.ok(calls.some(call => call[0] === 'eq' && call[1] === 'unique_id' && call[2] === 'U-ABCDEF123456'));
    assert.ok(calls.some(call => call[0] === 'is' && call[1] === 'deletion_requested_at'));
});

test('does not treat SQL wildcard characters as search operators', async () => {
    const { lookup, calls } = fixture(null);
    assert.equal(await lookup('alice_%'), null);
    assert.ok(calls.some(call => call[0] === 'eq' && call[2] === 'alice_%'));
});

test('rejects invalid identifiers without querying accounts', async () => {
    for (const value of [null, undefined, 123, '', '   ', 'x'.repeat(41)]) {
        const { lookup, calls } = fixture();
        await assert.rejects(lookup(value), { status: 400 });
        assert.equal(calls.length, 0);
    }
});

test('returns no match for missing or filtered accounts and hides database errors', async () => {
    assert.equal(await fixture(null).lookup('Removed Person'), null);
    await assert.rejects(fixture(null, { message: 'private database detail' }).lookup('Alice'), {
        status: 500, message: 'Could not find that person.',
    });
});

test('both deployed source variants stay identical', () => {
    assert.equal(source, readFileSync(new URL('../supabase/functions/chat-api/index-v2.ts', import.meta.url), 'utf8'));
});
