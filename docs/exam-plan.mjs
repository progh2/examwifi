import {examSubject,NO_EXAM} from './exam-status.mjs?v=20261206l';
import {cellId,defaultEndTime,normalizeTime,sessionProblem} from './core.mjs?v=20261206j';
export const planHeaders=['날짜','교시','시작','종료','시험실','시험 과목','정감독','부감독','구분'];
export const planFields=['subject','chief','assistant'];
const aliases={
 date:['날짜','시험일','일자','date'],title:['교시','시험교시','period'],start:['시작','시작시간','start'],end:['종료','종료시간','끝','end'],
 room:['시험실','교실','고사실','room'],subject:['과목','과목명','시험과목','시험과목명','subject'],chief:['정감독','주감독','chief'],
 assistant:['부감독','보조감독','assistant'],kind:['구분','종류','kind'],
};
const trim=x=>String(x??'').normalize('NFC').trim();
const keyOf=x=>trim(x).toLowerCase().replace(/\s+/g,'');
const problem=(n,s)=>Error(n+'행: '+s);
function delimited(text,separator){
 const result=[];let row=[],part='',quoted=false,ended=false,line=1,start=1;
 const field=()=>{row.push(trim(part));part='';ended=false;};
 const finish=()=>{field();if(row.some(Boolean))result.push({line:start,fields:row});row=[];};
 for(let i=0;i<text.length;i++){
  const c=text[i],next=text[i+1];
  if(quoted){
   if(c==='"'){if(next==='"'){part+='"';i++;}else{quoted=false;ended=true;}}
   else {part+=c;if(c==='\n')line++;}
  }else if(c===separator){field();}
  else if(c==='\n'){finish();start=++line;}
  else if(c==='"'&&!part.trim()&&!ended){part='';quoted=true;}
  else if(ended&&c.trim())throw problem(line,'따옴표 뒤에는 구분자가 필요해요.');
  else if(!ended)part+=c;
 }
 if(quoted)throw problem(start,'닫는 따옴표가 없어요.');
 finish();return result;
}
function markdown(text){
 const out=[];
 for(const [i,line] of text.split('\n').entries()){
  if(!line.trim()||/^```(?:md|markdown)?$/i.test(line.trim()))continue;
  if(!line.includes('|'))throw problem(i+1,'마크다운 표만 붙여넣어 주세요.');
  const fields=line.trim().replace(/^\|/,'').replace(/(?<!\\)\|$/,'').split(/(?<!\\)\|/).map(x=>trim(x.replace(/\\\|/g,'|')));
  if(fields.every(x=>/^:?-{3,}:?$/.test(x)))continue;
  out.push({line:i+1,fields});
 }
 return out;
}
function dateValue(v){
 const m=/^(\d{4})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})\.?$/.exec(v);
 return m?[m[1],m[2].padStart(2,'0'),m[3].padStart(2,'0')].join('-'):v;
}
export function parsePlan(source){
 const text=String(source??'').replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
 if(!text||text.length>200000)throw Error('표를 붙여넣어 주세요. 한 번에 최대 120행까지 반영할 수 있어요.');
 const first=text.split('\n').find(x=>x.trim()&&!x.startsWith('```'))??'';
 const rows=first.includes('\t')?delimited(text,'\t'):first.includes('|')&&!first.includes(',')?markdown(text):delimited(text,',');
 const header=rows.shift();
 const fields=Object.fromEntries(Object.entries(aliases).map(([k,a])=>[k,header?.fields.findIndex(x=>a.includes(keyOf(x)))??-1]));
 if(fields.date<0||fields.title<0)throw Error('머리글에 날짜와 교시가 필요해요. CSV·엑셀 복사·마크다운 표를 사용할 수 있어요.');
 if(!rows.length||rows.length>120)throw Error('데이터를 1~120행 입력해 주세요.');
 return rows.map(({line,fields:row})=>{
  if(row.length>header.fields.length&&row.slice(header.fields.length).some(Boolean))throw problem(line,'머리글보다 열이 많아요. 쉼표가 포함된 값은 큰따옴표로 감싸 주세요.');
  const val=k=>trim(row[fields[k]]), date=dateValue(val('date'));
  const rawTitle=val('title'),title=/^\d+$/.test(rawTitle)?Number(rawTitle)+'교시':rawTitle;
  const kindKey=keyOf(val('kind'));
  const kinds={exam:'exam',고사:'exam',시험:'exam',test:'test',테스트:'test',점검:'test'};
  const kind=kindKey&&Object.hasOwn(kinds,kindKey)?kinds[kindKey]:kindKey?'':'exam';
  const start=normalizeTime(val('start')),end=normalizeTime(val('end'));
  if(sessionProblem(date,'09:00','09:01'))throw problem(line,'날짜를 YYYY-MM-DD 형식으로 확인해 주세요.');
  if(!title||title.length>70||!kind)throw problem(line,'교시와 구분(고사 또는 테스트)을 확인해 주세요.');
  if(val('start')&&!start||val('end')&&!end)throw problem(line,'시간을 09:00 같은 형식으로 입력해 주세요.');
  const room=val('room'), data=Object.fromEntries(planFields.map(k=>[k,k==='subject'?examSubject(val(k)):val(k)]));
  if([room,...Object.values(data)].some(x=>x.length>80||/[\u0000-\u001f\u007f]/.test(x)))throw problem(line,'시험실·과목·감독 이름은 각 80자 이내 한 줄로 입력해 주세요.');
  if(!room&&Object.values(data).some(Boolean))throw problem(line,'과목이나 감독 배정에는 시험실이 필요해요.');
  return {line,date,title,start,end,kind,room,...data};
 });
}
export const canonical=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
export function compilePlan(input,{sessions,rooms,assignments},newId){
 const ops=[],preview=[],slots=new Map(),roomNames=new Map(),used=new Set();
 const put=(collection,before,row)=>{
  if(canonical(before)!==canonical(row))ops.push({collection,before,row});
 };
 const roomKey=name=>trim(name).replace(/\s+/g,' ').toLowerCase();
 for(const x of input){
  const slotKey=JSON.stringify([x.date,x.kind,x.title]);
  let slot=slots.get(slotKey);
  if(!slot){
   const candidates=sessions.filter(s=>!s.deletedAt&&s.date===x.date&&s.title===x.title&&s.kind===x.kind);
   const exact=candidates.filter(s=>s.start===x.start);
   if(candidates.length>1&&exact.length!==1)throw problem(x.line,'같은 날짜·교시 이름이 여러 개예요. 시작 시간을 정확히 써 주세요.');
   const before=candidates.length>1?exact[0]:candidates[0]??null;
   if(before?.archived)throw problem(x.line,'숨긴 교시는 날짜·교시에서 먼저 다시 표시해 주세요.');
   // Collect all rows for this period so later room rows may supply missing times.
   const group=input.filter(r=>r.date===x.date&&r.kind===x.kind&&r.title===x.title);
   const stars=[...new Set(group.map(r=>r.start).filter(Boolean))],ends=[...new Set(group.map(r=>r.end).filter(Boolean))];
   if(stars.length>1||ends.length>1)throw problem(x.line,'같은 날짜·교시의 시간이 서로 달라요.');
   const start=stars[0]||before?.start;
   const end=ends[0]||(start===before?.start?before?.end:defaultEndTime(start));
   if(!start||!end||sessionProblem(x.date,start,end))throw problem(x.line,'새 교시는 시작 시간이 필요하고 종료는 시작보다 늦어야 해요.');
   slot={...before,id:before?.id??newId(),date:x.date,kind:x.kind,title:x.title,start,end,archived:false};
   slots.set(slotKey,slot);put('sessions',before,slot);
  }
  let room=x.room&&roomNames.get(roomKey(x.room));
  if(x.room&&!room){
   const matches=rooms.filter(r=>roomKey(r.name)===roomKey(x.room));
   if(matches.length>1)throw problem(x.line,'같은 이름의 시험실이 여러 개예요. 시험실 명칭을 구분해 주세요.');
   if(matches[0]?.archived)throw problem(x.line,'숨긴 시험실은 시험실·SSID에서 먼저 다시 표시해 주세요.');
   room=matches[0]??{id:newId(),name:x.room,ssids:[],ssidsByBand:{},archived:false};
   if(!matches.length)put('rooms',null,room);
   roomNames.set(roomKey(x.room),room);
  }
  let assignment=null;
  if(room){
   const id=cellId(slot.id,room.id);
   if(used.has(id))throw problem(x.line,'같은 교시·시험실이 중복됐어요.');
   used.add(id);
   const before=assignments.find(a=>a.id===id)??null;
   if(planFields.some(k=>x[k])){
    assignment={id,roomId:room.id,sessionId:slot.id,...Object.fromEntries(planFields.map(k=>[k,x[k]||before?.[k]||'']))};
    put('examAssignments',before,assignment);
   }else{assignment=before;}
  }
  preview.push({slot,room,assignment});
 }
 return {ops,preview};
}
export function templateText(date,format){
 const rows=[planHeaders,[date,'1교시','09:00','09:50','예시 1고사실','예시 국어','예시 정감독','예시 부감독','고사'],[date,'2교시','10:05','','예시 1고사실','예시 영어','','','고사'],[date,'2교시','10:05','','예시 2고사실',NO_EXAM,'','','고사']];
 return format==='md'?[rows[0],planHeaders.map(()=> '---'),...rows.slice(1)].map(x=>'| '+x.join(' | ')+' |').join('\n')+'\n':
  rows.map(x=>x.map(s=>'"'+s.replace(/"/g,'""')+'"').join(',')).join('\r\n')+'\r\n';
}
