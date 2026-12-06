const dbName='examwifi-ai-browser-v1', supported=['openai','anthropic'];
function openPrefs(){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open(dbName,1);
  request.onupgradeneeded=()=>request.result.createObjectStore('preferences');
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
  request.onblocked=()=>reject(Error('브라우저 저장소를 열지 못했어요.'));
 });
}
const credentialKey=(uid,provider)=>JSON.stringify([uid,provider]);
async function run(mode,action){
 const db=await openPrefs();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('preferences',mode),result=action(tx.objectStore('preferences'));
  tx.oncomplete=()=>resolve(result);
  tx.onerror=tx.onabort=()=>reject(tx.error??Error('브라우저 저장소를 사용할 수 없어요.'));
 });}finally{db.close();}
}
const valid=v=>typeof v?.key==='string'&&/^[!-~]{12,300}$/.test(v.key)&&typeof v.model==='string'&&/^[a-zA-Z0-9._:-]{2,60}$/.test(v.model);
export async function getAiPrefs(uid){
 const requests=await run('readonly',o=>supported.map(p=>o.get(credentialKey(uid,p))));
 const result=Object.fromEntries(supported.flatMap((p,i)=>{
  const v=requests[i].result;return valid(v)?[[p,v]]:[];
 }));
 const selected=supported.filter(p=>result[p]).sort((a,b)=>(result[b].at??0)-(result[a].at??0))[0]??'openai';
 return {result,selected};
}
export async function putAiPref(uid,provider,value){
 if(!supported.includes(provider)||typeof uid!=='string'||!uid||(value&&!valid(value)))throw Error('AI 키를 확인해 주세요.');
 await run('readwrite',o=>value?o.put({...value,at:Date.now()},credentialKey(uid,provider)):o.delete(credentialKey(uid,provider)));
}
