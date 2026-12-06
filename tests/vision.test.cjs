const {test}=require('node:test'),assert=require('node:assert/strict');
const {buildVision,runVision,reportFrom,normalizeScans,incomingImages}=require('../functions/vision.cjs');
const scan=(index,band,state='observed',readings=[])=>({index,band,state,readings});
const first={ssid:'School_EX…',channel:6,dbm:-61,truncated:true};
const report={level:'normal',summary:'근거가 제한적이에요.',findings:['한 대역에서만 관측됐어요.'],deviceHints:['Samsung StickVacuum — 청소기 연결 설정용일 가능성.'],comparison:'비교 기록 없음.',actions:['같은 자리에서 재측정하세요.'],limitations:'연결 상태는 별도 확인.',scans:[scan(1,'6','empty'),scan(2,'24','observed',[first])]};
const args={provider:'anthropic',model:'claude-sonnet-5-5',apiKey:'mock-key-only',images:['test','test'],expectedBands:['6','24']};
test('Sonnet schema response returns structured readings and a human report',async()=>{
 const out=await runVision(args,async(url,opt)=>{
  const body=JSON.parse(opt.body);
  assert.equal(body.output_config.format.type,'json_schema');
  assert.ok(body.max_tokens>1800);
  assert.equal(body.messages[0].content.filter(x=>x.type==='image').length,2);
  return {ok:true,json:async()=>({stop_reason:'end_turn',content:[{type:'text',text:JSON.stringify(report)}]})};
 });
 assert.deepEqual(out.readings,{'6':[],'24':[first]});
 assert.ok(out.text.includes('[권장 조치]'));
 assert.ok(out.text.includes('[SSID로 추정되는 기기]'));
 assert.ok(out.text.includes('청소기 연결 설정용일 가능성'));
 assert.ok(!out.text.includes('{"level"'));
});
test('Never return raw or cut off Claude/OpenAI output as a report',async()=>{
 for(const [provider,payload] of [['anthropic',{stop_reason:'max_tokens'}],['openai',{status:'incomplete'}]]){
  await assert.rejects(()=>runVision({...args,provider},async()=>({ok:true,json:async()=>payload})),{code:'TRUNCATED'});
 }
 await assert.rejects(()=>runVision(args,async()=>({ok:true,json:async()=>({content:[{type:'text',text:'{"scans": ['}]})})),{code:'FORMAT'});
 assert.equal(buildVision({...args,provider:'openai'}).body.text.format.strict,true);
});
test('Batch classification uses photo indexes and cannot bind ambiguous or malformed rows',()=>{
 const got=normalizeScans([scan(3,'6','empty',[first]),scan(1,'24','observed',[first,{ssid:'Alt',channel:999,dbm:1}]),scan(2,'5'),scan(2,'5')],3);
 assert.deepEqual(got.map(x=>x.band),['24','unknown','6']);
 assert.deepEqual(got[0].readings[1],{ssid:'Alt',channel:null,dbm:null,truncated:false});
 assert.deepEqual(got[2].readings,[]);
 assert.equal(reportFrom(report,['24','5']).level,'insufficient');
 assert.deepEqual(reportFrom(report,['24','5']).readings,{});
 const b=Buffer.from([255,216,255,7,255,217]).toString('base64');
 assert.deepEqual(incomingImages([b]),[b]);
 assert.equal(incomingImages(['a','b']),null);
 assert.equal(incomingImages([b,b,b,b]),null);
});
