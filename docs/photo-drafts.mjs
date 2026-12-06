const name='examwifi-photo-drafts-v1';
const connect=()=>new Promise((resolve,reject)=>{
 const r=indexedDB.open(name,1);
 r.onupgradeneeded=()=>{r.result.createObjectStore('photos',{keyPath:['owner','cell']}).createIndex('owner','owner');};
 r.onsuccess=()=>resolve(r.result);
 r.onerror=r.onblocked=()=>reject(r.error??Error('임시 사진 저장소를 열 수 없어요.'));
});
async function run(mode,callback){
 const db=await connect();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('photos',mode),result=callback(tx.objectStore('photos'));
  tx.oncomplete=()=>resolve(result?.result);
  tx.onabort=tx.onerror=()=>reject(tx.error??Error('임시 사진을 보관하지 못했어요.'));
 });}finally{db.close();}
}
export const loadDrafts=owner=>run('readonly',s=>s.index('owner').getAll(owner));
export const putDraft=(owner,cell,draft)=>run('readwrite',s=>s.put({...draft,owner,cell}));
export const removeDraft=(owner,cell,token)=>run('readwrite',s=>{
 const key=[owner,cell],r=s.get(key);
 r.onsuccess=()=>{if(r.result?.token===token)s.delete(key);};
});
