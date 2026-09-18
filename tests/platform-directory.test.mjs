import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const api = read('supabase/functions/chat-api/index.ts');
const backup = read('supabase/functions/chat-api/index-v2.ts');
const app = read('relay-app.js');

function functionSource(name, endMarker = '\n}\n') {
    const start = api.indexOf('function ' + name + '(');
    assert.notEqual(start, -1, name + ' should exist');
    const end = api.indexOf(endMarker, start);
    assert.notEqual(end, -1, name + ' should be complete');
    return api.slice(start, end + 2);
}

test('platform directory limits page size and keeps search literal', () => {
    class RequestError extends Error { constructor(status, message) { super(message); this.status = status; } }
    const source = stripTypeScriptTypes(
        functionSource('platformDirectoryPage') + '\n' + functionSource('platformDirectorySearch')
    );
    const context = runInNewContext(source + '; ({ platformDirectoryPage, platformDirectorySearch })', { RequestError, optionalText: value => value == null || value === '' ? null : String(value).trim() });
    assert.deepEqual(JSON.parse(JSON.stringify(context.platformDirectoryPage({ page: 2, limit: 25 }))), { page: 2, limit: 25, from: 50, to: 74 });
    assert.throws(() => context.platformDirectoryPage({ limit: 51 }), RequestError);
    assert.equal(context.platformDirectorySearch('relay_%'), 'relay');
});

test('directory endpoints are site-admin-only and do not expose direct messages or account email', () => {
    const usersStart = api.indexOf('async function listPlatformUsers(');
    const roomsStart = api.indexOf('async function listPlatformRooms(');
    const grantStart = api.indexOf('async function grantPlatformAdmin(');
    const users = api.slice(usersStart, roomsStart);
    const rooms = api.slice(roomsStart, grantStart);

    assert.ok(users.includes('await requirePlatformAdmin(user);'));
    assert.ok(rooms.includes('await requirePlatformAdmin(user);'));
    assert.ok(rooms.includes(".eq('room_kind', 'community')"));
    assert.ok(!rooms.includes("from('messages')"));
    assert.ok(!rooms.includes("from('direct_conversations')"));
    assert.ok(!users.includes('auth.admin'));
    assert.ok(!users.includes('email'));
    assert.ok(api.includes("case 'list_platform_users'"));
    assert.ok(api.includes("case 'list_platform_rooms'"));
});

test('admin UI presents a paginated directory with account safety and server closure actions', () => {
    assert.ok(app.includes('function renderPlatformDirectoryPanel()'));
    assert.ok(app.includes('state.cloud.listPlatformUsers'));
    assert.ok(app.includes('state.cloud.listPlatformRooms'));
    assert.ok(app.includes("'platform_safety'"));
    assert.ok(app.includes('closeRoomAsPlatformAdmin'));
    assert.ok(app.includes('Direct conversations and message contents stay private.'));
});

test('Relay static pages initialize Vercel Analytics and keep the edge-function backup identical', () => {
    for (const page of ['index.html', 'privacy.html', 'terms.html']) {
        const html = read(page);
        assert.ok(html.includes('window.va = window.va || function'));
        assert.ok(html.includes('src="/_vercel/insights/script.js"'));
    }
    assert.equal(api, backup);
});
