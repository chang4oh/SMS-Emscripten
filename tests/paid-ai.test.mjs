import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
const source = readFileSync(new URL('../supabase/functions/chat-api/index.ts', import.meta.url),'utf8');
const code = stripTypeScriptTypes(source.slice(source.indexOf('const PAID_AI_MODELS'),source.indexOf('async function processAiReplyJobs')));
function fixture({key='test-only', reserve=true, broken=false}={}) {
  const calls=[];
  const context={TextEncoder,AbortSignal,RequestError:Error,Deno:{env:{get:()=>key}},console,
    admin:{rpc:async(name,args)=>{calls.push({name,args});return {data:reserve,error:null};}},
    fetch:async(url,options)=>{calls.push({url,body:JSON.parse(options.body)});if(broken)throw Error('network');return {ok:true,json:async()=>({choices:[{message:{content:'Hello from test'}}],usage:{prompt_tokens:100,completion_tokens:20}})}},
  };
  return {calls, reply:runInNewContext(code+'; paidAiReply',context)};
}
const job={job_id:'job',ai_model:'gpt-4.1-nano',ai_display_name:'Helper',trigger_body:'Hello'};
test('paid call reserves budget first and records model usage',async()=>{
  const {calls,reply}=fixture();assert.equal(await reply(job,'lease'),'Hello from test');
  assert.equal(calls[0].name,'reserve_ai_request');assert.equal(calls[1].body.model,'gpt-4.1-nano');
  assert.equal(calls[1].body.max_completion_tokens,1024);assert.equal(calls[1].body.store,false);
  assert.equal(calls[2].name,'record_ai_request');assert.equal(calls[2].args.p_cost,0.000018);
});
test('budget exhaustion and absent key never call provider',async()=>{
  for(const options of [{reserve:false},{key:''}]){const {calls,reply}=fixture(options);await reply(job,'lease');assert.ok(!calls.some(c=>c.url));}
});
test('provider failure is not retried and retains reservation',async()=>{
  const {calls,reply}=fixture({broken:true});assert.match(await reply(job,'lease'),/not be retried/);
  assert.equal(calls.filter(c=>c.url).length,1);assert.equal(calls.at(-1).args.p_outcome,'failed');
});
test('unapproved models cannot call provider',async()=>{
  const {calls,reply}=fixture();await assert.rejects(reply({...job,ai_model:'expensive-model'},'lease'));assert.equal(calls.length,0);
});
