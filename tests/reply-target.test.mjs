import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
const source = readFileSync(new URL('../supabase/functions/chat-api/index.ts', import.meta.url), 'utf8');
const code = stripTypeScriptTypes(source.match(/async function validatedReplyTarget\([^]*?\n}/)[0]);
const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
function fixture(data = { id }, error = null) {
    const calls = [];
    const query = {};
    for (const method of ['from', 'select', 'eq', 'is']) query[method] = (...args) => { calls.push([method, ...args]); return query; };
    query.maybeSingle = async () => ({ data, error });
    const validate = runInNewContext(code + '; validatedReplyTarget', {
        admin: query,
        requiredUuid(value) { assert.equal(value, id); return value; },
        RequestError: class extends Error { constructor(status, message) { super(message); this.status = status; } },
    });
    return { calls, validate };
}
test('ordinary messages do not perform reply lookups', async () => {
    const { calls, validate } = fixture();
    assert.equal(await validate(null, 'room', 'channel'), null);
    assert.equal(await validate(undefined, 'room', 'channel'), null);
    assert.equal(calls.length, 0);
});
test('reply target query is limited to this room, channel, and undeleted messages', async () => {
    const { calls, validate } = fixture();
    assert.equal(await validate(id, 'room', 'channel'), id);
    for (const expected of [['eq', 'id', id], ['eq', 'room_id', 'room'], ['eq', 'channel_id', 'channel'], ['is', 'deleted_at', null]]) {
        assert.ok(calls.some(call => JSON.stringify(call) === JSON.stringify(expected)));
    }
});
test('missing, deleted, or out-of-channel targets are rejected', async () => {
    await assert.rejects(fixture(null).validate(id, 'room', 'channel'), { status: 400 });
});
test('database errors fail closed without leaking details', async () => {
    await assert.rejects(fixture(null, { message: 'private' }).validate(id, 'room', 'channel'), { status: 500, message: 'Could not check the reply message.' });
});
