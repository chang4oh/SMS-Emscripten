import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
const source = readFileSync(new URL('../relay-app.js', import.meta.url), 'utf8');
const extract = name => source.match(new RegExp(`function ${name}\\([^]*?\\n    }`))[0];
const friends = runInNewContext(extract('filterFriends') + '; filterFriends');
const inbox = runInNewContext(extract('filterInboxEntries') + '; filterInboxEntries');
const friend = (name, status, id = 'U-123') => ({ display_name: name, status, unique_id: id });
const entry = (id, unread = 0, kind = 'community') => ({ room: { name: 'Test server', kind }, channel: { id: String(id), name: 'general' }, unreadCount: unread, lastMessageAt: new Date(id * 60000).toISOString() });
test('friends and requests are separate; names sort without mutating the source', () => {
    const input = [friend('Zoe', 'accepted'), friend('Alex', 'pending'), friend('Ben', 'accepted')];
    assert.deepEqual(Array.from(friends(input, 'accepted', ''), x => x.display_name), ['Ben', 'Zoe']);
    assert.deepEqual(Array.from(friends(input, 'pending', ''), x => x.display_name), ['Alex']);
    assert.equal(input[0].display_name, 'Zoe');
});
test('friend search matches literal name or ID, ignoring case and outside whitespace', () => {
    const input = [friend('A% B', 'accepted', 'U-ABC'), friend('Other', 'accepted')];
    assert.equal(friends(input, 'accepted', '  u-abc ').length, 1);
    assert.equal(friends(input, 'accepted', '%').length, 1);
    assert.equal(friends(input, 'accepted', 'missing').length, 0);
});
test('inbox retains more than twelve conversations in newest-first order', () => {
    const input = Array.from({ length: 45 }, (_, index) => entry(index));
    const result = inbox(input, 'all', '');
    assert.equal(result.length, 45);
    assert.equal(result[0].channel.id, '44');
    assert.equal(input[0].channel.id, '0');
});
test('unread filter excludes zero, invalid and negative counts', () => {
    const input = [entry(1, 0), entry(2, '2'), entry(3, -1), entry(4, 'invalid')];
    assert.deepEqual(Array.from(inbox(input, 'unread', ''), x => x.channel.id), ['2']);
});
test('inbox search matches server/channel names but not hidden direct channel names', () => {
    const input = [entry(1), entry(2, 1, 'direct')];
    assert.equal(inbox(input, 'all', 'GENERAL').length, 1);
    assert.equal(inbox(input, 'all', ' test server ').length, 2);
    assert.equal(inbox(input, 'all', 'unknown').length, 0);
});
test('empty conversations are omitted but unread entries survive missing timestamps', () => {
    const input = [{ ...entry(1), lastMessageAt: null }, { ...entry(2, 1), lastMessageAt: null }];
    const result = inbox(input, 'all', '');
    assert.equal(result.length, 1); assert.equal(result[0].channel.id, '2');
});

function uiFixture() {
    const nodes = [];
    const element = (tag, options = {}, children = []) => {
        const node = { tag, ...options, dataset: {}, children: [...children], listeners: {},
            append(...items) { this.children.push(...items); },
            replaceChildren(...items) { this.children = items; },
            addEventListener(name, handler) { this.listeners[name] = handler; },
            setAttribute(name, value) { this[name] = value; },
            querySelectorAll(tag) { return this.children.filter(child => child.tag === tag); } };
        if (options['data-filter']) node.dataset.filter = options['data-filter'];
        nodes.push(node); return node;
    };
    const context = { element,
        button: (text, className, onClick, options = {}) => element('button', { text, className, onClick, ...options }),
        state: { friends: [], rooms: Array.from({ length: 45 }, (_, i) => ({ id: String(i), name: 'Server ' + i })), inboxView: { filter: 'all', query: '', limit: 20 } },
        dom: { view: element('main') },
        roomChannels: room => [{ id: room.id, name: 'general' }],
        inboxEntryFor: room => ({ unreadCount: Number(room.id) % 2, lastMessageAt: new Date(Number(room.id) * 60000).toISOString() }),
        filterInboxEntries: inbox, friendRow: () => element('article'),
        formatDate: String, selectChannel: () => {}, emptyState: (_, title) => element('p', { text: title }) };
    const render = runInNewContext(extract('initials') + '\n' + extract('renderInboxView') + '; renderInboxView', context);
    render();
    return { nodes, state: context.state };
}
test('Show more exposes every rendered inbox page and then hides itself', () => {
    const { nodes } = uiFixture();
    const more = nodes.find(node => node.text === 'Show more');
    const count = nodes.find(node => node.role === 'status');
    assert.equal(count.textContent, 'Showing 20 of 45 conversations');
    more.onClick(); assert.equal(count.textContent, 'Showing 40 of 45 conversations');
    more.onClick(); assert.equal(count.textContent, 'Showing 45 of 45 conversations');
    assert.equal(more.hidden, true);
});
test('inbox filters and search reset pagination without replacing the search input', () => {
    const { nodes, state } = uiFixture();
    nodes.find(node => node.text === 'Show more').onClick();
    const unread = nodes.find(node => node.text === 'Unread');
    unread.onClick();
    assert.equal(state.inboxView.filter, 'unread');
    assert.equal(state.inboxView.limit, 20);
    assert.equal(unread['aria-pressed'], 'true');
    const search = nodes.find(node => node.ariaLabel === 'Search inbox');
    search.value = 'Server 43'; search.listeners.input();
    assert.equal(nodes.find(node => node.role === 'status').textContent, 'Showing 1 of 1 conversations');
    assert.equal(nodes.filter(node => node.ariaLabel === 'Search inbox').length, 1);
});
