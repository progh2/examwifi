const {onCall,HttpsError}=require('firebase-functions/v2/https');
const {initializeApp}=require('firebase-admin/app');
const {getFirestore}=require('firebase-admin/firestore');
const {getStorage}=require('firebase-admin/storage');
const {validId}=require('./providers.cjs');
const {runVision,incomingImages}=require('./vision.cjs');
const {providers,validApiKey,listModels}=require('./models.cjs');
initializeApp();
const db=getFirestore();

const fail=(code,txt)=>{throw new HttpsError(code,txt);};
const bandNames={'24':'2.4 GHz','5':'5 GHz','6':'6 GHz'};
async function guard(req){
  const t=req.auth?.token;
  if(!t?.email_verified||t.firebase?.sign_in_provider!=='google.com'||typeof t.email!=='string')fail('unauthenticated','허용된 Google 계정으로 로그인해 주세요.');
  if((await db.collection('access').doc(t.email).get()).data()?.enabled!==true)fail('permission-denied','등록된 담당자만 분석할 수 있어요.');
}
async function limit(uid,lookup=false){
 const minute=Math.floor(Date.now()/60000), day=Math.floor(minute/1440);
 await db.runTransaction(async tx=>{const ref=db.collection('_privateRate').doc(lookup?'models_'+uid:uid),x=(await tx.get(ref)).data()||{},m=x.minute===minute?x.m+1:1,d=x.day===day?x.d+1:1;
 if(m>(lookup?5:3)||d>(lookup?60:50))fail('resource-exhausted','요청이 많아요. 잠시 기다렸다가 다시 시도해 주세요.');
 tx.set(ref,{minute,day,m,d});});
}
exports.listWifiModels=onCall({region:'asia-northeast3',timeoutSeconds:25,maxInstances:2,cors:['https://progh2.github.io']},async req=>{
 await guard(req);
 const {provider,apiKey}=req.data??{};
 if(!providers.has(provider)||!validApiKey(apiKey))fail('invalid-argument','제공사와 API 키를 확인해 주세요.');
 await limit(req.auth.uid,true);
 try{return {models:await listModels({provider,apiKey})};}
 catch(err){
  if(err.code==='UPSTREAM_AUTH')fail('failed-precondition','API 키 또는 모델 목록 조회 권한을 확인해 주세요.');
  if(err.code==='UPSTREAM_LIMIT')fail('resource-exhausted','AI 서비스의 한도 또는 결제 상태를 확인해 주세요.');
  fail('unavailable','모델 목록을 가져오지 못했어요. 잠시 뒤 다시 시도해 주세요.');
 }
});
function visionArgs(data){
 const {provider,apiKey,model}=data??{};
 if(!providers.has(provider)||!validApiKey(apiKey)||typeof model!=='string'||!/^[a-zA-Z0-9._:-]{2,60}$/.test(model))fail('invalid-argument','제공사, 모델과 API 키를 확인해 주세요.');
 return {provider,apiKey,model};
}
function showVisionError(err){
 if(err.code==='UPSTREAM_AUTH')fail('failed-precondition','API 키 또는 모델 접근 권한을 확인해 주세요.');
 if(err.code==='UPSTREAM_LIMIT')fail('resource-exhausted','AI 서비스의 한도 또는 결제 상태를 확인해 주세요.');
 if(err.code==='TRUNCATED')fail('unavailable','AI 응답이 중간에 끝나 저장하지 않았어요. 다시 시도하거나 다른 모델을 선택해 주세요.');
 if(err.code==='FORMAT')fail('unavailable','완전한 판독 결과를 받지 못했어요. 이전 기록은 그대로입니다.');
 fail('unavailable','AI 호출에 실패했어요. 제공사와 모델을 확인하고 다시 시도해 주세요.');
}
exports.scanWifiBatch=onCall({region:'asia-northeast3',timeoutSeconds:120,maxInstances:3,memory:'512MiB',cors:['https://progh2.github.io']},async req=>{
 await guard(req);
 const options=visionArgs(req.data),images=incomingImages(req.data?.images);
 if(!images)fail('invalid-argument','최대 2MB JPEG 1~3장이 필요해요.');
 await limit(req.auth.uid);
 try{return await runVision({...options,images,batch:true});}catch(err){showVisionError(err);}
});
function summarize(row){
 return Object.fromEntries(Object.entries(bandNames).map(([k,label])=>{const b=row.bands?.[k];return [label,b?{ssid:b.ssid||null,channel:b.channel??null,dbm:b.dbm??null,visibility:b.visibility,hasImage:!!b.path}:null];}));
}
exports.analyzeWifi=onCall({region:'asia-northeast3',timeoutSeconds:120,maxInstances:4,memory:'512MiB'},async req=>{
 await guard(req);
 const options=visionArgs(req.data),checkId=req.data?.checkId;
 if(!validId(checkId))fail('invalid-argument','점검 기록을 확인해 주세요.');
 const found=(await db.collection('checks').doc(checkId).get()).data();
 if(!found||checkId!==found.sessionId+'_'+found.roomId)fail('not-found','먼저 점검 기록을 저장해 주세요.');
 const [roomSnap,slotSnap]=await Promise.all([db.collection('rooms').doc(found.roomId).get(),db.collection('sessions').doc(found.sessionId).get()]);
 const room=roomSnap.data(),slot=slotSnap.data();if(!room||!slot)fail('not-found','시험실 또는 교시가 없어요.');
 if(slot.deletedAt)fail('failed-precondition','휴지통에 있는 교시는 복원한 뒤 분석해 주세요.');
 const paths=Object.entries(bandNames).flatMap(([k,label])=>found.bands?.[k]?.path?[[k,label,found.bands[k].path]]:[]);
 if(!paths.length)fail('failed-precondition','스크린샷을 한 장 이상 저장해 주세요.');
 await limit(req.auth.uid);
 const images=[];
 for(const [k,label,path] of paths){
   if(!new RegExp('^checks/'+checkId+'/'+k+'/[a-f0-9-]{36}\\.jpg$').test(path))fail('failed-precondition','기록의 이미지 경로가 유효하지 않아요.');
   const f=getStorage().bucket().file(path);
   let bytes;try{const [meta]=await f.getMetadata();if(Number(meta.size)>=4*1024*1024||meta.contentType!=='image/jpeg')fail('failed-precondition','스크린샷 형식 또는 크기가 유효하지 않아요.');[bytes]=await f.download({validation:'crc32c'});}
   catch(err){if(err instanceof HttpsError)throw err;fail('failed-precondition','저장된 스크린샷을 불러오지 못했어요.');}
   if(bytes.length<3||bytes.length>=4*1024*1024||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255)fail('failed-precondition','유효한 JPEG 스크린샷이 아니에요.');
   images.push(bytes.toString('base64'));
 }
 const key=s=>[s.date,s.start,s.title].join('|');
 const [allSlots,allRows]=await Promise.all([db.collection('sessions').limit(2000).get(),db.collection('checks').where('roomId','==',found.roomId).limit(600).get()]);
 const index=new Map(allSlots.docs.map(x=>[x.id,x.data()]).filter(([,s])=>!s.deletedAt));
 const older=allRows.docs.map(x=>x.data()).filter(x=>index.has(x.sessionId)&&key(index.get(x.sessionId))<key(slot)&&Object.values(x.bands??{}).some(b=>b.path||typeof b.dbm==='number')).sort((a,b)=>key(index.get(b.sessionId)).localeCompare(key(index.get(a.sessionId))))[0];
 const metadata={expected:{common:room.ssids,perBand:room.ssidsByBand},current:summarize(found),prior:older?{date:index.get(older.sessionId).date,title:index.get(older.sessionId).title,measurements:summarize(older)}:null};
 try{const result=await runVision({...options,images,expectedBands:paths.map(([band])=>band),metadata:{...metadata,savedPhotoBands:paths.map(([,label],i)=>({index:i+1,label}))}});
  if(req.data?.structuredVersion===2)return result;
  const {level,summary,text}=result;return {level,summary,text};
 }
 catch(err){showVisionError(err);}

});

// Block unapproved Google accounts before Firebase returns a session or creates a user.
const {beforeUserCreated,beforeUserSignedIn}=require('firebase-functions/v2/identity');
const {defineString}=require('firebase-functions/params');
const {allowedGoogleAccount}=require('./auth-gate.cjs');
const authAllowedGoogleEmails=defineString('EXAMWIFI_ALLOWED_GOOGLE_EMAILS');
function requireAllowedGoogle(event) {
  if (!allowedGoogleAccount(event,authAllowedGoogleEmails.value())) {
    throw new HttpsError('permission-denied','This Google account is not approved for Exam Wi-Fi.');
  }
}
const authOptions={region:'asia-northeast3',minInstances:0,maxInstances:2};
exports.examwifiBeforeCreate=beforeUserCreated(authOptions,requireAllowedGoogle);
exports.examwifiBeforeSignIn=beforeUserSignedIn(authOptions,requireAllowedGoogle);
