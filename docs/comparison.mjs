import {MAX_READINGS} from './record-readings.mjs?v=20261206o';
'use strict';
const labels={'24':'2.4 GHz','5':'5 GHz','6':'6 GHz'};
const active=s=>!s.archived&&!s.deletedAt;
const before=(a,b)=>a.date<b.date||(a.date===b.date&&a.start<b.start);
const sorted=(a,b)=>(b.date+'T'+b.start).localeCompare(a.date+'T'+a.start)||a.id.localeCompare(b.id);

// Use the first exam start as the cutoff so the baseline is stable throughout the date.
function comparisonSlots(sessions,current){
 const sameDay=sessions.filter(s=>active(s)&&s.kind==='exam'&&s.date===current.date);
 const first=[...sameDay,current].sort((a,b)=>a.start.localeCompare(b.start))[0];
 return {
  baseline:sessions.filter(s=>active(s)&&s.kind==='test'&&s.id!==current.id&&before(s,first)).sort(sorted),
  previous:current.kind==='exam'?sameDay.filter(s=>s.id!==current.id&&before(s,current)).sort(sorted)[0]??null:null
 };
}
const full=v=>typeof v?.ssid==='string'&&v.ssid.length>0&&v.ssid.length<=80&&v.truncated!==true&&!/(?:…|\.{3})$/.test(v.ssid);
const safe=s=>String(s??'').replace(/[\x00-\x1f\x7f]/g,' ').trim();
const finite=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
function historical(b){
 let saved=Array.isArray(b?.readings)?b.readings:[];
 if(typeof b?.readingsJson==='string'&&b.readingsJson.length<=6200){
  try{const x=JSON.parse(b.readingsJson);saved=Array.isArray(x)?x:[];}catch{saved=[];}
 }
 saved=saved.slice(0,MAX_READINGS);
 const by=new Map();
 for(const v of saved)if(full(v)&&!by.has(v.ssid))by.set(v.ssid,v);
 if(full(b)&&!saved.some(v=>v?.ssid===b.ssid&&!full(v))){
  const prior=by.get(b.ssid);
  by.set(b.ssid,{ssid:b.ssid,channel:b.channel??prior?.channel,dbm:b.dbm??prior?.dbm});
 }
 return {by,list:saved.some(full),partial:saved.filter(v=>v&&typeof v.ssid==='string'&&v.ssid&&!full(v))};
}
function hasComparisonData(record){
 return !!record&&Object.keys(labels).some(k=>historical(record.bands?.[k]).by.size>0);
}
function comparisonLines(ref,scans){
 if(!ref?.slot)return ['등록된 비교 교시가 없어요.'];
 const {slot,row}=ref;
 const lines=[safe(slot.date)+' '+safe(slot.title)+' ('+safe(slot.start)+')'];
 if(!hasComparisonData(row))return [...lines,'이 시험실에 비교할 SSID 판독값이 없어요. 사진만 있다면 해당 기록의 대역 판독 또는 AI 분석을 먼저 저장해 주세요.'];
 if(!scans.length)return [...lines,'현재 사진에서 비교 가능한 대역을 판독하지 못했어요.'];
 for(const scan of scans){
  const band=labels[scan.band], old=historical(row.bands?.[scan.band]);
  const current=scan.readings.filter(full);
  if(!old.by.size){lines.push(band+': 비교 기록에 같은 대역의 SSID 판독값이 없어요.');continue;}
  if(scan.state==='empty'){lines.push(band+': 현재 화면에 관측된 SSID가 없어요. 같은 자리에서 다시 측정해 보세요.');continue;}
  if(!current.length){lines.push(band+': 현재 화면에 이름이 온전히 판독된 SSID가 없어요.');continue;}
  let known=0;const added=[],changed=[];
  for(const now of new Map(current.map(v=>[v.ssid,v])).values()){
   const prior=old.by.get(now.ssid);
   if(!prior){
    if(old.list&&!old.partial.some(v=>{const p=v.ssid.replace(/(?:…|\.{3})$/,'');return p&&now.ssid.startsWith(p);}))added.push(safe(now.ssid));
    continue;
   }
   known++;
   const flags=[];
   if(finite(prior.dbm,-130,-1)&&finite(now.dbm,-130,-1)&&prior.dbm-now.dbm>=10)flags.push((prior.dbm-now.dbm)+' dB 하락');
   if(finite(prior.channel,1,233)&&finite(now.channel,1,233)&&prior.channel!==now.channel)flags.push('채널 '+prior.channel+' → '+now.channel);
   if(flags.length)changed.push(safe(now.ssid)+' ('+flags.join(', ')+')');
  }
  const short=items=>items.slice(0,3).join(', ')+(items.length>3?' 외 '+(items.length-3)+'개':'');
  let line=band+': 동일 SSID '+known+'개.';
  if(added.length)line+=' 이전 판독 목록에 없는 관측(재측정 후보): '+short(added)+'.';
  if(changed.length)line+=' 변화: '+short(changed)+'.';
  if(!old.list)line+=' 대표 SSID만 있어 새 관측 여부는 판단하지 않았어요.';
  lines.push(line);
 }
 return lines;
}

export function comparisonReferences(sessions,rows,current,roomId){
 const slots=comparisonSlots(sessions,current);
 const by=new Map(rows.filter(row=>row.roomId===roomId).map(row=>[row.sessionId,row]));
 const candidate=slots.baseline.find(slot=>hasComparisonData(by.get(slot.id)))??
  slots.baseline.find(slot=>by.has(slot.id));
 return {
  baseline:candidate?{slot:candidate,row:by.get(candidate.id)}:null,
  previous:slots.previous?{slot:slots.previous,row:by.get(slots.previous.id)}:null,
 };
}
export function withComparisons(text,readings,references){
 const scans=Object.keys(labels).flatMap(band=>Array.isArray(readings?.[band])?[{band,state:'observed',readings:readings[band]}]:[]);
 const olderHeading=new Set(['[직전 점검과 비교]','[사전점검과 비교]','[직전 교시와 비교]']);
 let skip=false;
 const rest=String(text??'').split(/\r?\n/).filter(line=>{
  if(/^\[[^\]]+\]$/.test(line.trim()))skip=olderHeading.has(line.trim());
  return !skip;
 }).join('\n').trim();
 const block=(title,ref)=>'['+title+']\n'+comparisonLines(ref,scans).map(line=>line.length>420?line.slice(0,419)+'…':line).join('\n');
 const comparison=[block('사전점검과 비교',references.baseline),block('직전 교시와 비교',references.previous),
 '[비교 참고]\n판독 목록에는 화면에 보인 일부만 포함될 수 있어요. 새로 보인 SSID나 신호 변화는 부정행위의 증거가 아니에요.'].join('\n\n');
 const budget=7998-comparison.length;
 if(!rest)return comparison;
 if(rest.length<=budget)return comparison+'\n\n'+rest;
 const end=rest.lastIndexOf('\n',budget-30);
 return comparison+'\n\n'+rest.slice(0,end>0?end:budget-30)+'\n\n일부 본문은 저장 길이 제한으로 생략했어요.';
}
export {comparisonSlots,hasComparisonData,comparisonLines};
