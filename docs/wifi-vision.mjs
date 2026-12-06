export const bandLabels={'24':'2.4 GHz','5':'5 GHz','6':'6 GHz'};
export function strongestFirst(readings){
 const signal=v=>Number.isFinite(v?.dbm)?v.dbm:-Infinity;
 return [...(readings??[])].sort((a,b)=>signal(b)-signal(a));
}
export function bandAssignments(scans,count){
 const tags=Array.from({length:count},(_,i)=>{
  const v=scans.filter(x=>x?.index===i+1);
  return v.length===1&&Object.hasOwn(bandLabels,v[0].band)?v[0].band:'';
 });
 return tags.map(k=>k&&tags.filter(x=>x===k).length===1?k:'');
}
export function automaticReading(readings,expected=[]){
 const usable=readings.filter(v=>v.ssid);
 const expectedSet=new Set(expected);
 const exact=usable.find(v=>!v.truncated&&expectedSet.has(v.ssid));
 if(exact)return exact;
 const prefix=usable.find(v=>{
  if(!v.truncated)return false;
  const start=v.ssid.replace(/(?:…|\.{3})$/,'');
  return start.length>=3&&expected.filter(x=>x.startsWith(start)).length===1;
 });
 return prefix??(!expected.length?usable[0]??readings[0]:undefined);
}
export function addReadings(band,readings,expected){
 const result={...band,readings};
 if(band.ssid||band.channel!=null||band.dbm!=null)return result;
 const p=automaticReading(readings,expected);
 return p?{...result,ssid:p.ssid,channel:p.channel,dbm:p.dbm}:result;
}
const firstField=(s,k,partial=false)=>{
 const head=new RegExp('"'+k+'"\\s*:\\s*"').exec(s);
 if(!head)return '';
 const at=head.index+head[0].length;
 let end=at;
 for(;end<s.length;end++){
  if(s[end]==='\\'){end++;continue;}
  if(s[end]==='"'){try{return JSON.parse('"'+s.slice(at,end)+'"');}catch{return '';}}
 }
 if(!partial)return '';
 const v=s.slice(at).replace(/\\(?:u[\da-f]{0,3})?$/i,'');
 return v.replace(/\\u([\da-f]{4})|\\(["\\/bfnrt])/gi,(_,unicode,escaped)=>{
  if(unicode)return String.fromCharCode(parseInt(unicode,16));
  return ({n:'\n',r:'\n',t:' ',b:'',f:''})[escaped]??escaped;
 });
};
export function reportView(ai){
 const original=String(ai?.text??'').trim(),raw=original.replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');
 let summary=String(ai?.summary??''),body=raw,incomplete=false;
 if(/^\s*[{[]\s*"/.test(raw)){
  try{
   const parsed=JSON.parse(raw);
   body=typeof parsed?.text==='string'?parsed.text:'';
   summary=typeof parsed?.summary==='string'?parsed.summary:summary;
  }catch{
   summary=firstField(raw,'summary')||summary;
   body=firstField(raw,'text',true);
   incomplete=true;
  }
 }
 const sections=[];
 for(const line of body.split(/\r?\n/)){
  const heading=/^\[([^\]]{1,60})\]\s*(.*)$/.exec(line.trim());
  if(heading){sections.push({title:heading[1],lines:heading[2]?[heading[2]]:[]});continue;}
  if(!line.trim())continue;
  if(!sections.length)sections.push({title:'판독 내용',lines:[]});
  sections.at(-1).lines.push(line);
 }
 return {summary,sections,incomplete,body};
}
