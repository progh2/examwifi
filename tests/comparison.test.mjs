import {test} from 'node:test';
import assert from 'node:assert/strict';
import {comparisonSlots,comparisonLines,hasComparisonData,comparisonReferences,withComparisons} from '../docs/comparison.mjs';
const slot=(id,start,kind='exam',date='2090-12-10',more={})=>({id,date,start,title:id,kind,...more});
const reading=(ssid,dbm=-56,channel=6,truncated=false)=>({ssid,dbm,channel,truncated});
const capture=readings=>({bands:{24:{ssid:readings[0]?.ssid,readingsJson:JSON.stringify(readings)}}});
test('the last tests before first exam are eligible and the immediately preceding exam is distinct',()=>{
 const monday='2090-12-09', current=slot('3교시','11:00');
 const slots=[slot('전날 고사','12:00','exam',monday),slot('전날 테스트','17:00','test',monday),
  slot('첫 사전점검','08:00','test'),slot('1교시','09:00'),slot('중간 테스트','09:55','test'),slot('2교시','10:00'),current,
  slot('휴지통','10:40','exam',undefined,{deletedAt:'old'}),slot('아카이브','10:45','exam',undefined,{archived:true})];
 const refs=comparisonSlots(slots,current);
 assert.deepEqual(refs.baseline.map(s=>s.id),['첫 사전점검','전날 테스트']);
 assert.equal(refs.previous.id,'2교시');
 assert.equal(comparisonSlots(slots,slots[3]).previous,null);
});
test('compare only names that are complete and from the same band; never infer from representative-only',()=>{
 const row=capture([reading('학교망',-51),reading('주변',-73),reading('잘림…',-55,6,true)]);
 const scans=[{band:'24',state:'observed',readings:[reading('학교망',-66,11),reading('주변'),reading('잘림-추가'),reading('새관측'),reading('새로…',-55,6,true)]},{band:'5',state:'observed',readings:[reading('새관측-다른대역')]}];
 const out=comparisonLines({slot:slot('사전','08:00','test'),row},scans).join('\n');
 assert.match(out,/동일 SSID 2개/);assert.match(out,/새관측\./);
 assert.match(out,/15 dB 하락/);assert.match(out,/채널 6 → 11/);
 assert.doesNotMatch(out,/새로…|새관측-다른대역|잘림-추가/);
 const manual=comparisonLines({slot:slot('사전','08:00','test'),row:{bands:{24:reading('학교망',-51)}}},scans).join('\n');
 assert.match(manual,/대표 SSID만/);assert.doesNotMatch(manual,/새관측/);
 assert.equal(hasComparisonData({bands:{24:{path:'saved.jpg'}}}),false);
});
test('the saved report includes both references and removes the legacy comparison',()=>{
 const slots=[slot('사전','08:00','test'),slot('1교시','09:00'),slot('2교시','10:00')];
 const rows=[{sessionId:'사전',roomId:'r',...capture([reading('집 공유기')])},
  {sessionId:'1교시',roomId:'another',...capture([reading('다른교실')])}];
 const refs=comparisonReferences(slots,rows,slots[2],'r');
 const readings={'24':[reading('집 공유기'),reading('새 네트워크')]};
 const out=withComparisons('[직전 점검과 비교]\n옛 비교 내용\n\n[권장 조치]\n다시 측정',readings,refs);
 assert.match(out,/\[사전점검과 비교\]\n2090-12-10 사전/);
 assert.match(out,/\[직전 교시와 비교\]\n2090-12-10 1교시[\s\S]*판독값이 없어요/);
 assert.match(out,/새 네트워크/);assert.match(out,/다시 측정/);
 assert.doesNotMatch(out,/옛 비교 내용|다른교실/);
 assert.match(withComparisons('',readings,{baseline:null,previous:null}),/등록된 비교 교시가 없어요/);
});
