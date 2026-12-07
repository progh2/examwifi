import {packCheck,unpackCheck} from './record-readings.mjs?v=20261206o';
import {canonical} from './exam-plan.mjs?v=20261206e';
const disk = () => new Promise((ok,no)=>{const r=indexedDB.open('exam-wifi-demo-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('data');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
async function local(key, value, write=false) {
 const db=await disk();try{return await new Promise((ok,no)=>{const tx=db.transaction('data',write?'readwrite':'readonly'),o=tx.objectStore('data'),r=write?(value===undefined?o.delete(key):o.put(value,key)):o.get(key);tx.oncomplete=()=>ok(r.result);tx.onerror=()=>no(tx.error);tx.onabort=()=>no(tx.error||Error('저장 취소'));});}finally{db.close();}
}
async function demoApply(ops){
 if(!ops.length)return;
 const db=await disk();try{await new Promise((ok,no)=>{
  const tx=db.transaction('data','readwrite'),o=tx.objectStore('data'),groups=new Map();
  for(const op of ops){if(!groups.has(op.collection))groups.set(op.collection,[]);groups.get(op.collection).push(op);}
  const lists=new Map();let failure;
  tx.oncomplete=()=>ok();
  tx.onabort=tx.onerror=()=>no(failure??tx.error??Error('저장하지 못했어요.'));
  for(const [collection] of groups){
   const req=o.get(collection);
   req.onsuccess=()=>{
    lists.set(collection,req.result??[]);
    if(lists.size!==groups.size)return;
    try{
     for(const [c,changes] of groups){
      let all=lists.get(c);
      for(const {row,before} of changes){
       if(canonical(all.find(x=>x.id===row.id)??null)!==canonical(before))throw Error('다른 탭에서 먼저 변경했어요. 새로고침 후 다시 확인해 주세요.');
       all=[...all.filter(x=>x.id!==row.id),row];
      }
      o.put(all,c);
     }
    }catch(err){failure=err;tx.abort();}
   };
  }
 });}finally{db.close();}
}
export function demoStore() {
 return {demo:true,user:{email:'이 기기에서만 저장'},
 list:async c=>await local(c)||[],save:async(c,row,expect)=>{const all=await local(c)||[],old=all.find(a=>a.id===row.id);if(expect!==undefined&&(old?.rev??0)!==expect)throw Error('다른 탭에서 수정됐어요. 다시 열어 주세요.');await local(c,[...all.filter(a=>a.id!==row.id),row],true);},
 applyPlan:demoApply,
 get:local,getPhotoName:path=>local('photo-name:'+path),upload:async(path,file,originalName)=>{await local(path,file,true);await local('photo-name:'+path,originalName,true);},remove:async path=>{await local(path,undefined,true);await local('photo-name:'+path,undefined,true);},logout:async()=>{},};
}
export async function cloudStore(config,region) {
 const cdn='https://www.gstatic.com/firebasejs/11.10.0/';
 const [a,h,f,s,g]=await Promise.all(['app','auth','firestore','storage','functions'].map(x=>import(cdn+'firebase-'+x+'.js')));
 const app=a.initializeApp(config),auth=h.getAuth(app),db=f.getFirestore(app),bucket=s.getStorage(app),fn=g.getFunctions(app,region);
 bucket.maxUploadRetryTime=30000;bucket.maxOperationRetryTime=30000;
 let popup=new h.GoogleAuthProvider();popup.setCustomParameters({prompt:'select_account'});
 const access=async user=>{if(!user||!user.emailVerified||!user.email)return false;const q=await f.getDoc(f.doc(db,'access',user.email));return q.exists()&&q.data().enabled===true;};
 const collectionRefs=c=>f.collection(db,c);
 const fromDoc=(c,snap)=>{
  if(!snap.exists())return null;
  const data={...snap.data(),id:snap.id};
  return c==='checks'?unpackCheck(data):data;
 };
 const getList=async c=>(await f.getDocs(collectionRefs(c))).docs.map(x=>fromDoc(c,x));
 return {
 onUser:callback=>h.onAuthStateChanged(auth,async user=>{try{callback(user,await access(user));}catch(err){callback(user,false,err);}}),
 login:()=>h.signInWithPopup(auth,popup),logout:()=>h.signOut(auth),
 list:getList,
 watchRoute:(onValue,onError)=>f.onSnapshot(f.doc(db,'examSettings','roomRoute'),{includeMetadataChanges:true},snap=>{
   if(!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites)onValue(snap.exists()?snap.data().order:null);
 },onError),
 initializeRoute:order=>f.runTransaction(db,async tx=>{
   const ref=f.doc(db,'examSettings','roomRoute'), last=await tx.get(ref);
   if(last.exists())return last.data().order;
   tx.set(ref,{order});return order;
 }),
 saveRoute:(order,expected)=>f.runTransaction(db,async tx=>{
   const ref=f.doc(db,'examSettings','roomRoute'), last=await tx.get(ref);
   if((last.exists()?last.data().order:null)!==expected)throw Object.assign(Error('다른 기기에서 순서를 바꿨어요. 설정을 다시 열어 확인해 주세요.'),{code:'route-conflict'});
   tx.set(ref,{order});
 }),
 applyPlan:ops=>f.runTransaction(db,async tx=>{
   const refs=ops.map(({collection,row})=>f.doc(db,collection,row.id));
   const have=await Promise.all(refs.map(ref=>tx.get(ref)));
   for(let i=0;i<ops.length;i++){
    const actual=fromDoc(ops[i].collection,have[i]);
    if(canonical(actual)!==canonical(ops[i].before))throw Error('다른 사람이 먼저 변경했어요. 새로고침하고 미리보기를 다시 확인해 주세요.');
   }
   for(let i=0;i<ops.length;i++){const {id,...data}=ops[i].row;tx.set(refs[i],ops[i].collection==='checks'?packCheck(data):data);}
 }),
 save:async(c,row,expect)=>{
   const {id,...data}=row, ref=f.doc(db,c,id), value=c==='checks'?packCheck(data):data;
   if(expect===undefined)return f.setDoc(ref,value);
   return f.runTransaction(db,async tx=>{const snap=await tx.get(ref);if((snap.data()?.rev??0)!==expect)throw Object.assign(Error('다른 사람이 먼저 저장했어요. 화면을 다시 열어 주세요.'),{code:'revision-conflict'});tx.set(ref,value);});
 },
 getCheck:async id=>fromDoc('checks',await f.getDocFromServer(f.doc(db,'checks',id))),
 upload:(path,file,originalName)=>s.uploadBytes(s.ref(bucket,path),file,{contentType:file.type,cacheControl:'private,no-store',...(originalName?{customMetadata:{originalName}}:{})}),
 getPhotoName:async path=>(await s.getMetadata(s.ref(bucket,path))).customMetadata?.originalName,
 get:path=>s.getBlob(s.ref(bucket,path),4*1024*1024),
 remove:path=>s.deleteObject(s.ref(bucket,path)),
 listModels:async args=>(await g.httpsCallable(fn,'listWifiModels',{timeout:28000})(args)).data,
 scanBatch:async args=>(await g.httpsCallable(fn,'scanWifiBatch',{timeout:115000})(args)).data,
 analyze:async args=>(await g.httpsCallable(fn,'analyzeWifi',{timeout:115000})(args)).data
 };
}
