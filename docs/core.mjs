export const bands = [['24','2.4 GHz'],['5','5 GHz'],['6','6 GHz']];
export const id = () => crypto.randomUUID();
export const esc = v => String(v ?? '').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
export const dateKST = (d=new Date()) => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
export function adjacentDate(registered,selected,direction){
 if(direction!==-1&&direction!==1)return null;
 let found=null;
 for(const d of registered){
  if(direction===-1&&d<selected&&(!found||d>found))found=d;
  if(direction===1&&d>selected&&(!found||d<found))found=d;
 }
 return found;
}
export const cellId = (sessionId,roomId) => sessionId+'_'+roomId;
export const statusLabels = {empty:'미기록',partial:'일부 등록',ok:'기록 완료',attention:'확인 필요'};
export const compareKey = s => [s.date,s.start || '00:00',s.title].join('|');
export function previous(rows,sessions,session,roomId) {
  const by = new Map(sessions.filter(s=>!s.deletedAt).map(s=>[s.id,s]));
  const before = compareKey(session);
  return rows.filter(r=>r.roomId===roomId && by.has(r.sessionId) && compareKey(by.get(r.sessionId))<before && Object.values(r.bands??{}).some(x=>x.path||x.dbm!==null&&x.dbm!==undefined))
    .sort((a,b)=>compareKey(by.get(b.sessionId)).localeCompare(compareKey(by.get(a.sessionId))))[0] || null;
}
const partialSSID=b=>!!b?.ssid&&(/(?:…|\.{3})$/.test(b.ssid)||b.readings?.some(x=>x.ssid===b.ssid&&x.truncated));
export function signals(row,prev,room) {
 if(!row) return [];
 const notices=[];
 for(const [k,label] of bands){
   const now=row.bands?.[k],old=prev?.bands?.[k]; if(!now)continue;
   const perBand=room.ssidsByBand?.[k];
   const expected=(perBand?.length?perBand:room.ssids??[]).filter(Boolean);
   if(now.visibility==='absent' && expected.length)notices.push(label+' : 지정 SSID 미검출로 기록됨');
   if(now.ssid && !partialSSID(now) && expected.length && !expected.includes(now.ssid))notices.push(label+' : 지정 목록에 없는 SSID가 입력됨');
   if(Number.isFinite(now.dbm) && now.dbm <= -75)notices.push(label+' : 수신 신호가 약한 편 ('+now.dbm+' dBm)');
   if(now.ssid && !partialSSID(now) && !partialSSID(old) && old?.ssid===now.ssid && Number.isFinite(old.dbm) && Number.isFinite(now.dbm) && old.dbm-now.dbm>=10) notices.push(label+' : 직전 대비 신호 '+(old.dbm-now.dbm)+' dB 하락');
   if(now.ssid && !partialSSID(now) && !partialSSID(old) && old?.ssid===now.ssid && now.channel && old.channel && String(now.channel)!==String(old.channel))notices.push(label+' : 채널 변경 '+old.channel+' → '+now.channel+' (정상 자동 전환일 수 있음)');
 }
 return notices;
}
export function preserveAnalysis(row,nextBands){
 const ai=row?.ai;
 if(!ai||ai.stale)return ai??null;
 const fields=['path','visibility','ssid','channel','dbm'];
 const changed=bands.some(([k])=>fields.some(f=>(row.bands?.[k]?.[f]??null)!==(nextBands?.[k]?.[f]??null)));
 return changed?{...ai,stale:true}:ai;
}
export function status(row,notices=[]) {
 if(!row)return 'empty';
 if(notices.length || (!row.ai?.stale&&row.ai?.level==='attention'))return 'attention';
 const n=Object.values(row.bands??{}).filter(x=>x.path||x.visibility==='absent'||x.visibility==='not_applicable').length;
 return n===3?'ok':n||row.notes?'partial':'empty';
}
export const timeHours=Array.from({length:24},(_,i)=>String(i).padStart(2,'0'));
export const timeMinutes=Array.from({length:12},(_,i)=>String(i*5).padStart(2,'0'));
export function normalizeTime(value){
 const parts=String(value??'').trim().match(/^(\d{1,2}):([0-5]\d)$/)??String(value??'').trim().match(/^(\d{2})([0-5]\d)$/);
 return parts&&Number(parts[1])<24?parts[1].padStart(2,'0')+':'+parts[2]:'';
}
export function defaultEndTime(start){
 const t=normalizeTime(start);if(!t)return '';
 const [h,m]=t.split(':').map(Number), minutes=h*60+m+50;
 return minutes<1440?timeHours[Math.floor(minutes/60)]+':'+String(minutes%60).padStart(2,'0'):'';
}
export function sessionProblem(date,start,end){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)return '날짜를 확인해 주세요.';
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(start)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(end)||start>=end)return '종료 시간은 시작 시간보다 늦어야 합니다.';
 return '';
}
export function periods(text){
 const out=[];for(const line of text.split(/\n/).map(s=>s.trim()).filter(Boolean)){
 const [title,rawStart,rawEnd,...rest]=line.split(',').map(s=>s.trim());
 const start=normalizeTime(rawStart),end=rawEnd?normalizeTime(rawEnd):defaultEndTime(start);
 if(!title||title.length>70||rest.length||!start||!end||start>=end)throw Error('시간표 형식: 1교시,09:00 또는 1교시,09:00,09:50');
 out.push({title,start,end}); }
 if(!out.length||out.length>15)throw Error('교시를 1~15줄 입력해 주세요.');
 return out;
}
