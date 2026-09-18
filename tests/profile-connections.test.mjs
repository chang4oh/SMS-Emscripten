import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../supabase/functions/chat-api/index.ts',import.meta.url),'utf8');
const app=readFileSync(new URL('../relay-app.js',import.meta.url),'utf8');
const code=stripTypeScriptTypes(source.match(/function validatedSocialLinks\([^]*?\n}/)[0]);
class RequestError extends Error {constructor(status,message){super(message);this.status=status;}}
const validate=runInNewContext(code+';validatedSocialLinks',{URL,RequestError});
test('public profile links require HTTPS and never accept embedded credentials',()=>{
  for(const value of [null,['javascript:alert(1)'],['http://example.com'],['https://name:secret@example.com'],['/relative'],['a','b','c','d']])assert.throws(()=>validate(value));
});
test('public links normalize and deduplicate without fetching URLs',()=>{
  assert.deepEqual(Array.from(validate(['https://github.com/example','https://github.com/example'])),['https://github.com/example']);
  assert.deepEqual(Array.from(validate([])),[]);
});
test('public links do not expose sign-in providers or account emails',()=>{
  const fn=source.match(/async function getProfile\([^]*?\n}/)[0];
  assert.ok(!fn.includes('identity.user.email'));
  assert.ok(!fn.includes('getUserById'));
  assert.ok(!fn.includes('linked_accounts'));
  assert.ok(fn.includes('ownFriendIds.has(id)'));
  assert.ok(fn.includes('ownRoomIds.has(id)'));
});
test('profiles use a description and plain Links, not provider-verification labels',()=>{
  assert.ok(source.includes('function normalizedProfileDescription'));
  assert.ok(source.includes('changes.profile_description'));
  assert.ok(app.includes("text:'Links'"));
  assert.ok(app.includes('profileDescription'));
  assert.ok(!app.includes('Verified sign-in'));
  assert.ok(!app.includes('Unverified link'));
});
