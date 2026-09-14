import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../supabase/functions/relay-bridge/index.ts', import.meta.url), 'utf8');
const functions = ['allowedOrigin', 'responseHeaders'].map(name =>
    stripTypeScriptTypes(source.match(new RegExp(`function ${name}\\([^]*?\\n}`))[0])).join('\n');
const headersFor = runInNewContext(functions + '; responseHeaders', { Headers });

test('production typing bridge accepts Supabase browser request headers', () => {
    const headers = headersFor(new Request('https://example.com', { headers: { origin: 'https://www.autonomycodelabs.com' } }));
    assert.equal(headers.get('access-control-allow-origin'), 'https://www.autonomycodelabs.com');
    for (const name of ['authorization', 'apikey', 'content-type', 'x-client-info']) {
        assert.ok(headers.get('access-control-allow-headers').split(', ').includes(name));
    }
});

test('typing bridge does not grant CORS to an unrelated website', () => {
    const headers = headersFor(new Request('https://example.com', { headers: { origin: 'https://untrusted.example' } }));
    assert.equal(headers.get('access-control-allow-origin'), null);
});
