// Run inside Firebase emulators: see README. This is intentionally not in the
// no-dependency unit-test command.
const fs=require('node:fs');const assert=require('node:assert/strict');
const {initializeTestEnvironment,assertFails,assertSucceeds}=require('@firebase/rules-unit-testing');
const {doc,setDoc,getDoc,collection,getDocs,deleteDoc}=require('firebase/firestore');
const {ref,uploadBytes,getBytes}=require('firebase/storage');
(async()=>{
 const projectId='demo-exam-wifi';
 const t=await initializeTestEnvironment({projectId,firestore:{rules:fs.readFileSync('firestore.rules','utf8')},storage:{rules:fs.readFileSync('storage.rules','utf8')}});
 const room='11111111-1111-4111-8111-111111111111',slot='22222222-2222-4222-8222-222222222222',key=slot+'_'+room;
 const email='staff@example.com',google=(email,verified=true)=>({email,email_verified:verified,firebase:{sign_in_provider:'google.com',identities:{}}});
 try{
  await t.withSecurityRulesDisabled(async ctx=>{await setDoc(doc(ctx.firestore(),'access',email),{enabled:true});});
  const staff=t.authenticatedContext('staff',google(email)),guest=t.authenticatedContext('visitor',google('visitor@example.com')),anonymous=t.unauthenticatedContext(),unverified=t.authenticatedContext('un',google(email,false));
  await assertSucceeds(getDoc(doc(staff.firestore(),'access',email)));
  const peerEmail='peer@example.com';
  await t.withSecurityRulesDisabled(async ctx=>{await setDoc(doc(ctx.firestore(),'access',peerEmail),{enabled:true});});
  const peer=t.authenticatedContext('peer',google(peerEmail));
  const routeRef=c=>doc(c.firestore(),'examSettings','roomRoute');
  const sample={order:'3-3\n3-1\n별도 고사실'};
  assert.equal((await assertSucceeds(getDoc(routeRef(staff)))).exists(),false);
  await assertSucceeds(setDoc(routeRef(staff),sample));
  assert.deepEqual((await assertSucceeds(getDoc(routeRef(peer)))).data(),sample);
  for(const who of [guest,unverified,anonymous]){
   await assertFails(getDoc(routeRef(who)));
   await assertFails(setDoc(routeRef(who),sample));
  }
  await assertFails(getDocs(collection(staff.firestore(),'examSettings')));
  await assertFails(setDoc(doc(staff.firestore(),'examSettings','anythingElse'),sample));
  await assertFails(setDoc(routeRef(staff),{order:['3-1']}));
  await assertFails(setDoc(routeRef(staff),{order:'3-1\n\n3-2'}));
  await assertFails(setDoc(routeRef(staff),{order:'x'.repeat(101)}));
  await assertFails(setDoc(routeRef(staff),{order:Array(101).fill('a').join('\n')}));
  await assertSucceeds(setDoc(routeRef(staff),{order:Array(100).fill('a'.repeat(100)).join('\n')}));
  await assertFails(setDoc(routeRef(staff),{...sample,extra:true}));
  await assertFails(deleteDoc(routeRef(staff)));
  await assertSucceeds(setDoc(routeRef(peer),{order:''}));
  assert.equal((await assertSucceeds(getDoc(routeRef(staff)))).data().order,'');
  await assertFails(getDocs(collection(guest.firestore(),'rooms')));
  await assertFails(getDocs(collection(anonymous.firestore(),'checks')));
  await assertFails(getDocs(collection(unverified.firestore(),'sessions')));
  await assertFails(setDoc(doc(guest.firestore(),'access','visitor@example.com'),{enabled:true}));
  await assertSucceeds(setDoc(doc(staff.firestore(),'rooms',room),{name:'시험실',ssids:['EXAM'],ssidsByBand:{24:[],5:[],6:[]},archived:false}));
  await assertSucceeds(setDoc(doc(staff.firestore(),'sessions',slot),{kind:'test',date:'2026-12-07',start:'09:00',end:'09:50',title:'1교시',archived:false}));
  const path='checks/'+key+'/24/33333333-3333-4333-8333-333333333333.jpg', empty={path:'',visibility:'unknown',ssid:'',channel:null,dbm:null};
  const r=doc(staff.firestore(),'checks',key), data={roomId:room,sessionId:slot,bands:{24:{...empty,path,visibility:'visible',ssid:'EXAM',channel:1,dbm:-60},5:empty,6:empty},notes:'',ai:null,rev:1,updatedAt:'2026-12-07T00:00:00.000Z',updatedBy:'staff'};
  await assertSucceeds(setDoc(r,data));
  await assertFails(setDoc(r,{...data,rev:3}));
  await assertFails(setDoc(r,{...data,rev:2,bands:{...data.bands,24:{...data.bands[24],path:'unrelated/file'}}}));
  const detected={ssid:'EX…',channel:1,dbm:-60,truncated:true};
  const sensed={...data,bands:{...data.bands,24:{...data.bands[24],readings:[detected]}},rev:2};
  await assertFails(setDoc(r,{...sensed,bands:{...sensed.bands,24:{...sensed.bands[24],readings:[{...detected,dbm:100}]}}}));
  await assertFails(setDoc(r,{...sensed,bands:{...sensed.bands,24:{...sensed.bands[24],readings:Array(9).fill(detected)}}}));
  await assertSucceeds(setDoc(r,sensed));
  const allBands=Object.fromEntries(['24','5','6'].map((band,i)=>[band,{
   ...empty,visibility:'visible',path:path.replace('/24/','/'+band+'/'),
   readings:Array.from({length:8},(_,j)=>({...detected,ssid:'MOCK-'+band+'-'+j+'…',channel:1+j+i,dbm:-60-j}))
  }]));
  const heavy={...sensed,bands:allBands,rev:3};
  const {packCheck,unpackCheck}=await import('../docs/record-readings.mjs');
  const packed=packCheck(heavy);
  await assertSucceeds(setDoc(r,packed));
  assert.deepEqual(unpackCheck((await getDoc(r)).data()),heavy);
  const withJSON=v=>({...packed,rev:4,bands:{...packed.bands,24:{...packed.bands[24],readingsJson:v}}});
  await assertFails(setDoc(r,withJSON('not an array')));
  await assertFails(setDoc(r,withJSON('['+'x'.repeat(6200)+']')));
  await assertFails(setDoc(doc(guest.firestore(),'checks',key),{...packed,rev:4}));

  console.log('PASS: three photo paths and 24 validated AI readings in one save.');
  const ai={level:'normal',summary:'test',text:'test',at:'2026-12-07',provider:'anthropic',model:'test-sonnet'};
  await assertSucceeds(setDoc(r,{...packed,rev:4,ai}));
  await assertFails(setDoc(r,{...packed,rev:5,ai:null}));
  await assertSucceeds(setDoc(r,{...packed,rev:5,ai,notes:'Updated note'}));
  await assertFails(setDoc(r,{...packed,rev:6,ai:{...ai,stale:'true'}}));
  await assertSucceeds(setDoc(r,{...packed,rev:6,ai:{...ai,stale:true}}));


  const assignment={roomId:room,sessionId:slot,subject:'예시 과목',chief:'예시 정감독',assistant:''};
  const a=doc(staff.firestore(),'examAssignments',key);
  await assertSucceeds(setDoc(a,assignment));
  await assertSucceeds(getDoc(a));
  await assertFails(getDoc(doc(guest.firestore(),'examAssignments',key)));
  await assertFails(getDocs(collection(anonymous.firestore(),'examAssignments')));
  await assertFails(setDoc(a,{...assignment,unknown:'no'}));
  await assertFails(setDoc(a,{...assignment,chief:'x'.repeat(81)}));
  const bytes=new Uint8Array([255,216,255,217]);
  await assertSucceeds(uploadBytes(ref(staff.storage(),path),bytes,{contentType:'image/jpeg'}));
  await assertFails(uploadBytes(ref(staff.storage(),path.replace('33333333','44444444')),bytes,{contentType:'text/plain'}));
  await assertFails(getBytes(ref(guest.storage(),path),1000));
  await assertFails(getBytes(ref(anonymous.storage(),path),1000));
  await assertSucceeds(getBytes(ref(staff.storage(),path),1000));
  const period=doc(staff.firestore(),'sessions',slot), old=(await getDoc(period)).data();
  await assertFails(deleteDoc(period));
  await assertFails(setDoc(period,{...old,deletedAt:123}));
  await assertSucceeds(setDoc(period,{...old,deletedAt:'2026-12-07T11:00:00.000Z'}));
  await assertFails(setDoc(period,old));
  assert.equal((await getDoc(r)).data().ai.stale,true);
  await assertSucceeds(setDoc(period,{...old,deletedAt:''}));
  console.log('PASS: Google allowlist, rooms, sessions, records, revision, private Storage, anonymous denial.');
 } finally{await t.cleanup();}
})().catch(e=>{console.error(e);process.exitCode=1;});
