const collator=new Intl.Collator('ko',{numeric:true});
const plain=name=>String(name??'').normalize('NFKC').trim();
const classParts=name=>/^(\d{1,2})\s*(?:[-‐‑–—]\s*|학년\s*)(\d{1,2})\s*(?:반)?$/.exec(plain(name));
export function roomKey(name){
 const parts=classParts(name);
 return parts?Number(parts[1])+'-'+Number(parts[2]):plain(name).replace(/\s+/g,'').toLowerCase();
}
export function parseRoute(value){
 const names=String(value??'').normalize('NFKC').split(/[,\r\n]+/).map(plain).filter(Boolean);
 if(names.length>100||names.some(name=>name.length>100))throw Error('시험실은 100개까지, 이름은 100자 이하로 입력해 주세요.');
 const seen=new Set();
 return names.filter(name=>{const k=roomKey(name);if(seen.has(k))return false;seen.add(k);return true;});
}
export const routeRank=route=>new Map(route.map((name,i)=>[roomKey(name),i+1]));
export function orderedRooms(rooms,mode,route){
 const rank=mode==='route'?routeRank(route):new Map();
 const order=name=>rank.get(roomKey(name))??Infinity;
 return rooms.filter(x=>!x.archived).sort((a,b)=>{
  const x=order(a.name),y=order(b.name);
  if(x!==y)return x-y;
  const ac=classParts(a.name),bc=classParts(b.name);
  if(ac&&bc)return Number(ac[1])-Number(bc[1])||Number(ac[2])-Number(bc[2])||collator.compare(a.name,b.name);
  if(Boolean(ac)!==Boolean(bc))return ac?-1:1;
  return collator.compare(a.name,b.name);
 });
}
