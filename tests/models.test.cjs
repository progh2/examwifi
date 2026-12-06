const {test}=require('node:test');
const assert=require('node:assert/strict');
const {listModels}=require('../functions/models.cjs');
const apiKey='fake-key-for-unit-tests';
test('OpenAI lists only image-analysis models actually returned for the key',async()=>{
 const ids=['gpt-4.1-mini','gpt-4.1-mini','gpt-6.2-sol','gpt-6-luna','gpt-5.6-terra','gpt-5.4-mini-2026-03-17','gpt-image-2','gpt-4o-mini-tts','gpt-5.3-codex','gpt-6-cyber','o1-mini','text-embedding-3-small'];
 const entries=await listModels({provider:'openai',apiKey},async(url,options)=>{
   assert.equal(url,'https://api.openai.com/v1/models');assert.equal(options.headers.Authorization,'Bearer '+apiKey);
   assert.equal(options.body,undefined);
   return {ok:true,json:async()=>({data:ids.map(id=>({id}))})};
 });
 assert.deepEqual(entries.map(x=>x.id).sort(),['gpt-4.1-mini','gpt-5.4-mini-2026-03-17','gpt-5.6-terra','gpt-6-luna','gpt-6.2-sol']);
});
test('Claude uses image capabilities and pagination, excluding retired models',async()=>{
 const c=(id,supported,lifecycle='active')=>({id,lifecycle,capabilities:{image_input:{supported}}});
 const entries=await listModels({provider:'anthropic',apiKey},async(url,options)=>{
   assert.equal(options.headers['x-api-key'],apiKey);
   const next=new URL(url).searchParams.get('after_id');
   return {ok:true,json:async()=>next?{data:[c('claude-future',true),c('claude-retired',true,'retired')]}:{data:[c('claude-text-only',false),{id:'claude-haiku-4-5'}],has_more:true,last_id:'claude-haiku-4-5'}};
 });
 assert.deepEqual(entries.map(x=>x.id).sort(),['claude-future','claude-haiku-4-5']);
});
test('key validation and errors never echo key or upstream bodies',async()=>{
 await assert.rejects(()=>listModels({provider:'openai',apiKey:'short'},()=>assert.fail()),{code:'INVALID'});
 await assert.rejects(()=>listModels({provider:'openai',apiKey},async()=>({status:401,text:()=>assert.fail()})),{code:'UPSTREAM_AUTH',message:'AI model lookup failed'});
});
