import test from 'node:test';import assert from 'node:assert/strict';
import {dateKST,signals,status,periods,sessionProblem,previous,esc} from '../docs/core.mjs';
test('KST midnight',()=>assert.equal(dateKST(new Date('2026-12-06T15:00:00Z')),'2026-12-07'));
test('checks distinguish unknown, missing and unused',()=>{
 const r={ssids:['EXAM'],ssidsByBand:{'24':['EXAM24'],'5':[],'6':[]}},n={bands:{'24':{path:'a',ssid:'EXAM24',dbm:-78,channel:6},'5':{visibility:'absent'},'6':{visibility:'not_applicable'}}},p={bands:{'24':{ssid:'EXAM24',dbm:-64,channel:1}}};
 const x=signals(n,p,r);assert.equal(x.length,4);assert.equal(status(n,x),'attention');assert.equal(status(n),'ok');assert.equal(status({bands:{'24':{path:'a'}}}),'partial');assert.equal(status({bands:{'24':{visibility:'unknown'}}}),'empty');
});
test('different SSID does not produce channel or signal comparison',()=>assert.equal(signals({bands:{'5':{ssid:'B',dbm:-70,channel:44}}},{bands:{'5':{ssid:'A',dbm:-52,channel:40}}},{ssids:[]}).length,0));
test('only a previous real record in same room is selected',()=>{
 const s=[{id:'a',date:'2026-12-07',start:'08:00',title:'1'},{id:'b',date:'2026-12-07',start:'09:00',title:'2'},{id:'c',date:'2026-12-07',start:'10:00',title:'3'}];
 const r=[{roomId:'r',sessionId:'a',bands:{'5':{path:'1'}}},{roomId:'other',sessionId:'b',bands:{'5':{path:'2'}}},{roomId:'r',sessionId:'b',bands:{'5':{path:''}}}];assert.equal(previous(r,s,s[2],'r').sessionId,'a');
});
test('period validation and markup escaping',()=>{assert.equal(periods('1교시,09:00,09:50\n2교시,10:00,10:50').length,2);assert.throws(()=>periods('1교시,11:00,10:00'));assert.ok(sessionProblem('2026-02-31','09:00','10:00'));assert.equal(esc('<img onerror="x">'),'&lt;img onerror=&quot;x&quot;&gt;');});

test('five-minute options preserve exact manual times and add a 50-minute period',async()=>{
 const {normalizeTime,defaultEndTime,timeMinutes,periods}=await import('../docs/core.mjs');
 assert.deepEqual(timeMinutes,['00','05','10','15','20','25','30','35','40','45','50','55']);
 assert.equal(normalizeTime('0913'),'09:13');
 assert.equal(normalizeTime('9:13'),'09:13');
 assert.equal(normalizeTime('09:60'),'');
 assert.equal(defaultEndTime('09:13'),'10:03');
 assert.equal(defaultEndTime('23:30'),'');
 assert.deepEqual(periods('1교시,0913\n2교시,10:20,11:07'),[{title:'1교시',start:'09:13',end:'10:03'},{title:'2교시',start:'10:20',end:'11:07'}]);
});

test('routine edits preserve an AI report; measurement changes retain it as stale',async()=>{
 const {preserveAnalysis,status}=await import('../docs/core.mjs');
 const b={path:'unchanged',ssid:'EXAM',channel:6,dbm:-57,visibility:'visible'};
 const ai={level:'attention',summary:'이전 분석',text:'판독 결과'};
 const row={ai,notes:'메모 이전',bands:{24:{...b,readings:[]}}};
 assert.equal(preserveAnalysis(row,{24:b}),ai);
 const stale=preserveAnalysis(row,{24:{...b,dbm:-71}});
 assert.deepEqual(stale,{...ai,stale:true});
 assert.equal(preserveAnalysis({...row,ai:stale},{24:b}),stale);
 assert.equal(status(row),'attention');
 assert.equal(status({...row,ai:stale}),'partial');
});

test('trashed sessions are not counted as prior Wi-Fi observations',()=>{
 const early={id:'old',date:'2026-12-07',start:'09:00',title:'1교시'};
 const now={id:'new',date:'2026-12-07',start:'10:00',title:'2교시'};
 const record={sessionId:'old',roomId:'room',bands:{24:{path:'old-image'}}};
 assert.equal(previous([record],[early,now],now,'room'),record);
 assert.equal(previous([record],[{...early,deletedAt:'2026-12-07T15:00:00Z'},now],now,'room'),null);
});

test('date navigation steps between registered dates and stops at both ends',async()=>{
 const {adjacentDate}=await import('../docs/core.mjs');
 const dates=['2026-12-08','2026-12-03','2026-12-01','2026-12-03'];
 assert.equal(adjacentDate(dates,'2026-12-01',-1),null);
 assert.equal(adjacentDate(dates,'2026-12-01',1),'2026-12-03');
 assert.equal(adjacentDate(dates,'2026-12-07',-1),'2026-12-03');
 assert.equal(adjacentDate(dates,'2026-12-07',1),'2026-12-08');
 assert.equal(adjacentDate(dates,'2026-12-08',1),null);
 assert.equal(adjacentDate([],'2026-12-07',-1),null);
});
