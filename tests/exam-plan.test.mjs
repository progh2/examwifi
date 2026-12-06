import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parsePlan,compilePlan,templateText} from '../docs/exam-plan.mjs';
const state={rooms:[],sessions:[],assignments:[]};
let n=0;const id=()=>String(++n);
test('CSV, Markdown and Excel tabs work without AI',()=>{
 for(const f of ['csv','md']){
  const data=parsePlan(templateText('2026-12-07',f));
  assert.equal(data.length,3);
  assert.equal(data[2].subject,'시험없음');
  assert.equal(data[0].chief,'예시 정감독');
  assert.equal(compilePlan(data,state,id).preview[1].slot.end,'10:55');
 }
 const tab=parsePlan('시험일\t교시\t시작 시간\t시험실\t시험 과목\t부감독\n2026.12.7.\t1\t0913\t101\t국어\t예시');
 assert.equal(tab[0].title,'1교시');assert.equal(tab[0].start,'09:13');assert.equal(tab[0].assistant,'예시');
 const quote=parsePlan('날짜,교시,시작,시험실,과목\n2026-12-07,1교시,09:13,101,"자료, 처리"');
 assert.equal(quote[0].subject,'자료, 처리');
});
test('dates and per-room assignments have independent keys and preserve existing fields',()=>{
 const dates=parsePlan('날짜,교시,시작,시험실,과목,정감독\n2026-12-07,1교시,0913,101,국어,갑\n2026-12-07,1교시,,102,영어,을\n2026-12-08,1교시,1000,101,수학,병');
 const result=compilePlan(dates,state,id);
 assert.equal(result.preview[0].slot.id,result.preview[1].slot.id);
 assert.notEqual(result.preview[0].slot.id,result.preview[2].slot.id);
 assert.equal(result.preview[2].slot.start,'10:00');
 assert.equal(result.ops.filter(x=>x.collection==='examAssignments').length,3);
 const update=parsePlan('날짜,교시,시작,시험실,과목,부감독\n2026-12-07,1교시,,101,,이름');
 const before={sessions:[result.preview[0].slot],rooms:[result.preview[0].room],assignments:[result.preview[0].assignment]};
 const next=compilePlan(update,before,id);
 assert.equal(next.ops.length,1);
 assert.equal(next.ops[0].row.chief,'갑');
 assert.equal(next.ops[0].row.subject,'국어');
 assert.equal(next.ops[0].row.assistant,'이름');
});
test('invalid dates, extra CSV columns, inconsistent times, duplicates are rejected',()=>{
 const go=s=>compilePlan(parsePlan('날짜,교시,시작,시험실\n'+s),state,id);
 assert.throws(()=>go('2026-02-30,1교시,0900,101'),/날짜/);
 assert.throws(()=>go('2026-12-07,1교시,0900,101\n2026-12-07,1교시,0905,102'),/서로 달라요/);
 assert.throws(()=>go('2026-12-07,1교시,0900,101\n2026-12-07,1교시,0900,101'),/중복/);
 assert.throws(()=>go('2026-12-07,1교시,0900,101,국어'),/열이 많아요/);
});
