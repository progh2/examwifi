import assert from 'node:assert/strict';
import {test} from 'node:test';
import {NO_EXAM,isNoExam,examSubject,classroomTone} from '../docs/exam-status.mjs';
import {parsePlan,compilePlan} from '../docs/exam-plan.mjs';
test('no-exam markers normalize, but a blank subject does not mean no exam',()=>{
 assert.equal(examSubject('시험없음'),NO_EXAM);
 assert.equal(examSubject('시험 없음'),NO_EXAM);
 assert.equal(isNoExam(''),false);
 assert.equal(isNoExam('시험없음 (보충)'),false);
});
test('class color depends on the class number, not the grade',()=>{
 for(const name of ['1-1','2-4','3-1','3학년 04반','4반'])assert.equal(classroomTone(name),'sky');
 for(const name of ['1-5','2-6','3-5','3-6','3학년 6반','６반'])assert.equal(classroomTone(name),'pink');
 for(const name of ['3-7','301','영어전용실'])assert.equal(classroomTone(name),'');
});
test('Markdown, CSV and Excel paste all write the explicit no-exam assignment',()=>{
 const examples=[
  '| 날짜 | 교시 | 시작 | 시험실 | 과목명 |\n| --- | --- | --- | --- | --- |\n| 2026-12-07 | 1교시 | 09:00 | 3-6 | 시험 없음 |',
  '날짜,교시,시작,시험실,시험 과목\n2026-12-07,1교시,09:00,3-6,시험없음',
  '날짜\t교시\t시작\t시험실\t시험과목\n2026-12-07\t1교시\t09:00\t3-6\t시험 없음',
 ];
 for(const sample of examples){
   let counter=0;
   const p=compilePlan(parsePlan(sample),{sessions:[],rooms:[],assignments:[]},()=>String(++counter));
   assert.equal(p.ops.find(o=>o.collection==='examAssignments').row.subject,NO_EXAM);
 }
});
