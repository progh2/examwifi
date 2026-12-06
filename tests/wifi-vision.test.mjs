import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bandAssignments,reportView,automaticReading,addReadings} from '../docs/wifi-vision.mjs';
test('out-of-order tabs are mapped by label; duplicates are left for review',()=>{
 assert.deepEqual(bandAssignments([{index:3,band:'5'},{index:1,band:'6'},{index:2,band:'24'}],3),['6','24','5']);
 assert.deepEqual(bandAssignments([{index:1,band:'6'},{index:2,band:'6'},{index:3,band:'5'}],3),['','','5']);
});
test('legacy reports recover readable text without exposing raw JSON',()=>{
 const data={summary:'한 대역 관측',text:'[2.4 GHz] 화면에 5개\n- 예시…\n\n[5 GHz] 판독 가능한 항목이 없'};
 const full=JSON.stringify({level:'insufficient',...data});
 const old=reportView({summary:'결과 형식 확인 필요',text:full.slice(0,-2)});
 assert.equal(old.summary,data.summary);
 assert.equal(old.body,data.text);
 assert.equal(old.sections.length,2);
 assert.equal(old.incomplete,true);
 assert.equal(reportView({text:full}).incomplete,false);
});
test('auto-fill prefers known SSID or a unique visible prefix and preserves manual inputs',()=>{
 const truncated={ssid:'EXAM-A…',channel:1,dbm:-62,truncated:true},full={ssid:'EXAM-B',channel:6,dbm:-73,truncated:false};
 assert.equal(automaticReading([truncated,full],['EXAM-A1','EXAM-B']),full);
 assert.equal(automaticReading([truncated,full],['EXAM-A1']),truncated);
 assert.equal(automaticReading([truncated,full],['EXAM-A1','EXAM-A2']),undefined);
 assert.equal(addReadings({ssid:'측정 교사',channel:11,dbm:-72},[truncated],[]).ssid,'측정 교사');
 assert.equal(addReadings({ssid:'',channel:null,dbm:null},[truncated],[]).ssid,'EXAM-A…');
});

test('display strongest first without removing any readings or mutating the capture',async()=>{
 const {strongestFirst}=await import('../docs/wifi-vision.mjs');
 const input=Array.from({length:24},(_,i)=>({ssid:'AP-'+i,dbm:i===2||i===4?null:-90+i}));
 input.push({ssid:'same strength',dbm:-67});
 const out=strongestFirst(input);
 assert.equal(out.length,input.length);
 assert.deepEqual(out.slice(0,2).map(a=>a.ssid),['AP-23','same strength']);
 assert.deepEqual(out.slice(-2).map(a=>a.ssid),['AP-2','AP-4']);
 assert.equal(input[0].ssid,'AP-0');
});
