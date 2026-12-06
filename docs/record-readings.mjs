export const MAX_READINGS=40;
const codes=['24','5','6'];
const bounded=(x,min,max)=>Number.isInteger(x)&&x>=min&&x<=max;
export function safeReadings(input){
 if(!Array.isArray(input))return [];
 return input.slice(0,MAX_READINGS).filter(v=>v&&typeof v.ssid==='string'&&v.ssid.length<=80&&typeof v.truncated==='boolean'
  &&(v.channel===null||bounded(v.channel,1,233))&&(v.dbm===null||bounded(v.dbm,-130,-1)))
  .map(({ssid,channel,dbm,truncated})=>({ssid,channel,dbm,truncated}));
}
function transform(data,fn){
 if(!data?.bands)return data;
 const bands={...data.bands};
 for(const code of codes)if(bands[code])bands[code]=fn(bands[code]);
 return {...data,bands};
}
export function packCheck(data){
 return transform(data,({readings,readingsJson,...band})=>{
  const list=safeReadings(readings);
  if(!list.length)return band;
  const packed=JSON.stringify(list);
  if(packed.length>6200)throw Error('저장 가능한 판독 목록 길이를 넘었어요. 화면을 나눠 다시 판독해 주세요.');
  return {...band,readingsJson:packed};
 });
}
export function unpackCheck(data){
 return transform(data,({readings,readingsJson,...band})=>{
  let raw=readings;
  if(typeof readingsJson==='string'&&readingsJson.length<=6200){
   try{raw=JSON.parse(readingsJson);}catch{raw=[];}
  }
  const list=safeReadings(raw);
  return list.length?{...band,readings:list}:band;
 });
}
