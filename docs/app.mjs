import {firebaseConfig,functionsRegion,aiEnabled,defaultModels} from './config.mjs';
import {bands,id,esc as e,dateKST,cellId,statusLabels,compareKey,previous,signals,status,sessionProblem,periods,normalizeTime,defaultEndTime,timeHours,timeMinutes,preserveAnalysis,adjacentDate} from './core.mjs?v=20261206k';
import {bandLabels,bandAssignments,automaticReading,addReadings,reportView,strongestFirst} from './wifi-vision.mjs?v=20261207a';
import {parsePlan,compilePlan,templateText,planFields,canonical} from './exam-plan.mjs?v=20261206l';
import {getAiPrefs,putAiPref} from './ai-preferences.mjs?v=20261206e';
import {createPhotoCache} from './photo-cache.mjs?v=20261206i';
import {NO_EXAM,isNoExam,examSubject,classroomTone} from './exam-status.mjs?v=20261206l';
import {cloudStore,demoStore} from './store.mjs?v=20261207d';
import {orderedRooms,parseRoute,roomKey,routeRank} from './room-order.mjs?v=20261207d';
import {comparisonReferences,withComparisons} from './comparison.mjs?v=20261206o';
import {loadDrafts,putDraft,removeDraft} from './photo-drafts.mjs?v=20261206o';
const app=document.querySelector('#app'), account=document.querySelector('#account'), dialog=document.querySelector('#dialog'), body=document.querySelector('#dialog-body'), toast=document.querySelector('#toast');
const viewer=document.querySelector('#photo-viewer'),viewerImg=document.querySelector('#photo-image'),viewerTitle=document.querySelector('#photo-title'),viewerZoom=document.querySelector('#photo-zoom'),viewerError=document.querySelector('#photo-error');
const photoCache=createPhotoCache(),previewUrls=new Map(),photoNames=new Map();
const state={tab:'overview',date:dateKST(),provider:'openai',model:{...defaultModels},key:'',remember:false,models:[],modelStatus:'',rooms:[],sessions:[],checks:[],assignments:[],only:false,trashOpen:false,roomOrder:'class',route:[]};
let store,user,allowed=false,busy=false,error='',toastTimer,editing,importPreview,activeUid='',keySlots={},urls=[];
const demo=new URLSearchParams(location.search).get('demo')==='1';
let drafts=new Map(), transientApiLocks=new Map();
const draftOwner=()=>demo?'demo':user?.uid??'';
const say=(msg)=>{toast.textContent=msg;clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.textContent='',3600);};
const message=(err)=>err?.message||String(err);
const idx=(rows,k)=>rows.find(x=>x.id===k);
const map=(arr,fn)=>arr.map(fn).join('');
const option=(x,l,s)=>'<option value="'+e(x)+'"'+(x===s?' selected':'')+'>'+e(l)+'</option>';
const kinds={exam:'고사',test:'테스트'};
const controls=(...args)=>args.join('');
const orderStorage=demo?'examwifi-demo-grid-order-v2':'examwifi-grid-mode-v2';
const legacyRouteKey='examwifi-grid-order-v1';
let routeUnsub,routeOwner='',routeEpoch=0,routeReady=false,remoteRoute=null,routeSyncError='',preferredMode='',routeSeed;
function saveOrderMode(){
 preferredMode=state.roomOrder;
 try{
  if(demo)localStorage.setItem(orderStorage,JSON.stringify({mode:preferredMode,route:state.route}));
  else localStorage.setItem(orderStorage,preferredMode);
 }catch{}
}
function routeImport(){
 const fragment=new URLSearchParams(location.hash.slice(1));
 if(!fragment.has('route'))return;
 try{
  history.replaceState(history.state,'',location.pathname+location.search);
  const route=parseRoute(fragment.get('route'));
  if(route.length)return route;
 }catch(err){say(message(err));}
}
function stopRouteSync(){
 routeUnsub?.();routeUnsub=undefined;routeOwner='';routeEpoch++;
 routeReady=false;remoteRoute=null;routeSyncError='';preferredMode='';
 state.route=[];state.roomOrder='class';
}
function startRouteSync(owner){
 stopRouteSync();
 routeOwner=owner;
 const epoch=routeEpoch;
 routeSeed??=routeImport();
 let localRoute;
 try{
  const current=localStorage.getItem(orderStorage);
  const saved=JSON.parse(localStorage.getItem(demo?orderStorage:legacyRouteKey)||'null');
  if(Array.isArray(saved?.route))localRoute=parseRoute(saved.route.join('\n'));
  const mode=demo?saved?.mode:current??saved?.mode;
  if(mode==='route'||mode==='class')preferredMode=mode;
 }catch{}
 function apply(text){
  const next=parseRoute(text??'');
  state.route=next;state.roomOrder=preferredMode||(next.length?'route':'class');
  remoteRoute=text;routeReady=true;routeSyncError='';render();
 }
 if(demo){
  if(routeSeed)preferredMode='route';
  apply((routeSeed??localRoute??[]).join('\n'));
  if(routeSeed){saveOrderMode();routeSeed=undefined;}
  return;
 }
 let migrating=false;
 const problem=()=>{if(epoch===routeEpoch){routeSyncError='공유 순회 순서를 동기화하지 못했어요. 페이지를 새로고침해 다시 시도해 주세요.';render();}};
 routeUnsub=store.watchRoute(async text=>{
  if(epoch!==routeEpoch)return;
  try{
   if(text===null&&!migrating&&(routeSeed??localRoute)?.length){
    // Only initialize an absent document. An existing (even empty) route always wins.
    migrating=true;
    const current=await store.initializeRoute((routeSeed??localRoute).join('\n'));
    if(epoch===routeEpoch&&!routeReady)apply(current);
    return;
   }
   if(text===null&&migrating)return;
   apply(text);
  }catch{problem();}
 },problem);
}
function selected(){return orderedRooms(state.rooms,state.roomOrder,state.route);}
function roomOrderControls(){
 return '<div class="room-order-bar"><div class="room-order-toggle" role="group" aria-label="시험실 정렬">'+
 map([['route','순회 정렬'],['class','반별 정렬']],([key,label])=>'<button type="button" data-action="room-order" data-key="'+key+'" aria-pressed="'+(state.roomOrder===key)+'">'+label+'</button>')+
 '</div><button type="button" data-action="edit-route">순회 순서 설정</button></div>'+
 (routeSyncError?'<p class="room-order-note" role="status">'+e(routeSyncError)+'</p>':'')+
 (state.roomOrder==='route'?(state.route.length?'<p class="room-order-note">'+state.route.length+'곳 순회 순서 · 목록에 없는 시험실은 뒤에 표시돼요.</p>':'<p class="room-order-note">순회 순서를 설정하면 등록한 순서대로 표시돼요.</p>'):'');
}
function editRoute(){
 if(!routeReady){say(routeSyncError||'순회 순서를 불러오는 중이에요. 잠시 뒤 다시 눌러 주세요.');return;}
 const base=remoteRoute;
 show(frame('순회 순서 설정','<form id="route-form" class="stack"><label>시험실 이름 순서<textarea name="route" rows="7" maxlength="10099" placeholder="한 줄에 한 곳씩 또는 쉼표로 구분">'+e(state.route.join('\n'))+'</textarea></label><p class="muted">'+(demo?'데모 순서는 이 브라우저에만 저장돼요.':'순회 순서는 허용된 두 계정에 공통으로 저장돼요. 순회/반별 정렬 선택은 기기마다 따로 유지돼요.')+'</p><button class="primary">순회 순서 저장</button></form>'));
 document.querySelector('#route-form').routeBase=base;
}
function dates(){return [...new Set(state.sessions.filter(s=>!s.deletedAt).map(s=>s.date))].sort();}
const dateNavButtons=()=>'<div class="row date-nav" role="group" aria-label="날짜 이동"><button type="button" data-action="today">오늘</button><button type="button" data-action="date-prev">이전</button><button type="button" data-action="date-next">다음</button></div>';
const dateNavStatus=()=>'<p class="date-nav-status" data-date-status role="status" aria-live="polite"></p>';
function navigateDate(action){
 const options=dates(), direction=action==='date-prev'?-1:1;
 const next=action==='today'?dateKST():adjacentDate(options,state.date,direction);
 if(!next){
  const status=app.querySelector('[data-date-status]');
  if(status)status.textContent=options.length?(direction<0?'이전에 등록된 날짜가 없어요.':'다음에 등록된 날짜가 없어요.'):'등록된 날짜가 없어요.';
  return;
 }
 state.date=next;render();
 app.querySelector('.date-nav [data-action="'+action+'"]')?.focus({preventScroll:true});
}
function sessionRows(){return state.sessions.filter(x=>x.date===state.date&&!x.archived&&!x.deletedAt).sort((a,b)=>compareKey(a).localeCompare(compareKey(b),'ko',{numeric:true}));}
function examFor(s,r){return idx(state.assignments,cellId(s.id,r.id))??null;}
function roomCheck(s,r){return idx(state.checks,cellId(s.id,r.id));}
function found(s,r){const row=roomCheck(s,r),prev=previous(state.checks,state.sessions,s,r.id);const notices=signals(row,prev,r);return {row,prev,notices,st:status(row,notices)};}
function resetUrls(){
 if(viewer.open)viewer.close();
 for(const u of [...urls,...previewUrls.values()])URL.revokeObjectURL(u);
 urls=[];previewUrls.clear();
}
dialog.addEventListener('close',()=>{resetUrls();editing=null;});
dialog.addEventListener('cancel',ev=>{if(busy)ev.preventDefault();});
function show(html){resetUrls();body.innerHTML=html;if(!dialog.open)dialog.showModal();body.querySelector('.close')?.focus();}
function frame(title,inner){return '<div class="section-title"><h2>'+e(title)+'</h2><button type="button" class="close" data-action="close" aria-label="닫기">✕</button></div>'+inner;}
function mainError(txt){return txt?'<p class="err" role="alert">'+e(txt)+'</p>':'';}
function render(){
 account.innerHTML=user?'<span>'+e(user.email)+'</span>'+(demo?'':'<button data-action="logout">로그아웃</button>'):'';
 if(!allowed){app.innerHTML='<div class="hero"><div><div class="overline">WI-FI CHECK DESK</div><h1>고사실 Wi-Fi 점검</h1><p>시험실별 와이파이 기록을 한곳에서 확인하세요.</p></div></div><section class="card stack">'+
 (user?'<h2>담당자 권한이 필요해요</h2><p>관리자에게 이 Google 계정을 허용 목록에 추가해 달라고 요청하세요.</p><div><button data-action="logout">다른 계정으로 로그인</button></div>':store?'<h2>Google 계정으로 시작</h2><p>학교에서 승인한 Google 계정만 기록을 볼 수 있습니다.</p><div><button class="primary" data-action="login">Google 로그인</button></div>':'<h2>Firebase 연결 전</h2><p>운영 데이터베이스가 아직 연결되지 않았어요. 설치 안내를 참고해 Firebase 설정을 입력하세요.</p><div><a class="button" href="?demo=1">샘플 화면 열기</a></div>')+mainError(error)+'</section>';return;}
 const slots=sessionRows(),rooms=selected(),cells=slots.flatMap(s=>rooms.filter(r=>!isNoExam(examFor(s,r)?.subject)).map(r=>found(s,r)));
 const nav=[['overview','점검표','▦'],['rooms','시험실·SSID','⌂'],['schedule','날짜·교시','▤'],['settings','설정','✦']];
 app.innerHTML=(demo?'<div class="banner">데모 · 이 브라우저에만 저장됩니다. 실제 학교 데이터나 API 키를 넣지 마세요.</div>':'')+
 '<div class="hero"><div><div class="overline">WI-FI CHECK DESK</div><h1>시험실 무선 환경 점검</h1><p>2.4 / 5 / 6 GHz · 교시별 스크린샷과 이상 징후 기록</p></div><div class="stats"><div class="stat"><b>'+cells.length+'</b>선택일 점검 칸</div><div class="stat"><b>'+cells.filter(x=>x.st==='ok').length+'</b>기록 완료</div><div class="stat"><b>'+cells.filter(x=>x.st==='attention').length+'</b>확인 필요</div></div></div>'+
 '<nav class="nav" aria-label="메뉴">'+map(nav,([k,l,i])=>'<button data-action="tab" data-key="'+k+'" '+(state.tab===k?'aria-current="page" class="active"':'')+'><span class="nav-icon" aria-hidden="true">'+i+'</span><span>'+l+'</span></button>')+'</nav>'+mainError(error)+
 (state.tab==='overview'?overview(slots,rooms):state.tab==='rooms'?roomList():state.tab==='schedule'?scheduleList():settings());
}
function overview(slots,rooms){
 const rank=state.roomOrder==='route'?routeRank(state.route):new Map();
 return '<div class="toolbar"><div class="row date-row"><label>점검 날짜<input id="day" type="date" value="'+e(state.date)+'"></label>'+
 (dates().length?'<label>등록된 날짜<select id="savedDay">'+option('','날짜 선택','')+map(dates(),d=>option(d,d,state.date))+'</select></label>':'')+
 '<label class="checkbox"><input id="only" type="checkbox" '+(state.only?'checked':'')+'> 확인 필요만</label></div><div class="row compact-actions">'+dateNavButtons()+'<span class="grow"></span><button data-action="reload">새로고침</button><button data-action="export">선택일 CSV</button></div>'+dateNavStatus()+'</div>'+
 (!rooms.length||!slots.length?'<div class="empty">'+(!rooms.length?'시험실과 기준 SSID를 먼저 등록하세요. ':'')+(!slots.length?'이 날짜에 등록된 교시가 없어요.':'')+'<p>'+(!rooms.length?'<button class="primary" data-action="room">시험실 추가</button> ':'')+(!slots.length?'<button data-action="session">교시 추가</button>':'')+'</p></div>':'')+
 roomOrderControls()+
 (rooms.some(r=>classroomTone(r.name))||slots.some(s=>rooms.some(r=>isNoExam(examFor(s,r)?.subject)))?
 '<div class="class-legend" aria-label="점검표 색상 안내"><span class="legend-sky">1~4반</span><span class="legend-pink">5~6반</span><span class="legend-no-exam">시험 없음</span></div>':'')+
 map(slots,s=>{
 const excluded=rooms.filter(r=>isNoExam(examFor(s,r)?.subject)).length;
 const visible=rooms.filter(r=>!state.only||(!isNoExam(examFor(s,r)?.subject)&&found(s,r).st==='attention'));
 return '<section class="group"><div class="section-title"><div><h2>'+e(s.title)+'</h2><small>'+e(s.start)+'–'+e(s.end)+' · '+(kinds[s.kind]??'고사')+'</small></div><span class="badge">'+rooms.length+'개 실'+(excluded?' · 시험 없음 '+excluded:'')+'</span></div><div class="grid">'+map(visible,r=>{
 const exam=examFor(s,r),noExam=isNoExam(exam?.subject),tone=classroomTone(r.name),stop=rank.get(roomKey(r.name));
 const start='<button class="tile'+(tone?' class-group-'+tone:'')+(noExam?' is-no-exam':'')+'" data-action="cell" data-key="'+e(s.id)+'" data-room="'+e(r.id)+'"><span class="cell-head"><strong>'+(stop?'<span class="route-stop" aria-label="순회 '+stop+'번">'+stop+'</span> ':'')+e(r.name)+'</strong>';
 if(noExam)return start+'<span class="badge no-exam-badge">시험 없음</span></span><small>점검 대상 아님</small></button>';
 const {row,notices,st}=found(s,r);
 return start+'<span class="badge '+st+'">'+statusLabels[st]+'</span></span>'+(drafts.has(cellId(s.id,r.id))?'<span class="badge draft-badge">사진 '+drafts.get(cellId(s.id,r.id)).photos.length+'장 보관 · 판독 대기</span>':'')+examLabel(exam)+'<span class="bandlist">'+map(bands,([k,l])=>'<span class="pill '+(row?.bands?.[k]?.path?'have':'')+'">'+l+(row?.bands?.[k]?.path?' ✓':row?.bands?.[k]?.visibility==='absent'?' !':row?.bands?.[k]?.visibility==='not_applicable'?' —':'')+'</span>')+'</span><small>'+e(notices[0]||(row?.ai?.stale?'이전 AI 분석 · 재분석 필요':row?.ai?.summary)||r.ssids?.join(', ')||'')+'</small></button>';
 })+(!visible.length?'<p class="muted">표시할 기록이 없어요.</p>':'')+'</div></section>';
 });
}
function roomList(){return '<section class="card"><div class="section-title"><h2>시험실과 기준 SSID</h2><button class="primary" data-action="room">시험실 추가</button></div><p class="muted">공통 SSID와 대역별 SSID를 설정할 수 있어요. 아카이브해도 기존 기록은 남습니다.</p><div class="items">'+map(state.rooms.sort((a,b)=>a.name.localeCompare(b.name,'ko',{numeric:true})),r=>'<div class="item"><div><strong>'+e(r.name)+'</strong> '+(r.archived?'<span class="badge">아카이브</span>':'')+'<br><small>'+e(r.ssids?.join(', ')||'공통 SSID 없음')+' '+map(bands,([k,l])=>r.ssidsByBand?.[k]?.length?' · '+l+': '+e(r.ssidsByBand[k].join(', ')):'')+'</small></div><button data-action="room" data-key="'+e(r.id)+'">수정</button></div>')+(!state.rooms.length?'<div class="empty">등록된 시험실이 없어요.</div>':'')+'</div></section>';}
function scheduleList(){
 const slots=state.sessions.filter(x=>x.date===state.date&&!x.deletedAt).sort((a,b)=>compareKey(a).localeCompare(compareKey(b)));
 const trash=state.sessions.filter(x=>x.deletedAt).sort((a,b)=>b.deletedAt.localeCompare(a.deletedAt));
 return '<section class="card stack"><div class="section-title"><h2>날짜와 교시</h2><div class="row"><button data-action="bulk">여러 교시</button><button class="primary" data-action="session">교시 추가</button></div></div>'+
 '<div class="row date-row"><label>교시 날짜<input id="scheduleDay" type="date" value="'+e(state.date)+'"></label>'+
 (dates().length?'<label>등록된 날짜<select id="scheduleSavedDay">'+option('','날짜 선택','')+map(dates(),day=>option(day,day,state.date))+'</select></label>':'')+
 dateNavButtons()+'</div>'+dateNavStatus()+
 '<p class="muted">선택한 날짜의 교시만 표시합니다. 다른 날짜에 같은 교시 이름을 써도 시간이 각각 저장돼요.</p><div class="items" id="schedule-items">'+
 map(slots,x=>'<div class="item"><div><strong>'+e(x.title)+'</strong> '+(x.archived?'<span class="badge">아카이브</span>':'')+'<br><small>'+e(x.start)+'–'+e(x.end)+' · '+(kinds[x.kind]??'고사')+'</small></div><div class="row period-actions"><button data-action="session" data-key="'+e(x.id)+'">수정</button><button class="period-delete" data-action="trash-period" data-key="'+e(x.id)+'">삭제</button></div></div>')+
 (!slots.length?'<div class="empty">이 날짜에 등록된 교시가 없어요.</div>':'')+'</div>'+
 '<div class="schedule-trash"><button type="button" data-action="toggle-trash" aria-controls="period-trash-list" aria-expanded="'+state.trashOpen+'">휴지통 ('+trash.length+')</button>'+
 '<div id="period-trash-list" class="items" '+(state.trashOpen?'':'hidden')+'><p class="muted">삭제한 교시의 사진, 분석과 감독 배정은 그대로 남아요. 복원하면 원래 날짜에 다시 표시됩니다.</p>'+
 map(trash,x=>'<div class="item"><div><strong>'+e(x.date)+' · '+e(x.title)+'</strong><br><small>'+e(x.start)+'–'+e(x.end)+' · '+(kinds[x.kind]??'고사')+'</small></div><button data-action="restore-period" data-key="'+e(x.id)+'">복원</button></div>')+
 (!trash.length?'<div class="empty">휴지통이 비어 있어요.</div>':'')+'</div></div></section>';
}
async function movePeriod(key,restore=false){
 const p=idx(state.sessions,key);
 if(!p||Boolean(p.deletedAt)!==restore)return;
 if(!restore&&!confirm(p.date+' '+p.title+'을 휴지통으로 옮길까요? 사진과 점검 기록은 남습니다.'))return;
 if(restore&&state.sessions.some(s=>s.id!==p.id&&!s.deletedAt&&!s.archived&&s.date===p.date&&s.title===p.title&&s.start===p.start)){
  say('같은 날짜와 시작 시간에 같은 이름의 교시가 있어요. 그 교시를 수정하거나 삭제한 뒤 복원해 주세요.');return;
 }
 await work(async()=>{
  const row={...p,deletedAt:restore?'':new Date().toISOString()};
  await store.applyPlan([{collection:'sessions',before:p,row}]);
  state.trashOpen=true;
  if(restore)state.date=p.date;
  await reload();say(restore?'교시를 복원했어요.':'교시를 휴지통으로 옮겼어요.');
 });
}
const examNames={subject:'시험 과목',chief:'정감독',assistant:'부감독'};
function examLabel(exam){
 if(!exam)return '';
 if(isNoExam(exam.subject))return '<span class="exam-tile"><span class="badge no-exam-badge">시험 없음</span></span>';
 return '<span class="exam-tile">'+(exam.subject?'<b>'+e(exam.subject)+'</b>':'')+
  map(['chief','assistant'],k=>exam[k]?'<small>'+examNames[k]+' '+e(exam[k])+'</small>':'')+'</span>';
}
function examEditor(exam){
 const none=isNoExam(exam?.subject);
 return '<details class="exam-editor" '+(exam&&planFields.some(k=>exam[k])?'open':'')+'><summary>시험 과목 · 감독 배정</summary>'+
  '<label class="checkbox exam-none-toggle"><input type="checkbox" name="exam-no-exam" '+(none?'checked':'')+'> 시험 없음</label>'+
  '<div class="three exam-fields" '+(none?'hidden':'')+'>'+map(planFields,k=>'<label>'+examNames[k]+'<input name="exam-'+k+'" maxlength="80" value="'+e(none&&k==='subject'?'':exam?.[k])+'"></label>')+'</div>'+
  '<p class="muted exam-no-study" '+(none?'':'hidden')+'>점검표에서 시험 없음으로 표시해요. 이미 저장된 사진이나 점검 기록은 남습니다.</p>'+
  '<button type="button" data-action="save-exam">시험 정보만 저장</button></details>';
}
function syncExamEditor(form,fromSubject=false){
 const toggle=form.elements['exam-no-exam'],subject=form.elements['exam-subject'];
 if(!toggle||!subject)return;
 if(fromSubject&&isNoExam(subject.value)){toggle.checked=true;subject.value='';}
 const editor=toggle.closest('.exam-editor');
 editor.querySelector('.exam-fields').hidden=toggle.checked;editor.querySelector('.exam-no-study').hidden=!toggle.checked;
}
function examValues(form,tag){
 const values=Object.fromEntries(planFields.map(k=>[k,String(form.elements['exam-'+k]?.value??'').trim()]));
 values.subject=form.elements['exam-no-exam']?.checked?NO_EXAM:examSubject(values.subject);
 if(!tag.assignment&&!Object.values(values).some(Boolean))return null;
 return {id:cellId(tag.s.id,tag.r.id),roomId:tag.r.id,sessionId:tag.s.id,...values};
}
function rememberExam(tag,row){
 tag.assignment=row;state.assignments=[...state.assignments.filter(x=>x.id!==row.id),row];
}
async function saveExam(){
 if(!editing)return;
 const tag=editing, row=examValues(body.querySelector('#record-form'),tag);
 if(!row||canonical(row)===canonical(tag.assignment)){say('변경된 시험 정보가 없어요.');return;}
 await work(async()=>{await store.applyPlan([{collection:'examAssignments',before:tag.assignment,row}]);rememberExam(tag,row);render();say('시험 정보만 저장했어요.');});
}
function importSection(){
 return '<section class="card stack plan-import"><h2>시험표 · 감독 배정 일괄 등록</h2><p>CSV 파일, 엑셀에서 복사한 표, 마크다운 표를 사용할 수 있어요. 입력은 브라우저에서 처리하며 AI에 보내지 않습니다.</p>'+
  '<div class="row"><button type="button" data-action="plan-template" data-key="csv">CSV 양식 받기</button><button type="button" data-action="plan-template" data-key="md">마크다운 양식 받기</button></div>'+
  '<label>CSV 또는 마크다운 파일<input id="plan-file" type="file" accept=".csv,.tsv,.txt,.md,text/plain,text/csv,text/tab-separated-values"></label>'+
  '<label>표 붙여넣기<textarea id="plan-input" rows="7" maxlength="200000" placeholder="날짜,교시,시작,종료,시험실,시험 과목,정감독,부감독,구분"></textarea></label>'+
  '<small>한 줄에 교시와 시험실 한 조합을 입력하세요. 시험이 없으면 과목에 ‘시험없음’을 입력하세요. 기존 배정에서 비워 둔 칸은 유지됩니다. 새 교시는 시작 시간이 필요하고 종료를 비우면 50분이 더해져요.</small>'+
  '<div class="row"><button type="button" class="primary" data-action="plan-preview">반영 미리보기</button></div><div id="plan-result" role="status"></div></section>';
}
function downloadTemplate(type){
 const md=type==='md', blob=new Blob([md?'':'\ufeff',templateText(state.date,type)],{type:(md?'text/markdown':'text/csv')+';charset=utf-8'});
 const url=URL.createObjectURL(blob), a=document.createElement('a');a.href=url;a.download='examwifi-시험표-양식.'+(md?'md':'csv');a.click();setTimeout(()=>URL.revokeObjectURL(url),15000);
}
async function planFile(input){
 const file=input.files?.[0], text=document.querySelector('#plan-input');if(!file||!text)return;
 if(file.size>700000){say('700KB 이하의 텍스트 파일을 선택해 주세요.');return;}
 try{
  const bytes=await file.arrayBuffer();let value;
  try{value=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{value=new TextDecoder('euc-kr',{fatal:true}).decode(bytes);}
  if(value.length>200000)throw Error('내용이 너무 길어요. 최대 120행씩 나눠 주세요.');
  if(text.isConnected){text.value=value;importPreview=null;document.querySelector('#plan-result').textContent='파일을 읽었어요. 미리보기를 눌러 확인하세요.';}
 }catch(err){say(message(err));}
}
function planPreview(){
 const target=document.querySelector('#plan-result');importPreview=null;
 try{
  const plan=compilePlan(parsePlan(document.querySelector('#plan-input').value),state,id);
  importPreview=plan;
  const changes=c=>plan.ops.filter(a=>a.collection===c);
  const slots=changes('sessions'), rooms=changes('rooms'), assignments=changes('examAssignments');
  const row=(title,label,extra='')=>'<li><strong>'+e(title)+'</strong><span>'+e(label)+'</span>'+extra+'</li>';
  target.innerHTML='<div class="plan-preview"><h3>반영 전 확인</h3><p>교시 '+slots.length+'건, 새 시험실 '+rooms.length+'개, 과목·감독 '+assignments.length+'건이 변경됩니다.</p>'+
  (rooms.length?'<p><strong>새 시험실:</strong> '+e(rooms.map(x=>x.row.name).join(', '))+'</p>':'')+
  (slots.some(x=>x.before)?'<p><strong>시간 변경:</strong> '+e(slots.filter(x=>x.before).map(x=>x.row.date+' '+x.row.title+' '+x.before.start+'–'+x.before.end+' → '+x.row.start+'–'+x.row.end).join(' / '))+'</p>':'')+
  '<ul>'+map(plan.preview,({slot,room,assignment})=>row(slot.date+' · '+slot.title,slot.start+'–'+slot.end+' · '+kinds[slot.kind]+(room?' · '+room.name:''),examLabel(assignment)))+'</ul>'+
  (plan.ops.length?'<button type="button" class="primary" data-action="plan-apply">이대로 반영</button>':'<p>기존 기록과 같아서 반영할 변경이 없어요.</p>')+'</div>';
 }catch(err){target.innerHTML=mainError(message(err));}
}
async function applyImport(){
 const plan=importPreview;if(!plan?.ops.length)return;
 await work(async()=>{
  await store.applyPlan(plan.ops);importPreview=null;state.date=plan.preview[0].slot.date;state.tab='schedule';await reload();
  say('시험표를 반영했어요. 첫 날짜의 교시를 표시합니다.');
 },'시험표를 저장하고 있어요…');
}
function clearAIKey(){state.key='';state.remember=false;state.models=[];state.modelStatus='';}
function selectAIProvider(p){
 clearAIKey();state.provider=p;
 const slot=keySlots[p];
 if(slot){state.key=slot.key;state.remember=slot.remember;state.model[p]=slot.model;}
}
function resetAI(){
 keySlots={};clearAIKey();state.provider='openai';state.model={...defaultModels};activeUid='';
}
async function restoreAI(uid){
 resetAI();activeUid=uid;
 try{
  const prefs=await getAiPrefs(uid);
  if(activeUid!==uid||user?.uid!==uid||!allowed)return;
  keySlots=Object.fromEntries(Object.entries(prefs.result).map(([p,value])=>[p,{...value,remember:true}]));
  selectAIProvider(prefs.selected);
 }catch{/* browser storage can be disabled; temporary use still works */}
}
async function applyAI({provider,key,model,remember}){
 const uid=activeUid, old=keySlots[provider];
 if(key&&!/^[!-~]{12,300}$/.test(key))throw Error('API 키를 확인해 주세요.');
 if(remember&&!key)throw Error('먼저 API 키를 입력해 주세요.');
 let persisted=old?.remember??false;
 if(uid&&(remember||persisted)){
  try{await putAiPref(uid,provider,remember?{key,model}:null);persisted=remember;}
  catch{throw Error('브라우저 저장 설정을 바꾸지 못했어요. 사이트 저장소가 허용되어 있는지 확인해 주세요.');}
 }
 if(activeUid!==uid||!allowed||state.provider!==provider)return '';
 if(key&&key!==state.key){state.models=[];state.modelStatus='';}
 keySlots[provider]={key,model,remember:persisted};
 state.key=key;state.model[provider]=model;state.remember=persisted;
 return persisted?'이 브라우저에 키와 모델을 기억했어요.':'이 탭에만 적용했어요.';
}
async function forgetAI(){
 const provider=state.provider;
 await work(async()=>{
  if(keySlots[provider]?.remember)await putAiPref(activeUid,provider,null);
  delete keySlots[provider];clearAIKey();state.model[provider]=defaultModels[provider];render();
  say('이 제공사의 키를 지웠어요.');
 });
}
const lockKey=uid=>'examwifi-api-lock-v1:'+uid;
function isApiLocked(){
 const uid=user?.uid;if(!uid)return false;
 if(transientApiLocks.has(uid))return transientApiLocks.get(uid);
 try{return localStorage.getItem(lockKey(uid))==='1';}catch{return false;}
}
function syncApiLock(){
 const locked=isApiLocked(),input=document.querySelector('#api-lock-toggle');
 if(input)input.checked=locked;
 const status=document.querySelector('[data-api-lock-status]');
 if(status)status.textContent=locked?'잠김 · 외부 API 호출 안 함':'켜짐 · 외부 API 호출 가능';
 const models=document.querySelector('[data-action="list-models"]');
 if(models)models.disabled=demo||!aiEnabled||locked;
}
function setApiLock(locked){
 const uid=user?.uid;if(!uid||demo||!aiEnabled)return;
 try{localStorage.setItem(lockKey(uid),locked?'1':'0');transientApiLocks.delete(uid);}
 catch{transientApiLocks.set(uid,locked);}
 syncApiLock();say(locked?'API 사용을 잠갔어요. 키와 모델은 그대로예요.':'API 사용을 다시 켰어요.');
}
const lockedNotice='설정 → API 사용 잠그기를 해제한 뒤 다시 시도해 주세요.';
window.addEventListener('storage',ev=>{if(user?.uid&&ev.key===lockKey(user.uid))syncApiLock();});
function settings(){
 const disabled=demo||!aiEnabled?' disabled':'';
 return importSection()+'<section class="card settings stack"><h2>AI 분석 설정</h2><div class="banner">'+(demo?'데모는 외부 AI를 호출하지 않아요.':aiEnabled?'기본은 이 탭에서만 사용합니다. 원하면 같은 브라우저에서 Google 계정별로 키와 모델을 기억할 수 있어요. 분석할 때는 키와 사진이 선택한 AI 제공사로 전송됩니다.':'배포 설정에서 AI 연동이 꺼져 있어요.')+'</div>'+
  (demo||!aiEnabled?'':'<div class="api-lock-box"><label class="checkbox"><input type="checkbox" id="api-lock-toggle" '+(isApiLocked()?'checked':'')+'> API 사용 잠그기</label>'+
   '<small data-api-lock-status role="status">'+(isApiLocked()?'잠김 · 외부 API 호출 안 함':'켜짐 · 외부 API 호출 가능')+'</small>'+
   '<small>이 브라우저에서 사진 판독, 기록 분석, 모델 조회를 차단해요. 키와 모델은 지우지 않아요.</small></div>')+
  '<form class="stack" id="ai-settings"><label>제공사<select name="provider" id="provider">'+option('openai','OpenAI',state.provider)+option('anthropic','Claude (Anthropic)',state.provider)+'</select></label><label>API 키<input name="key" type="password" autocomplete="off" placeholder="'+(state.key?(state.remember?'이 브라우저에 저장됨 · 바꿀 때만 입력':'현재 탭에 키 있음 · 바꿀 때만 입력'):'API 키 입력')+'" maxlength="300"'+disabled+'></label><label class="checkbox"><input name="remember" type="checkbox" '+(state.remember?'checked':'')+disabled+'> 이 브라우저에서 키와 모델 기억</label><small>Firebase나 다른 기기에 저장·동기화하지 않아요. 공유 브라우저이거나 같은 GitHub Pages 도메인의 다른 사이트를 신뢰할 수 없다면 저장하지 마세요.</small><div class="row"><button type="button" data-action="list-models"'+(isApiLocked()?' disabled':disabled)+'>모델 불러오기</button><button type="button" data-action="clear-key"'+disabled+'>이 제공사의 키 지우기</button></div>'+
  (state.models.length?'<label>이미지 분석 모델<select name="modelList">'+option('','모델 선택',state.model[state.provider])+map(state.models,m=>option(m.id,m.label,state.model[state.provider]))+'</select></label>':'')+
  '<p class="muted model-status" role="status">'+e(state.modelStatus||'키를 입력하고 모델 불러오기를 누르세요.')+'</p><label>모델 ID (직접 입력 가능)<input name="model" required maxlength="60" value="'+e(state.model[state.provider])+'"'+disabled+'></label><div class="row"><button class="primary"'+disabled+'>AI 설정 적용</button></div></form><p class="muted">ChatGPT Plus 구독과 API 과금은 별개예요. 업체 전송이 허용된 자료만 사용하고, 학생 정보나 외부 SSID가 찍혔다면 먼저 가려 주세요.</p></section>';
}
async function loadModels(button){
 if(demo||!aiEnabled)return;
 if(isApiLocked()){say(lockedNotice);return;}
 const f=button.form, provider=state.provider, key=f.elements.key.value.trim()||state.key;
 if(!key){say('먼저 API 키를 입력해 주세요.');f.elements.key.focus();return;}
 const status=f.querySelector('.model-status');status.textContent='모델을 불러오는 중…';
 const fields=[...f.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled)')];
 for(const node of fields)node.disabled=true;
 try{
  const {models}=await store.listModels({provider,apiKey:key});
  if(!f.isConnected||state.provider!==provider)return;
  const prior=f.elements.model.value.trim(), chosen=models.find(m=>m.id===prior)||models.find(m=>m.id===defaultModels[provider])||models.find(m=>/(?:^|[-.])(?:haiku|luna|mini|nano)(?:[-.]|$)/.test(m.id))||models[0];
  await applyAI({provider,key,model:chosen?.id||prior||defaultModels[provider],remember:f.elements.remember.checked});
  if(!f.isConnected||state.provider!==provider)return;
  state.models=models;
  state.modelStatus=models.length?models.length+'개 모델을 불러왔어요. 선택을 바꾼 뒤 AI 설정 적용을 누르세요.':'이 키에서 이미지 분석용 모델을 찾지 못했어요. 지원되는 모델 ID를 직접 입력할 수도 있어요.';
  render();
  document.querySelector('#ai-settings').elements.modelList?.focus();
 }catch(err){if(f.isConnected){status.textContent=message(err);say(message(err));}}
 finally{for(const node of fields)node.disabled=false;}
}
function timeField(name,label,value){
 const [h,m]=value.split(':');
 const mins=timeMinutes.includes(m)?timeMinutes:[...timeMinutes,m].filter(Boolean).sort();
 return '<fieldset class="time-control" data-time="'+name+'"><legend>'+label+'</legend><div class="time-picks">'+
  '<label>시<select aria-label="'+label+' 시" data-clock-part="hour">'+option('','시',h)+map(timeHours,x=>option(x,x,h))+'</select></label>'+
  '<label>분<select aria-label="'+label+' 분" data-clock-part="minute">'+option('','분',m)+map(mins,x=>option(x,x,m))+'</select></label></div>'+
  '<label class="time-manual">직접 입력<input aria-label="'+label+' 시간 직접 입력" inputmode="numeric" name="'+name+'" required maxlength="5" placeholder="0900" value="'+e(value)+'"></label></fieldset>';
}
function syncTimePicks(control,time){
 const [h='',m='']=time.split(':'), field=control.querySelector('[data-clock-part=minute]');
 const mins=m&&!timeMinutes.includes(m)?[...timeMinutes,m].sort():timeMinutes;
 field.innerHTML=option('','분',m)+map(mins,x=>option(x,x,m));
 control.querySelector('[data-clock-part=hour]').value=h;
}
function updateTime(form,name,time){
 const input=form.elements[name], control=input.closest('[data-time]');
 syncTimePicks(control,time);
 if(name==='start'&&time&&time!==form.dataset.lastStart){
  form.dataset.lastStart=time;
  const end=defaultEndTime(time);
  form.elements.end.value=end;syncTimePicks(form.elements.end.closest('[data-time]'),end);
  form.querySelector('.time-help').textContent=end?'종료 시간은 시작 50분 뒤로 채웠어요. 직접 바꿀 수 있어요.':'자정을 넘는 교시는 등록할 수 없어요. 종료 시간을 직접 입력해 주세요.';
 }
}
const split=x=>[...new Set(String(x||'').split(/[\n,]/).map(v=>v.trim()).filter(Boolean))].slice(0,25);
function roomForm(key){const r=idx(state.rooms,key)??{};show(frame(r.id?'시험실 수정':'시험실 추가','<form id="room-form" class="stack" data-key="'+e(r.id??'')+'"><label>시험실 이름<input name="name" required maxlength="80" placeholder="예: 3학년 1반" value="'+e(r.name)+'"></label><label>공통 기준 SSID (쉼표 또는 줄바꿈)<textarea name="ssids" maxlength="600" placeholder="예: SCHOOL-EXAM">'+e(r.ssids?.join(', '))+'</textarea></label><div class="three">'+map(bands,([k,l])=>'<label>'+l+' 전용 SSID<input name="ssid'+k+'" maxlength="250" value="'+e(r.ssidsByBand?.[k]?.join(', '))+'"></label>')+'</div><label class="checkbox"><input name="archived" type="checkbox" '+(r.archived?'checked':'')+'> 현재 점검표에서 숨기기</label><div class="dialog-actions"><button class="primary">저장</button></div></form>'));}
function sessionForm(key,bulk=false){const s=idx(state.sessions,key)??{};if(s.deletedAt)return;show(frame(bulk?'여러 교시 한 번에 등록':s.id?'교시 수정':'교시 추가','<form id="'+(bulk?'bulk-form':'session-form')+'" class="stack" data-key="'+e(s.id??'')+'" data-last-start="'+e(s.start||'09:00')+'"><div class="fields"><label>날짜<input type="date" name="date" required value="'+e(s.date||state.date)+'"></label><label>구분<select name="kind">'+option('exam','고사',s.kind)+option('test','테스트',s.kind)+'</select></label></div>'+
 (bulk?'<label>교시,시작,종료 · 종료를 비우면 50분 자동 추가<textarea name="periods" rows="5" required placeholder="1교시,09:00&#10;2교시,10:05,10:55"></textarea></label>':'<label>교시 / 점검 이름<input name="title" required maxlength="70" placeholder="예: 1교시" value="'+e(s.title)+'"></label><div class="fields">'+timeField('start','시작',s.start||'09:00')+timeField('end','종료',s.end||'09:50')+'</div><small class="time-help" aria-live="polite">5분 단위로 고르거나 0903처럼 직접 입력하세요.</small><label class="checkbox"><input type="checkbox" name="archived" '+(s.archived?'checked':'')+'> 현재 점검표에서 숨기기</label>')+
 '<div class="dialog-actions"><button class="primary">저장</button></div></form>'));}
function readingsMarkup(items){
 return items?.length?'<div class="ai-readings"><strong>자동 판독 · '+items.length+'개 · 신호 강한 순</strong><ul>'+map(strongestFirst(items),v=>'<li><span><b>'+e(v.ssid||'SSID 판독 불가')+'</b>'+(v.truncated?' <small class="read-cut">일부만 판독</small>':'')+'<small class="reading-values">채널 '+e(v.channel??'—')+' · '+e(v.dbm==null?'신호 —':v.dbm+' dBm')+'</small></span></li>')+'</ul></div>':'';
}
function representativeText(data,hasReadings,hasExpected){
 const parts=[data.ssid,data.channel!=null?'채널 '+data.channel:'',data.dbm!=null?data.dbm+' dBm':''].filter(Boolean);
 return parts.length?'비교용 대표값: '+parts.join(' · '):hasReadings&&hasExpected?'등록한 기준 SSID는 판독되지 않았어요. 아래 판독값은 모두 저장돼요.':'자동 판독값이 없으면 사진을 판독하거나, 필요할 때만 직접 입력하세요.';
}
function analysisCard(ai){
 if(!ai)return '';
 const view=reportView(ai),bucket={normal:'특이사항 없음',attention:'확인 필요',insufficient:'판독 제한'};
 return '<section class="card analysis-report"><div class="section-title"><strong>'+(ai.stale?'이전 AI 분석':'최근 AI 분석')+'</strong><span class="badge '+(ai.stale||ai.level==='attention'?'attention':'')+'">'+e(ai.stale?'재분석 필요':bucket[ai.level])+'</span></div>'+
  '<small>'+e(ai.model)+' · '+e(ai.at?.slice(0,10))+'</small><p class="analysis-summary">'+e(view.summary)+'</p>'+
  (ai.stale?'<p class="notice">사진 또는 측정값이 바뀌었어요. 아래는 이전 분석이고, 새 분석이 완료되면 교체돼요.</p>':'')+
  (view.incomplete?'<p class="notice">이전 분석이 중간에 끝났어요. 남은 부분만 표시합니다. 전체 결과를 보려면 다시 분석해 주세요.</p>':'')+
  map(view.sections,section=>'<section class="report-section"><h4>'+e(section.title)+'</h4>'+map(section.lines,line=>'<p>'+e(line)+'</p>')+'</section>')+'</section>';
}
function batchPanel(){
 return '<section class="batch-panel"><div class="section-title"><h3>스크린샷 한 번에 등록</h3><small>최대 3장</small></div>'+
 '<p>사진을 고르면 이 브라우저에 바로 임시 보관돼요. 지금은 다음 실로 이동하고, 나중에 판독할 수 있어요. 다른 기기와 공유되지 않으니 공식 저장 전까지 원본은 남겨 두세요.</p>'+
 '<label class="upload-control"><span>사진 여러 장 선택</span><input name="batch" type="file" multiple accept="image/png,image/jpeg,image/webp" aria-label="사진 여러 장 선택"></label>'+
 '<div id="batch-status" role="status"></div><div id="batch-items"></div><div class="row" id="batch-actions" hidden>'+
 '<button type="button" data-action="draft-next">보관하고 다음 실</button>'+
 (demo||!aiEnabled?'':'<button class="primary" type="button" data-action="scan-batch">AI 판독 · 배치 · 저장</button>')+
 '<button type="button" data-action="apply-batch">대역 지정 후 저장</button><button type="button" data-action="drop-batch">보관 삭제</button></div>'+
 (demo||!aiEnabled?'':'<small>AI 판독 버튼을 누르면 선택한 사진을 '+(state.provider==='openai'?'OpenAI':'Anthropic')+'에 보내고, 대역이 모두 확인되면 공식 기록에 저장해요.</small>')+'</section>';
}
function expectedFor(room,k){return room.ssidsByBand?.[k]?.length?room.ssidsByBand[k]:(room.ssids??[]);}
function assignPreview(k,blob,name=blob?.name){
 const box=body.querySelector('#band-'+k);
 if(!box)return;
 editing.picked.add(k);preview(blob,k,null,name);
 const tag=box.querySelector('.section-title .badge');tag.textContent='저장 대기';tag.classList.remove('ok');
 const rm=box.querySelector('[name="remove'+k+'"]');if(rm)rm.checked=false;
}
function mountDraft(tag,draft){
 tag.draft=draft;
 tag.batch=(draft?.photos??[]).map(x=>{const url=URL.createObjectURL(x.blob);urls.push(url);return {...x,url};});
}
function updateBatchUI(note=''){
 const tag=editing,batch=tag?.batch??[],root=body.querySelector('#batch-items');
 if(!root)return;
 root.innerHTML=map(batch,(entry,i)=>'<div class="batch-item"><img src="'+e(entry.url)+'" alt="선택 사진 '+(i+1)+'"><div><b>'+e(entry.name)+'</b>'+
  '<label>사진 '+(i+1)+' 대역<select data-batch-slot="'+i+'">'+option('','대역 선택',entry.band)+map(bands,([k,l])=>option(k,l,entry.band))+'</select></label></div></div>');
 body.querySelector('#batch-actions').hidden=!batch.length;
 const next=body.querySelector('[data-action="draft-next"]');if(next)next.hidden=!tag?.nextRoom;
 body.querySelector('#batch-status').textContent=note||(batch.length?'이 브라우저에 사진 '+batch.length+'장 보관됨 · 아직 공식 기록에는 저장되지 않았어요.':'');
}
async function pickBatch(input){
 const files=Array.from(input.files??[]);input.value='';
 if(!files.length||!editing||busy)return;
 if(files.length>3){say('한 번에 최대 3장까지 선택할 수 있어요.');return;}
 const tag=editing,owner=draftOwner(),cell=cellId(tag.s.id,tag.r.id);
 if(tag.batchReady){say('먼저 저장을 재시도하거나 이 기록을 닫았다 다시 열어 주세요.');return;}
 if(tag.draft&&!confirm('이 교실에 임시 보관한 사진을 지금 고른 사진으로 바꿀까요? 이미 저장된 점검 기록은 유지됩니다.'))return;
 await work(async()=>{
  updateBatchUI('사진을 이 브라우저에 보관하고 있어요…');
  input.disabled=true;
  try{
   const photos=[];for(const file of files)photos.push({name:file.name,blob:await processImage(file,2*1024*1024),band:''});
   const draft={token:id(),photos};
   await putDraft(owner,cell,draft);
   if(editing!==tag||owner!==draftOwner()||!allowed)return;
   for(const entry of tag.batch)URL.revokeObjectURL(entry.url);
   drafts.set(cell,draft);mountDraft(tag,draft);tag.batchReady=false;render();updateBatchUI();
   say('사진 '+photos.length+'장을 이 브라우저에 보관했어요.');
  }catch(err){updateBatchUI('사진을 보관하지 못했어요. 원본을 다시 선택해 주세요.');throw err;}
  finally{input.disabled=false;}
 });
}
function asBase64(blob){
 return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(Error('사진을 읽지 못했어요.'));reader.readAsDataURL(blob);});
}
async function rememberDraftChoices(tag){
 const draft={token:tag.draft.token,photos:tag.batch.map(({url,...photo})=>photo)};
 const cell=cellId(tag.s.id,tag.r.id),owner=draftOwner();
 await putDraft(owner,cell,draft);
 if(editing===tag&&owner===draftOwner()){tag.draft=draft;drafts.set(cell,draft);}
}
async function clearBatch(tag){
 if(!tag?.draft)return;
 const cell=cellId(tag.s.id,tag.r.id),token=tag.draft.token;
 await removeDraft(draftOwner(),cell,token);
 if(drafts.get(cell)?.token===token)drafts.delete(cell);
}
async function dropBatch(){
 const tag=editing;if(!tag?.draft||!confirm('이 브라우저에 임시 보관한 사진만 지울까요? 저장된 점검 기록은 유지됩니다.'))return;
 await work(async()=>{await clearBatch(tag);render();recordForm(tag.s.id,tag.r.id);say('임시 보관 사진을 지웠어요.');});
}
async function finishBatch(useAI){
 const tag=editing,batch=tag?.batch;
 if(!batch?.length)return;
 if(useAI&&(!aiEnabled||demo))return;
 if(useAI&&isApiLocked()){saveStatus(lockedNotice,'error',true);say(lockedNotice);return;}
 if(useAI&&!state.key){say('AI 설정에서 API 키를 입력하거나 대역을 직접 지정해 주세요.');return;}
 const provider=state.provider,form=body.querySelector('#record-form');
 if(!form.reportValidity())return;
 await work(async()=>{
  const fileInput=form.elements.batch;
  fileInput.disabled=true;
  const finish=()=>editing===tag&&allowed;
  try{
   if(useAI&&!tag.batchReady&&!batch.every(x=>Object.hasOwn(bandLabels,x.band))){
    updateBatchUI('선택 탭과 측정값을 읽고 있어요…');
    const images=await Promise.all(batch.map(x=>asBase64(x.blob)));
    if(isApiLocked())throw Error(lockedNotice);
    const reply=await store.scanBatch({images,provider,apiKey:state.key,model:state.model[provider]});
    if(!finish())return;
    const scans=Array.isArray(reply?.scans)?reply.scans:[],assigned=bandAssignments(scans,batch.length);
    for(let i=0;i<batch.length;i++){
     const x=batch[i],band=x.band||assigned[i];
     x.band=band;x.scan=scans.find(s=>s.index===i+1);
    }
   }
   const assigned=batch.map(x=>x.band);
   if(assigned.some(k=>!Object.hasOwn(bandLabels,k))||new Set(assigned).size!==assigned.length){
    await rememberDraftChoices(tag);
    updateBatchUI('중복되거나 확인할 수 없는 대역이 있어요. 사진은 보관 중이니, 대역을 직접 지정하고 저장해 주세요.');
    return;
   }
   if(!tag.batchReady&&assigned.some(k=>tag.row?.bands?.[k]?.path||tag.picked.has(k))&&!confirm('같은 대역의 사진을 바꿀까요? 새 기록이 저장될 때까지 기존 사진을 유지합니다.')){
    await rememberDraftChoices(tag);
    updateBatchUI('기존 기록은 그대로 두었어요. 선택한 사진도 이 브라우저에 보관 중이에요.');
    return;
   }
   await rememberDraftChoices(tag);
   if(!finish())return;
   stageBatch(tag,form);
   const fields=[...form.querySelectorAll('input:not(:disabled), select:not(:disabled), textarea:not(:disabled)')];
   try{const saving=commitRecord(form);for(const field of fields)field.disabled=true;await saving;}
   finally{for(const field of fields)field.disabled=false;}
   let cleaned=true;
   try{await clearBatch(tag);}catch{cleaned=false;}
   if(!finish())return;
   if(useAI&&cleaned&&assigned.length===bands.length){
    dialog.close();
    render();
    say('사진 3장의 배치와 저장을 마쳤어요. 다음 실을 선택해 주세요.');
    return;
   }
   render();recordForm(tag.s.id,tag.r.id);
   saveStatus(cleaned?'사진 배치와 기록 저장을 마쳤어요.':'기록은 저장됐어요. 남은 임시 사진은 보관 삭제로 지울 수 있어요.','success',true);
   say('사진 배치와 기록 저장을 마쳤어요.');
  }catch(err){
   if(finish()){
    updateBatchUI('임시 사진은 남아 있어요. 다시 시도해 주세요.');
    saveStatus(aiFailure(err),'error',true);
   }
   throw Error(aiFailure(err));
  }finally{fileInput.disabled=false;}
 });
}
function setPrimary(k,v){
 const f=body.querySelector('#record-form');if(!f||!v)return;
 f.elements['ssid'+k].value=v.ssid;
 f.elements['ch'+k].value=v.channel??'';
 f.elements['db'+k].value=v.dbm??'';
}
function updateReadingsUI(k,items){
 const c=body.querySelector('[data-representative="'+k+'"]'), form=body.querySelector('#record-form');
 if(c&&form)c.textContent=representativeText({ssid:form.elements['ssid'+k].value,channel:form.elements['ch'+k].value||null,dbm:form.elements['db'+k].value||null},!!items.length,!!expectedFor(editing.r,k).length);
 const block=body.querySelector('[data-readings="'+k+'"]');
 if(!block)return;
 block.innerHTML=readingsMarkup(items);
}
function stageBatch(tag,form){
 for(const x of tag.batch){
  const k=x.band;tag.batchFiles.set(k,{blob:x.blob,name:x.name});
  form.elements['file'+k].value='';assignPreview(k,x.blob,x.name);
  const readings=x.scan?.band===k&&x.scan?.state!=='unclear'?(x.scan?.readings??[]):[];
  tag.readings.set(k,readings);
  if(!form.elements['ssid'+k].value&&!form.elements['ch'+k].value&&!form.elements['db'+k].value)setPrimary(k,automaticReading(readings,expectedFor(tag.r,k)));
  updateReadingsUI(k,readings);
 }
 tag.batchReady=true;tag.dirty=true;
}
function aiFailure(err){
 const detail=message(err);
 if(detail.includes('요청이 많아요'))return 'examwifi 앱의 사용 한도예요 (사진 판독과 기록 분석 합산, 계정당 분당 3회·하루 50회). 분당 한도라면 1분 뒤 다시 시도해 주세요.';
 if(detail.includes('AI 서비스의 한도 또는 결제 상태'))return (state.provider==='openai'?'OpenAI':'Claude (Anthropic)')+' API가 한도 또는 결제 상태로 요청을 거절했어요. 제공사 콘솔을 확인해 주세요.';
 return detail;
}
function saveStatus(text,kind='progress',focus=false){
 const box=body.querySelector('#record-save-status');
 if(!box)return;
 box.textContent=text;box.hidden=!text;box.dataset.kind=kind;
 if(focus&&text){box.focus({preventScroll:true});box.scrollIntoView({block:'nearest'});}
}
function readableSaveError(phase,err){
 const code=String(err?.code??'').replace(/^(firestore|storage)\//,'');
 const codes={
  unauthorized:'사진 저장 권한을 확인하지 못했어요.',
  unauthenticated:'로그인이 만료됐어요.',
  'permission-denied':'서버에서 기록 저장을 거부했어요.',
  'retry-limit-exceeded':'연결 시간이 초과됐어요.',
  unavailable:'네트워크에서 서버에 연결하지 못했어요.',
  'deadline-exceeded':'서버 응답 시간이 초과됐어요.',
  'invalid-argument':'기록 형식이 맞지 않아요.',
  'revision-conflict':'다른 사람이 먼저 수정했어요. 기존 내용은 바꾸지 않았어요.',
 };
 const msg=Object.hasOwn(codes,code)?codes[code]:code?'서버 오류가 발생했어요.':message(err);
 const visibleCode=/^[a-z0-9-]{1,48}$/.test(code)?' ('+code+')':'';
 return phase+' 실패: '+msg+visibleCode;
}
function recordForm(sid,rid){
 const s=idx(state.sessions,sid),r=idx(state.rooms,rid);if(!s||s.deletedAt||!r)return;
 const {row,prev,notices}=found(s,r);const assignment=examFor(s,r);const old=prev?idx(state.sessions,prev.sessionId):null;const roomOrder=selected();const nextRoom=roomOrder.slice(roomOrder.findIndex(x=>x.id===r.id)+1).find(x=>!isNoExam(examFor(s,x)?.subject))??null;
 resetUrls();show(frame(r.name+' · '+s.title,'<p class="muted">'+e(s.date)+' '+e(s.start)+'–'+e(s.end)+(old?' · 기본 경고의 비교 기록: '+e(old.date)+' '+e(old.title):'')+'</p>'+
 '<form id="record-form" class="stack">'+examEditor(assignment)+batchPanel()+'<div class="band-jumps" aria-label="대역 바로가기">'+map(bands,([k,l])=>'<button type="button" data-action="band-jump" data-key="'+k+'">'+l+(row?.bands?.[k]?.path?' ✓':'')+'</button>')+'</div><div class="three record-bands">'+map(bands,([k,label])=>{
 const b=row?.bands?.[k]??{},ssids=r.ssidsByBand?.[k]?.length?r.ssidsByBand[k]:(r.ssids??[]);
 return '<section class="band" id="band-'+k+'"><div class="section-title"><h3>'+label+'</h3><span class="badge '+(b.path?'ok':'')+'">'+(b.path?'사진 등록됨':'사진 없음')+'</span></div><div class="shot" data-shot="'+k+'">'+(b.path?'사진 불러오는 중…':'WiFi Analyzer 화면')+'</div><p class="photo-filename" data-filename="'+k+'" hidden></p><label class="upload-control"><span>'+(b.path?'사진 바꾸기':'사진 선택')+'</span><input type="file" accept="image/png,image/jpeg,image/webp" aria-label="'+label+' 스크린샷 선택" name="file'+k+'" data-file="'+k+'"></label>'+
 (b.path?'<label class="checkbox"><input type="checkbox" name="remove'+k+'"> 기존 사진 제거</label>':'')+
 '<label>관측 상태<select name="vis'+k+'">'+option('unknown','아직 확인 안 함',b.visibility)+option('visible','관측됨',b.visibility)+option('absent','지정 SSID 미검출',b.visibility)+option('not_applicable','해당 대역 미사용',b.visibility)+'</select></label>'+
 '<p class="representative muted" data-representative="'+k+'">'+e(representativeText(b,!!b.readings?.length,!!ssids.length))+'</p><div data-readings="'+k+'">'+readingsMarkup(b.readings)+'</div><details class="measure"><summary>SSID · 채널 · 신호 수정 (선택)</summary><div class="measure-fields"><label>관측 SSID<input name="ssid'+k+'" list="ls'+k+'" maxlength="80" value="'+e(b.ssid)+'" placeholder="'+e(ssids[0]||'선택 입력')+'"><datalist id="ls'+k+'">'+map(ssids,x=>option(x,x))+'</datalist></label>'+
 '<div class="fields"><label>채널<input name="ch'+k+'" type="number" min="1" max="233" step="1" value="'+e(b.channel)+'"></label><label>신호 (dBm)<input name="db'+k+'" type="number" min="-130" max="-1" step="1" value="'+e(b.dbm)+'"></label></div><small>기준 SSID: '+e(ssids.join(', ')||'없음')+'</small><small>자동 판독이 틀렸거나 사진이 없을 때만 써도 됩니다.</small></div></details></section>';
 })+'</div><label>점검 메모<textarea name="notes" maxlength="2500" placeholder="측정 위치, 체감 문제, 조치">'+e(row?.notes)+'</textarea></label>'+
 '<div aria-live="polite">'+map(notices,m=>'<div class="notice">⚠ '+e(m)+'</div>')+'</div>'+
 analysisCard(row?.ai)+
 '<small>AI 분석은 같은 시험실의 사전점검과 오늘의 직전 교시를 따로 비교해요. 비교 기록은 SSID 판독값이 저장되어 있어야 해요.</small>'+
 (demo||!aiEnabled?'':'<small>저장된 기록 AI 분석을 누르면 사진과 측정값을 '+(state.provider==='openai'?'OpenAI':'Claude (Anthropic)')+'로 바로 보내요.</small>')+
 '<small>이미지나 입력값을 변경했다면 먼저 저장하세요. 미검출은 측정 기기와 위치에 따라 달라질 수 있어요.</small><div id="record-save-status" class="record-save-status" role="status" aria-live="polite" tabindex="-1" hidden></div><div class="dialog-actions record-actions"><button type="button" data-action="close">닫기</button><button class="primary" value="stay">기록 저장</button>'+(nextRoom?'<button value="next" title="'+e(nextRoom.name)+'">저장 후 다음 실</button>':'')+'<button type="button" data-action="analyze" '+(demo||!aiEnabled||!row?.bands||!Object.values(row.bands).some(x=>x.path)?'disabled':'')+'>저장된 기록 AI 분석</button></div></form>'));
 editing={s,r,row,prev,nextRoom,assignment,saving:false,dirty:false,picked:new Set(),batch:[],batchReady:false,batchFiles:new Map(),readings:new Map(),uploaded:new Map()};mountDraft(editing,drafts.get(cellId(s.id,r.id)));updateBatchUI();for(const [k] of bands){const path=row?.bands?.[k]?.path;if(path)photo(path,k,editing);}
}
function setPhotoZoom(full){
 viewer.classList.toggle('photo-full',full);viewerZoom.setAttribute('aria-pressed',String(full));viewerZoom.textContent=full?'화면에 맞춤':'원본 크기';
}
document.querySelector('#photo-close').addEventListener('click',()=>viewer.close());
viewerZoom.addEventListener('click',()=>setPhotoZoom(!viewer.classList.contains('photo-full')));
viewer.addEventListener('close',()=>{
 viewerImg.removeAttribute('src');viewerImg.hidden=false;viewerError.hidden=true;setPhotoZoom(false);
});
viewerImg.addEventListener('error',()=>{if(viewer.open){viewerImg.hidden=true;viewerError.hidden=false;}});
function openPhoto(k){
 const url=previewUrls.get(k);if(!url||!editing)return;
 const label=(bandLabels[k]??'')+' 스크린샷';
 viewerTitle.textContent=label;viewerImg.alt=label;viewerImg.hidden=false;viewerError.hidden=true;setPhotoZoom(false);
 viewer.showModal();viewerImg.src=url;
}
async function photo(path,k,tag){
 try{
  const blob=await photoCache.get(path,()=>store.get(path));
  if(editing!==tag||tag.picked?.has(k)||!allowed)return;
  preview(blob,k,path);
  if(!photoNames.has(path)){
   const pending=Promise.resolve().then(()=>store.getPhotoName?.(path)).then(safePhotoName);
   cachePhotoName(path,pending);
   pending.catch(()=>{if(photoNames.get(path)===pending)photoNames.delete(path);});
  }
  const photoUrl=previewUrls.get(k);
  const name=await photoNames.get(path).catch(()=>null);
  if(editing===tag&&!tag.picked.has(k)&&allowed&&previewUrls.get(k)===photoUrl)showPhotoName(k,name,null);
 }catch{
  if(editing===tag&&!tag.picked?.has(k)){
   const shot=body.querySelector('[data-shot="'+k+'"]');
   if(shot)shot.textContent='사진을 불러오지 못했어요';
  }
 }
}
const safePhotoName=name=>typeof name==='string'?name.split(/[/\\]/).at(-1).replace(/[\x00-\x1f\x7f]/g,'').trim().slice(0,200):'';
function cachePhotoName(path,promise){
 photoNames.set(path,promise);
 if(photoNames.size>180)photoNames.delete(photoNames.keys().next().value);
}
function showPhotoName(k,name,path){
 const line=body.querySelector('[data-filename="'+k+'"]');if(!line)return;
 const safe=safePhotoName(name);
 line.textContent=safe||(path?'파일명 불러오는 중…':name===null?'원본 파일명을 확인하지 못했어요.':'원본 파일명 없음');
 line.title=safe;line.hidden=false;
}
function preview(blob,k,path,name){
 const shot=body.querySelector('[data-shot="'+k+'"]');if(!shot)return;
 const old=previewUrls.get(k);if(old)URL.revokeObjectURL(old);
 const url=URL.createObjectURL(blob);previewUrls.set(k,url);
 shot.classList.add('with-photo');shot.scrollTop=0;shot.tabIndex=0;shot.setAttribute('aria-label',(bandLabels[k]??'')+' 스크린샷 미리보기 · 세로 스크롤');
 showPhotoName(k,name,path);
 const label=(bandLabels[k]??'')+' 스크린샷 크게 보기';
 shot.innerHTML='<button type="button" class="photo-open" data-action="open-photo" data-key="'+e(k)+'" aria-label="'+e(label)+'"><img alt="" src="'+e(url)+'"></button>';
 shot.querySelector('img').addEventListener('error',()=>{
  if(previewUrls.get(k)!==url)return;
  if(path)photoCache.remove(path);
  previewUrls.delete(k);URL.revokeObjectURL(url);
  shot.classList.remove('with-photo');shot.removeAttribute('tabindex');shot.textContent='사진을 표시하지 못했어요.';
 },{once:true});
}
async function processImage(file,max=4*1024*1024){if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('PNG, JPG, WebP 스크린샷을 선택해 주세요.');if(file.size>16*1024*1024)throw Error('원본은 16MB 이하로 올려 주세요.');const img=await createImageBitmap(file);try{const p=Math.min(1,1900/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.width*p));c.height=Math.max(1,Math.round(img.height*p));const ctx=c.getContext('2d',{alpha:false});ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);let out=await new Promise(res=>c.toBlob(res,'image/jpeg',.92));if(out?.size>=max)out=await new Promise(res=>c.toBlob(res,'image/jpeg',.80));if(!out||out.size>=max)throw Error('사진 최적화에 실패했어요.');return out;}finally{img.close();}}
async function commitRecord(form){
 const tag=editing;
 if(!tag)return;
 if(tag.batch.length&&!tag.batchReady)throw Error('임시 사진은 위에서 AI 판독하거나 대역을 지정한 뒤 저장해 주세요.');
 const {s,r,row}=tag, f=new FormData(form), check=cellId(s.id,r.id), now=new Date().toISOString(), uid=user?.uid||'demo',clean=[],bs={};
 const inputs=bands.map(([k,label])=>({k,label,file:tag.batchFiles.get(k)?.blob??form.elements['file'+k].files?.[0],batch:tag.batchFiles.has(k),name:tag.batchFiles.get(k)?.name??form.elements['file'+k].files?.[0]?.name,remove:f.has('remove'+k)}));
 const assignment=examValues(form,tag),changeExam=assignment&&canonical(assignment)!==canonical(tag.assignment);
 const count=inputs.filter(p=>p.file?.size&&!p.remove).length;
 let phase='저장 준비',n=0;
 try{
  for(const {k,label,file,batch,remove,name} of inputs){
   const old=row?.bands?.[k]??{};let path=old.path??'',visibility=f.get('vis'+k);
   if(file?.size&&!remove){
    phase=label+' 사진 업로드';saveStatus('사진 '+(++n)+'/'+count+' 업로드 중 · '+label);
    let saved=tag.uploaded.get(k);
    if(saved?.file!==file){
     const blob=batch&&file.type==='image/jpeg'&&!(file instanceof File)?file:await processImage(file);
     const newPath='checks/'+check+'/'+k+'/'+id()+'.jpg';
     const originalName=safePhotoName(name);
     await store.upload(newPath,blob,originalName);
     if(allowed&&editing===tag){photoCache.prime(newPath,blob);cachePhotoName(newPath,Promise.resolve(originalName));}
     tag.uploaded.set(k,{file,path:newPath});saved=tag.uploaded.get(k);
    }
    if(path&&path!==saved.path)clean.push(path);
    path=saved.path;if(visibility==='unknown'&&(!batch||tag.readings.get(k)?.length))visibility='visible';
   }else if(remove&&path){clean.push(path);path='';}
   const db=f.get('db'+k),ch=f.get('ch'+k);
   bs[k]={path,visibility,ssid:String(f.get('ssid'+k)||'').trim(),channel:ch?Number(ch):null,dbm:db?Number(db):null};
   const reads=remove?undefined:tag.readings.has(k)?tag.readings.get(k):file?.size?undefined:old.readings;
   if(reads?.length)bs[k].readings=reads;
  }
  const notes=String(f.get('notes')||'').trim();
  const data={id:check,roomId:r.id,sessionId:s.id,bands:bs,notes,ai:preserveAnalysis(row,bs),rev:(row?.rev??0)+1,updatedAt:now,updatedBy:uid};
  phase='점검 기록 저장';saveStatus(count?'사진 업로드 완료 · 점검 기록 저장 중…':'점검 기록 저장 중…');
  try {
   if(changeExam)await store.applyPlan([{collection:'checks',before:row??null,row:data},{collection:'examAssignments',before:tag.assignment,row:assignment}]);
   else await store.save('checks',data,row?.rev??0);
  }catch(err){
   // A transport error may arrive after a commit. Verify with the server before
   // treating the write as failed; never delete newly uploaded photos on doubt.
   const confirmable=['unavailable','deadline-exceeded','unknown','aborted','revision-conflict'].includes(err?.code);
   const confirmed=confirmable&&store.getCheck?await store.getCheck(check).catch(()=>null):null;
   if(canonical(confirmed)!==canonical(data))throw err;
  }
  if(changeExam)rememberExam(tag,assignment);
  state.checks=[...state.checks.filter(x=>x.id!==check),data];
  const used=new Set(Object.values(bs).map(b=>b.path));
  void Promise.allSettled([...new Set(clean)].filter(x=>!used.has(x)).map(p=>{photoCache.remove(p);photoNames.delete(p);return store.remove(p);}));
  return data;
 }catch(err){
  // Keep staged files in this dialog. A retry reuses successful uploads; the
  // previously saved photos are only removed after the record write succeeds.
  throw Error(readableSaveError(phase,err));
 }
}
async function analyze(){
 if(!editing||busy||!aiEnabled||demo)return;
 if(isApiLocked()){saveStatus(lockedNotice,'error',true);say(lockedNotice);return;}
 if(editing.dirty){say('수정한 내용을 먼저 저장해 주세요.');return;}
 if(!state.key){say('AI 설정에서 API 키를 입력해 주세요.');return;}
 const {row,s,r}=editing;if(!row)return;
 await work(async()=>{try{saveStatus('저장한 사진을 분석하고 있어요…');const answer=await store.analyze({checkId:row.id,structuredVersion:2,provider:state.provider,model:state.model[state.provider],apiKey:state.key});const {level,summary,text,readings={}}=answer;
 const comparison=comparisonReferences(state.sessions,state.checks,s,r.id);
 const report=withComparisons(text,readings,comparison);
 const bs={...row.bands};for(const [k] of bands)if(Object.hasOwn(readings,k)&&Array.isArray(readings[k]))bs[k]=addReadings(bs[k],readings[k],expectedFor(r,k));
 const data={...row,bands:bs,ai:{level,summary,text:report,at:new Date().toISOString(),provider:state.provider,model:state.model[state.provider]},rev:row.rev+1,updatedAt:new Date().toISOString(),updatedBy:user.uid};await store.save('checks',data,row.rev);state.checks=[...state.checks.filter(x=>x.id!==row.id),data];render();recordForm(s.id,r.id);say('AI 분석과 판독값을 저장했어요.');}catch(err){const info=aiFailure(err);saveStatus(info,'error',true);throw Error(info);}},'스크린샷을 분석하고 있어요…');
}
async function work(fn,label){
 if(busy)return;busy=true;const buttons=[...document.querySelectorAll('button:not(:disabled)')];for(const b of buttons)b.disabled=true;if(label)say(label);
 try{await fn();}catch(err){say(message(err));}finally{busy=false;for(const b of buttons)b.disabled=false;}
}
async function reload(){
 const owner=draftOwner();
 const [r,s,c,a,savedDrafts]=await Promise.all([...['rooms','sessions','checks','examAssignments'].map(k=>store.list(k)),loadDrafts(owner).catch(()=>[])]);
 if(owner!==draftOwner()||!allowed)return;
 drafts=new Map(savedDrafts.map(d=>[d.cell,d]));Object.assign(state,{rooms:r,sessions:s,checks:c,assignments:a??[]});render();
}
function exportCsv(){
 const rows=[['날짜','구분','교시','시작','종료','시험실','상태','대역','SSID','채널','dBm','사진','관측','메모','AI 결과','시험 과목','정감독','부감독']];
 for(const s of sessionRows())for(const r of selected()){const {row,st}=found(s,r),exam=examFor(s,r),noExam=isNoExam(exam?.subject);for(const [k,l] of bands){const b=row?.bands?.[k];rows.push([s.date,kinds[s.kind]??'고사',s.title,s.start,s.end,r.name,noExam?'시험 없음':statusLabels[st],l,b?.ssid,b?.channel,b?.dbm,b?.path?'등록':'',b?.visibility,row?.notes,row?.ai?(row.ai.stale?'[이전 분석 · 재분석 필요]\n':'')+reportView(row.ai).body:'',noExam?NO_EXAM:exam?.subject,noExam?'':exam?.chief,noExam?'':exam?.assistant]);}}
 const csv=rows.map(r=>r.map(v=>{let x=String(v??'');if(/^[\s]*[=+\-@]/.test(x)&&!/^-[0-9]+$/.test(x))x="'"+x;return '"'+x.replace(/"/g,'""')+'"';}).join(',')).join('\r\n');
 const u=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download='wifi-'+state.date+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),10000);
}
document.addEventListener('click',ev=>{const b=ev.target.closest('[data-action]');if(!b||busy)return;const k=b.dataset.key;
 switch(b.dataset.action){case'room-order':if(k!=='route'&&k!=='class')break;state.roomOrder=k;saveOrderMode();render();app.querySelector('[data-action="room-order"][data-key="'+k+'"]')?.focus({preventScroll:true});break;case'edit-route':editRoute();break;case'tab' :importPreview=null;state.tab=k;render();break;case'login':work(()=>store.login());break;case'logout':photoCache.clear();photoNames.clear();resetAI();work(()=>store.logout());break;case'room':roomForm(k);break;case'session':sessionForm(k);break;case'trash-period':movePeriod(k);break;case'restore-period':movePeriod(k,true);break;case'toggle-trash':{state.trashOpen=!state.trashOpen;b.setAttribute('aria-expanded',String(state.trashOpen));document.querySelector('#period-trash-list').hidden=!state.trashOpen;break;}case'bulk':sessionForm(null,true);break;case'plan-template':downloadTemplate(k);break;case'plan-preview':planPreview();break;case'plan-apply':applyImport();break;case'save-exam':saveExam();break;case'scan-batch':finishBatch(true);break;case'apply-batch':finishBatch(false);break;case'drop-batch':dropBatch();break;case'draft-next':if(editing?.draft&&editing.nextRoom){recordForm(editing.s.id,editing.nextRoom.id);dialog.scrollTop=0;}break;case'cell':recordForm(k,b.dataset.room);break;case'open-photo':openPhoto(k);break;case'close':dialog.close();break;case'reload':work(reload);break;case'today':case'date-prev':case'date-next':navigateDate(b.dataset.action);break;case'band-jump':body.querySelector('#band-'+k)?.scrollIntoView({block:'start',behavior:'smooth'});break;case'export':exportCsv();break;case'analyze':analyze();break;case'list-models':loadModels(b);break;case'clear-key':forgetAI();break;}
});
document.addEventListener('change',ev=>{const x=ev.target;if(x.id==='api-lock-toggle'){setApiLock(x.checked);return;}if(x.id==='plan-file')planFile(x);if(['day','savedDay','scheduleDay','scheduleSavedDay'].includes(x.id)){if(x.value){state.date=x.value;render();}}if(x.id==='only'){state.only=x.checked;render();}if(x.id==='provider'){if(state.provider!==x.value)selectAIProvider(x.value);render();}if(x.name==='modelList'&&x.value){x.form.elements.model.value=x.value;}if(x.dataset.clockPart){const c=x.closest('[data-time]'), h=c.querySelector('[data-clock-part=hour]').value, m=c.querySelector('[data-clock-part=minute]').value;if(h&&m){x.form.elements[c.dataset.time].value=h+':'+m;updateTime(x.form,c.dataset.time,h+':'+m);}}if(x.closest('#session-form')&&['start','end'].includes(x.name)){const t=normalizeTime(x.value);if(t){x.value=t;updateTime(x.form,x.name,t);}}if(x.closest('#record-form')&&editing){if(x.name?.startsWith('exam-')){if(x.name==='exam-no-exam'||x.name==='exam-subject')syncExamEditor(x.form,x.name==='exam-subject');return;}if(x.name==='batch'){pickBatch(x);return;}if(x.dataset.batchSlot!==undefined){const tag=editing,item=tag.batch[Number(x.dataset.batchSlot)];if(item){if(tag.batchReady){say('저장 재시도 중에는 대역을 바꿀 수 없어요. 다른 대역에 넣으려면 다시 열어 주세요.');updateBatchUI();return;}item.band=x.value;}return;}editing.dirty=true;if(x.dataset.file&&x.files?.[0]){const k=x.dataset.file;editing.batchFiles.delete(k);editing.readings.set(k,[]);updateReadingsUI(k,[]);assignPreview(k,x.files[0]);}}});
document.addEventListener('input',ev=>{const x=ev.target;if(x.id==='plan-input'){importPreview=null;document.querySelector('#plan-result').textContent='';}if(x.closest('#record-form')&&editing&&x.name!=='batch'&&x.dataset.batchSlot===undefined&&!x.name?.startsWith('exam-')){editing.dirty=true;const m=/^(?:ssid|ch|db)(24|5|6)$/.exec(x.name??'');if(m){const k=m[1];updateReadingsUI(k,editing.readings.get(k)??editing.row?.bands?.[k]?.readings??[]);}}if(x.closest('#session-form')&&['start','end'].includes(x.name)){const t=normalizeTime(x.value);if(t)updateTime(x.form,x.name,t);}});
document.addEventListener('invalid',ev=>{
 const field=ev.target;if(!field.closest('#record-form'))return;
 const label=field.closest('label')?.textContent?.trim()??'입력값';
 saveStatus(label+'을 확인해 주세요. '+field.validationMessage,'error',false);
},true);
document.addEventListener('submit',ev=>{const f=ev.target;if(!f.id.endsWith('-form')&&f.id!=='ai-settings')return;ev.preventDefault();const a=new FormData(f), k=f.dataset.key, goNext=ev.submitter?.value==='next';
 work(async()=>{
 if(f.id==='route-form'){
  const route=parseRoute(a.get('route')),text=route.join('\n'),epoch=routeEpoch;
  if(!demo){
   try{await store.saveRoute(text,f.routeBase);}
   catch(err){
    const feedback=f.querySelector('[role="alert"]')??f.appendChild(document.createElement('p'));
    feedback.setAttribute('role','alert');
    feedback.textContent=err.code==='route-conflict'?message(err):'공유 순회 순서를 저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.';
    throw Error(feedback.textContent);
   }
  }
  if(epoch!==routeEpoch)return;
  if(demo||remoteRoute===f.routeBase||remoteRoute===text){remoteRoute=text;state.route=route;}
  state.roomOrder=state.route.length?'route':'class';saveOrderMode();
  dialog.close();render();say(route.length?'순회 순서를 저장했어요.':'순회 순서를 비웠어요.');
 }
 if(f.id==='room-form'){const name=String(a.get('name')).trim();if(!name)throw Error('시험실 이름을 입력하세요.');const r={id:k||id(),name,ssids:split(a.get('ssids')),ssidsByBand:Object.fromEntries(bands.map(([b])=>[b,split(a.get('ssid'+b))])),archived:a.has('archived')};await store.save('rooms',r);dialog.close();await reload();say('시험실을 저장했어요.');}
 if(f.id==='session-form'||f.id==='bulk-form'){const date=a.get('date'),kind=a.get('kind'),list=f.id==='bulk-form'?periods(a.get('periods')):[{title:String(a.get('title')).trim(),start:normalizeTime(a.get('start')),end:normalizeTime(a.get('end'))}];for(const s of list){const p=sessionProblem(date,s.start,s.end);if(!s.title||p)throw Error(p||'교시 이름을 입력하세요.');}if(new Set(list.map(s=>s.title+'|'+s.start)).size!==list.length)throw Error('같은 교시가 두 번 입력됐어요.');for(const s of list){if(state.sessions.some(x=>x.id!==k&&!x.archived&&!x.deletedAt&&x.date===date&&x.title===s.title&&x.start===s.start))throw Error('이미 같은 이름과 시작 시간의 교시가 있어요.');}const before=k?idx(state.sessions,k):null; if(k&&(!before||before.deletedAt))throw Error('휴지통의 교시는 먼저 복원해 주세요.'); const ops=list.map(s=>({collection:'sessions',before,row:{...before,...s,id:k||id(),date,kind,archived:a.has('archived')}}));await store.applyPlan(ops);state.date=date;dialog.close();await reload();say('교시를 저장했어요.');}
 if(f.id==='record-form'){
  const tag=editing,{s,r,nextRoom}=tag;
  const fields=[...f.querySelectorAll('input:not(:disabled), select:not(:disabled), textarea:not(:disabled)')];
  try{const saving=commitRecord(f);for(const field of fields)field.disabled=true;await saving;}
  catch(err){saveStatus(message(err),'error',true);throw err;}
  finally{for(const field of fields)field.disabled=false;}
  if(tag.batchReady)await clearBatch(tag).catch(()=>{});
  render();recordForm(s.id,goNext&&nextRoom?nextRoom.id:r.id);dialog.scrollTop=0;saveStatus('점검 기록을 저장했어요.','success');say('점검 기록을 저장했어요.');
 }
 if(f.id==='ai-settings'){
  if(demo)throw Error('데모에서는 API 키를 보관하지 않아요.');
  const provider=String(a.get('provider')),model=String(a.get('model')).trim(),key=String(a.get('key')).trim()||state.key;
  if(!/^[a-zA-Z0-9._:-]{2,60}$/.test(model))throw Error('유효한 모델 ID를 입력하세요.');
  const result=await applyAI({provider,key,model,remember:a.has('remember')});
  if(result){render();say(result);}
 }
 });
});
async function start(){
 if(demo){store=demoStore();user=store.user;allowed=true;startRouteSync('demo');try{if(!(await store.list('rooms')).length&&!(await store.list('sessions')).length){const r={id:id(),name:'예시 1고사실',ssids:['SCHOOL-EXAM'],ssidsByBand:{},archived:false};const s={id:id(),date:state.date,title:'1교시',start:'09:00',end:'09:50',kind:'test',archived:false};await store.save('rooms',r);await store.save('sessions',s);}await reload();}catch(e){error=message(e);render();}return;}
 if(!firebaseConfig){render();return;}
 try{store=await cloudStore(firebaseConfig,functionsRegion);store.onUser(async(u,ok,err)=>{user=u;allowed=ok;error=err?'권한을 확인하지 못했어요: '+message(err):'';if(ok){try{if(activeUid!==u.uid){photoCache.clear();photoNames.clear();if(dialog.open)dialog.close();await restoreAI(u.uid);}if(user?.uid===u.uid&&allowed){if(routeOwner!==u.uid)startRouteSync(u.uid);await reload();}}catch(e){error=message(e);render();}}else{stopRouteSync();photoCache.clear();photoNames.clear();resetAI();drafts.clear();state.rooms=[];state.sessions=[];state.checks=[];state.assignments=[];importPreview=null;if(dialog.open)dialog.close();render();}});}catch(e){error='Firebase 연결 실패: '+message(e);render();}
}
start();
