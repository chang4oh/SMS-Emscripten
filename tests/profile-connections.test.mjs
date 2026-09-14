import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../supabase/functions/chat-api/index.ts',import.meta.url),'utf8');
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
test('public connections are explicit and do not expose account emails',()=>{
  const fn=source.match(/async function getProfile\([^]*?\n}/)[0];
  assert.ok(fn.includes('target.show_linked_accounts === true || target.user_id === user.id'));
  assert.ok(!fn.includes('identity.user.email'));
  assert.ok(fn.includes('ownFriendIds.has(id)'));
  assert.ok(fn.includes('ownRoomIds.has(id)'));
});
