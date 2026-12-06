const disk = () => new Promise((ok,no)=>{const r=indexedDB.open('exam-wifi-demo-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('data');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
async function local(key, value, write=false) {
 const db=await disk();try{return await new Promise((ok,no)=>{const tx=db.transaction('data',write?'readwrite':'readonly'),o=tx.objectStore('data'),r=write?(value===undefined?o.delete(key):o.put(value,key)):o.get(key);tx.oncomplete=()=>ok(r.result);tx.onerror=()=>no(tx.error);tx.onabort=()=>no(tx.error||Error('저장 취소'));});}finally{db.close();}
}
export function demoStore() {
 return {demo:true,user:{email:'이 기기에서만 저장'},
 list:async c=>await local(c)||[],save:async(c,row,expect)=>{const all=await local(c)||[],old=all.find(a=>a.id===row.id);if(expect!==undefined&&(old?.rev??0)!==expect)throw Error('다른 탭에서 수정됐어요. 다시 열어 주세요.');await local(c,[...all.filter(a=>a.id!==row.id),row],true);},
 get:local,upload:(path,file)=>local(path,file,true),remove:path=>local(path,undefined,true),logout:async()=>{},};
}
export async function cloudStore(config,region) {
 const cdn='https://www.gstatic.com/firebasejs/11.10.0/';
 const [a,h,f,s,g]=await Promise.all(['app','auth','firestore','storage','functions'].map(x=>import(cdn+'firebase-'+x+'.js')));
 const app=a.initializeApp(config),auth=h.getAuth(app),db=f.getFirestore(app),bucket=s.getStorage(app),fn=g.getFunctions(app,region);
 let popup=new h.GoogleAuthProvider();popup.setCustomParameters({prompt:'select_account'});
 const access=async user=>{if(!user||!user.emailVerified||!user.email)return false;const q=await f.getDoc(f.doc(db,'access',user.email));return q.exists()&&q.data().enabled===true;};
 const collectionRefs=c=>f.collection(db,c);
 const getList=async c=>(await f.getDocs(collectionRefs(c))).docs.map(x=>({...x.data(),id:x.id}));
 return {
 onUser:callback=>h.onAuthStateChanged(auth,async user=>{try{callback(user,await access(user));}catch(err){callback(user,false,err);}}),
 login:()=>h.signInWithPopup(auth,popup),logout:()=>h.signOut(auth),
 list:getList,
 save:async(c,row,expect)=>{
   const {id,...data}=row, ref=f.doc(db,c,id);
   if(expect===undefined)return f.setDoc(ref,data);
   return f.runTransaction(db,async tx=>{const snap=await tx.get(ref);if((snap.data()?.rev??0)!==expect)throw Error('다른 사람이 먼저 저장했어요. 화면을 다시 열어 주세요.');tx.set(ref,data);});
 },
 upload:(path,file)=>s.uploadBytes(s.ref(bucket,path),file,{contentType:file.type,cacheControl:'private,no-store'}),
 get:path=>s.getBlob(s.ref(bucket,path),4*1024*1024),
 remove:path=>s.deleteObject(s.ref(bucket,path)),
 listModels:async args=>(await g.httpsCallable(fn,'listWifiModels',{timeout:28000})(args)).data,
 scanBatch:async args=>(await g.httpsCallable(fn,'scanWifiBatch',{timeout:115000})(args)).data,
 analyze:async args=>(await g.httpsCallable(fn,'analyzeWifi',{timeout:115000})(args)).data
 };
}
