import {firebaseConfig,functionsRegion,aiEnabled,defaultModels} from './config.mjs';
import {bands,id,esc as e,dateKST,cellId,statusLabels,compareKey,previous,signals,status,sessionProblem,periods} from './core.mjs';
import {cloudStore,demoStore} from './store.mjs';
const app=document.querySelector('#app'), account=document.querySelector('#account'), dialog=document.querySelector('#dialog'), body=document.querySelector('#dialog-body'), toast=document.querySelector('#toast');
const state={tab:'overview',date:dateKST(),provider:'openai',model:{...defaultModels},key:'',rooms:[],sessions:[],checks:[],only:false};
let store,user,allowed=false,busy=false,error='',toastTimer,editing,urls=[];
const demo=new URLSearchParams(location.search).get('demo')==='1';
const say=(msg)=>{toast.textContent=msg;clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.textContent='',3600);};
const message=(err)=>err?.message||String(err);
const idx=(rows,k)=>rows.find(x=>x.id===k);
const map=(arr,fn)=>arr.map(fn).join('');
const option=(x,l,s)=>'<option value="'+e(x)+'"'+(x===s?' selected':'')+'>'+e(l)+'</option>';
const kinds={exam:'고사',test:'테스트'};
const controls=(...args)=>args.join('');
function selected(){return state.rooms.filter(x=>!x.archived).sort((a,b)=>a.name.localeCompare(b.name,'ko',{numeric:true}));}
function dates(){return [...new Set(state.sessions.map(s=>s.date))].sort();}
function sessionRows(){return state.sessions.filter(x=>x.date===state.date&&!x.archived).sort((a,b)=>compareKey(a).localeCompare(compareKey(b),'ko',{numeric:true}));}
function roomCheck(s,r){return idx(state.checks,cellId(s.id,r.id));}
function found(s,r){const row=roomCheck(s,r),prev=previous(state.checks,state.sessions,s,r.id);const notices=signals(row,prev,r);return {row,prev,notices,st:status(row,notices)};}
function resetUrls(){for(const u of urls)URL.revokeObjectURL(u);urls=[];}
dialog.addEventListener('close',()=>{resetUrls();editing=null;});
dialog.addEventListener('cancel',ev=>{if(busy)ev.preventDefault();});
function show(html){resetUrls();body.innerHTML=html;if(!dialog.open)dialog.showModal();body.querySelector('.close')?.focus();}
function frame(title,inner){return '<div class="section-title"><h2>'+e(title)+'</h2><button type="button" class="close" data-action="close" aria-label="닫기">✕</button></div>'+inner;}
function mainError(txt){return txt?'<p class="err" role="alert">'+e(txt)+'</p>':'';}
function render(){
 account.innerHTML=user?'<span>'+e(user.email)+'</span>'+(demo?'':'<button data-action="logout">로그아웃</button>'):'';
 if(!allowed){app.innerHTML='<div class="hero"><div><div class="overline">WI-FI CHECK DESK</div><h1>고사실 Wi-Fi 점검</h1><p>시험실별 와이파이 기록을 한곳에서 확인하세요.</p></div></div><section class="card stack">'+
 (user?'<h2>담당자 권한이 필요해요</h2><p>관리자에게 이 Google 계정을 허용 목록에 추가해 달라고 요청하세요.</p><div><button data-action="logout">다른 계정으로 로그인</button></div>':store?'<h2>Google 계정으로 시작</h2><p>학교에서 승인한 Google 계정만 기록을 볼 수 있습니다.</p><div><button class="primary" data-action="login">Google 로그인</button></div>':'<h2>Firebase 연결 전</h2><p>운영 데이터베이스가 아직 연결되지 않았어요. 설치 안내를 참고해 Firebase 설정을 입력하세요.</p><div><a class="button" href="?demo=1">샘플 화면 열기</a></div>')+mainError(error)+'</section>';return;}
 const slots=sessionRows(),rooms=selected(),cells=slots.flatMap(s=>rooms.map(r=>found(s,r)));
 const nav=[['overview','점검표','▦'],['rooms','시험실·SSID','⌂'],['schedule','날짜·교시','▤'],['settings','AI 설정','✦']];
 app.innerHTML=(demo?'<div class="banner">데모 · 이 브라우저에만 저장됩니다. 실제 학교 데이터나 API 키를 넣지 마세요.</div>':'')+
 '<div class="hero"><div><div class="overline">WI-FI CHECK DESK</div><h1>시험실 무선 환경 점검</h1><p>2.4 / 5 / 6 GHz · 교시별 스크린샷과 이상 징후 기록</p></div><div class="stats"><div class="stat"><b>'+cells.length+'</b>선택일 점검 칸</div><div class="stat"><b>'+cells.filter(x=>x.st==='ok').length+'</b>기록 완료</div><div class="stat"><b>'+cells.filter(x=>x.st==='attention').length+'</b>확인 필요</div></div></div>'+
 '<nav class="nav" aria-label="메뉴">'+map(nav,([k,l,i])=>'<button data-action="tab" data-key="'+k+'" '+(state.tab===k?'aria-current="page" class="active"':'')+'><span class="nav-icon" aria-hidden="true">'+i+'</span><span>'+l+'</span></button>')+'</nav>'+mainError(error)+
 (state.tab==='overview'?overview(slots,rooms):state.tab==='rooms'?roomList():state.tab==='schedule'?scheduleList():settings());
}
function overview(slots,rooms){
 return '<div class="toolbar"><div class="row date-row"><label>점검 날짜<input id="day" type="date" value="'+e(state.date)+'"></label>'+
 (dates().length?'<label>등록된 날짜<select id="savedDay">'+option('','날짜 선택','')+map(dates(),d=>option(d,d,state.date))+'</select></label>':'')+
 '<label class="checkbox"><input id="only" type="checkbox" '+(state.only?'checked':'')+'> 확인 필요만</label></div><div class="row compact-actions"><button data-action="today">오늘</button><button data-action="tomorrow">내일</button><span class="grow"></span><button data-action="reload">새로고침</button><button data-action="export">선택일 CSV</button></div></div>'+
 (!rooms.length||!slots.length?'<div class="empty">'+(!rooms.length?'시험실과 기준 SSID를 먼저 등록하세요. ':'')+(!slots.length?'이 날짜에 등록된 교시가 없어요.':'')+'<p>'+(!rooms.length?'<button class="primary" data-action="room">시험실 추가</button> ':'')+(!slots.length?'<button data-action="session">교시 추가</button>':'')+'</p></div>':'')+
 map(slots,s=>'<section class="group"><div class="section-title"><div><h2>'+e(s.title)+'</h2><small>'+e(s.start)+'–'+e(s.end)+' · '+(kinds[s.kind]??'고사')+'</small></div><span class="badge">'+rooms.length+'개 실</span></div><div class="grid">'+map(rooms,r=>{
 const {row,notices,st}=found(s,r); if(state.only&&st!=='attention')return '';
 return '<button class="tile" data-action="cell" data-key="'+e(s.id)+'" data-room="'+e(r.id)+'"><span class="cell-head"><strong>'+e(r.name)+'</strong><span class="badge '+st+'">'+statusLabels[st]+'</span></span><span class="bandlist">'+map(bands,([k,l])=>'<span class="pill '+(row?.bands?.[k]?.path?'have':'')+'">'+l+(row?.bands?.[k]?.path?' ✓':row?.bands?.[k]?.visibility==='absent'?' !':row?.bands?.[k]?.visibility==='not_applicable'?' —':'')+'</span>')+'</span><small>'+e(notices[0]||row?.ai?.summary||r.ssids?.join(', ')||'')+'</small></button>';
 })+(!rooms.some(r=>!state.only||found(s,r).st==='attention')?'<p class="muted">표시할 기록이 없어요.</p>':'')+'</div></section>');
}
function roomList(){return '<section class="card"><div class="section-title"><h2>시험실과 기준 SSID</h2><button class="primary" data-action="room">시험실 추가</button></div><p class="muted">공통 SSID와 대역별 SSID를 설정할 수 있어요. 아카이브해도 기존 기록은 남습니다.</p><div class="items">'+map(state.rooms.sort((a,b)=>a.name.localeCompare(b.name,'ko',{numeric:true})),r=>'<div class="item"><div><strong>'+e(r.name)+'</strong> '+(r.archived?'<span class="badge">아카이브</span>':'')+'<br><small>'+e(r.ssids?.join(', ')||'공통 SSID 없음')+' '+map(bands,([k,l])=>r.ssidsByBand?.[k]?.length?' · '+l+': '+e(r.ssidsByBand[k].join(', ')):'')+'</small></div><button data-action="room" data-key="'+e(r.id)+'">수정</button></div>')+(!state.rooms.length?'<div class="empty">등록된 시험실이 없어요.</div>':'')+'</div></section>';}
function scheduleList(){return '<section class="card"><div class="section-title"><h2>날짜와 교시</h2><div class="row"><button data-action="bulk">여러 교시</button><button class="primary" data-action="session">교시 추가</button></div></div><p class="muted">고사와 테스트 일정을 구분합니다. 시간은 한국시간입니다.</p><div class="items">'+map([...state.sessions].sort((a,b)=>compareKey(a).localeCompare(compareKey(b))),s=>'<div class="item"><div><strong>'+e(s.date)+' · '+e(s.title)+'</strong> '+(s.archived?'<span class="badge">아카이브</span>':'')+'<br><small>'+e(s.start)+'–'+e(s.end)+' · '+(kinds[s.kind]??'고사')+'</small></div><button data-action="session" data-key="'+e(s.id)+'">수정</button></div>')+(!state.sessions.length?'<div class="empty">등록된 교시가 없어요.</div>':'')+'</div></section>';}
function settings(){return '<section class="card settings stack"><h2>AI 분석 설정</h2><div class="banner">'+(demo?'데모는 외부 AI를 호출하지 않아요.':aiEnabled?'키는 이 탭의 메모리에만 유지됩니다. 분석 버튼을 누르면 Firebase 함수를 거쳐 선택한 회사에 스크린샷을 전송합니다.':'배포 설정에서 AI 연동이 꺼져 있어요. Firebase 함수를 배포한 뒤 활성화하세요.')+'</div><form class="stack" id="ai-settings"><label>제공사<select name="provider" id="provider">'+option('openai','OpenAI',state.provider)+option('anthropic','Claude (Anthropic)',state.provider)+'</select></label><label>비전 모델 ID<input name="model" required maxlength="60" value="'+e(state.model[state.provider])+'"></label><label>API 키<input name="key" type="password" autocomplete="off" placeholder="'+(state.key?'현재 탭에 키 있음 · 바꿀 때만 입력':'API 키 입력')+'" maxlength="300"></label><div class="row"><button class="primary">현재 탭에 적용</button><button type="button" data-action="clear-key">키 지우기</button></div></form><p class="muted">ChatGPT Plus 구독과 API 과금은 별개예요. 업체 전송이 허용된 자료만 사용하고, 학생 정보나 외부 SSID가 찍혔다면 먼저 가려 주세요.</p></section>';}
const split=x=>[...new Set(String(x||'').split(/[\n,]/).map(v=>v.trim()).filter(Boolean))].slice(0,25);
function roomForm(key){const r=idx(state.rooms,key)??{};show(frame(r.id?'시험실 수정':'시험실 추가','<form id="room-form" class="stack" data-key="'+e(r.id??'')+'"><label>시험실 이름<input name="name" required maxlength="80" placeholder="예: 3학년 1반" value="'+e(r.name)+'"></label><label>공통 기준 SSID (쉼표 또는 줄바꿈)<textarea name="ssids" maxlength="600" placeholder="예: SCHOOL-EXAM">'+e(r.ssids?.join(', '))+'</textarea></label><div class="three">'+map(bands,([k,l])=>'<label>'+l+' 전용 SSID<input name="ssid'+k+'" maxlength="250" value="'+e(r.ssidsByBand?.[k]?.join(', '))+'"></label>')+'</div><label class="checkbox"><input name="archived" type="checkbox" '+(r.archived?'checked':'')+'> 현재 점검표에서 숨기기</label><div class="dialog-actions"><button class="primary">저장</button></div></form>'));}
function sessionForm(key,bulk=false){const s=idx(state.sessions,key)??{};show(frame(bulk?'여러 교시 한 번에 등록':s.id?'교시 수정':'교시 추가','<form id="'+(bulk?'bulk-form':'session-form')+'" class="stack" data-key="'+e(s.id??'')+'"><div class="fields"><label>날짜<input type="date" name="date" required value="'+e(s.date||state.date)+'"></label><label>구분<select name="kind">'+option('exam','고사',s.kind)+option('test','테스트',s.kind)+'</select></label></div>'+
 (bulk?'<label>교시,시작,종료 · 한 줄에 하나<textarea name="periods" rows="5" required placeholder="1교시,09:00,09:50&#10;2교시,10:05,10:55"></textarea></label>':'<label>교시 / 점검 이름<input name="title" required maxlength="70" placeholder="예: 1교시" value="'+e(s.title)+'"></label><div class="fields"><label>시작<input type="time" name="start" required value="'+e(s.start||'09:00')+'"></label><label>종료<input type="time" name="end" required value="'+e(s.end||'09:50')+'"></label></div><label class="checkbox"><input type="checkbox" name="archived" '+(s.archived?'checked':'')+'> 현재 점검표에서 숨기기</label>')+
 '<div class="dialog-actions"><button class="primary">저장</button></div></form>'));}
function recordForm(sid,rid){
 const s=idx(state.sessions,sid),r=idx(state.rooms,rid);if(!s||!r)return;
 const {row,prev,notices}=found(s,r);const old=prev?idx(state.sessions,prev.sessionId):null;const roomOrder=selected();const nextRoom=roomOrder[roomOrder.findIndex(x=>x.id===r.id)+1]??null;
 resetUrls();show(frame(r.name+' · '+s.title,'<p class="muted">'+e(s.date)+' '+e(s.start)+'–'+e(s.end)+(old?' · 직전 기록: '+e(old.date)+' '+e(old.title):' · 비교할 직전 기록 없음')+'</p>'+
 '<form id="record-form" class="stack"><div class="band-jumps" aria-label="대역 바로가기">'+map(bands,([k,l])=>'<button type="button" data-action="band-jump" data-key="'+k+'">'+l+(row?.bands?.[k]?.path?' ✓':'')+'</button>')+'</div><div class="three record-bands">'+map(bands,([k,label])=>{
 const b=row?.bands?.[k]??{},ssids=r.ssidsByBand?.[k]?.length?r.ssidsByBand[k]:(r.ssids??[]);
 return '<section class="band" id="band-'+k+'"><div class="section-title"><h3>'+label+'</h3><span class="badge '+(b.path?'ok':'')+'">'+(b.path?'사진 등록됨':'사진 없음')+'</span></div><div class="shot" data-shot="'+k+'">'+(b.path?'사진 불러오는 중…':'WiFi Analyzer 화면')+'</div><label class="upload-control"><span>'+(b.path?'사진 바꾸기':'사진 선택')+'</span><input type="file" accept="image/png,image/jpeg,image/webp" aria-label="'+label+' 스크린샷 선택" name="file'+k+'" data-file="'+k+'"></label>'+
 (b.path?'<label class="checkbox"><input type="checkbox" name="remove'+k+'"> 기존 사진 제거</label>':'')+
 '<label>관측 상태<select name="vis'+k+'">'+option('unknown','아직 확인 안 함',b.visibility)+option('visible','관측됨',b.visibility)+option('absent','지정 SSID 미검출',b.visibility)+option('not_applicable','해당 대역 미사용',b.visibility)+'</select></label>'+
 '<details class="measure" '+(b.ssid||b.dbm!=null||b.channel!=null?'open':'')+'><summary>SSID · 채널 · 신호 입력</summary><div class="measure-fields"><label>관측 SSID<input name="ssid'+k+'" list="ls'+k+'" maxlength="80" value="'+e(b.ssid)+'" placeholder="'+e(ssids[0]||'선택 입력')+'"><datalist id="ls'+k+'">'+map(ssids,x=>option(x,x))+'</datalist></label>'+
 '<div class="fields"><label>채널<input name="ch'+k+'" type="number" min="1" max="233" step="1" value="'+e(b.channel)+'"></label><label>신호 (dBm)<input name="db'+k+'" type="number" min="-130" max="-1" step="1" value="'+e(b.dbm)+'"></label></div><small>기준 SSID: '+e(ssids.join(', ')||'없음')+'</small></div></details></section>';
 })+'</div><label>점검 메모<textarea name="notes" maxlength="2500" placeholder="측정 위치, 체감 문제, 조치">'+e(row?.notes)+'</textarea></label>'+
 '<div aria-live="polite">'+map(notices,m=>'<div class="notice">⚠ '+e(m)+'</div>')+'</div>'+
 (row?.ai?'<section class="card"><strong>최근 AI 분석 · '+e(row.ai.provider)+' / '+e(row.ai.model)+'</strong><small> '+e(row.ai.at?.slice(0,10))+'</small><pre>'+e(row.ai.text)+'</pre></section>':'')+
 '<small>이미지나 입력값을 변경했다면 먼저 저장하세요. 미검출은 측정 기기와 위치에 따라 달라질 수 있어요.</small><div class="dialog-actions record-actions"><button type="button" data-action="close">닫기</button><button class="primary" value="stay">기록 저장</button>'+(nextRoom?'<button value="next" title="'+e(nextRoom.name)+'">저장 후 다음 실</button>':'')+'<button type="button" data-action="analyze" '+(demo||!aiEnabled||!row?.bands||!Object.values(row.bands).some(x=>x.path)?'disabled':'')+'>저장된 기록 AI 분석</button></div></form>'));
 editing={s,r,row,prev,nextRoom,saving:false,dirty:false};for(const [k] of bands){const path=row?.bands?.[k]?.path;if(path)photo(path,k,editing);}
}
async function photo(path,k,tag){try{const blob=await store.get(path);if(!blob)throw Error('사진 없음');if(editing!==tag||tag.picked?.has(k))return;preview(blob,k);}catch{if(editing===tag)body.querySelector('[data-shot="'+k+'"]').textContent='사진을 불러오지 못했어요';}}
function preview(blob,k){const url=URL.createObjectURL(blob);urls.push(url);const shot=body.querySelector('[data-shot="'+k+'"]');if(shot)shot.innerHTML='<a target="_blank" rel="noopener" href="'+url+'"><img alt="'+e(k)+'GHz 스크린샷 열기" src="'+url+'"></a>';}
async function processImage(file){if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('PNG, JPG, WebP 스크린샷을 선택해 주세요.');if(file.size>16*1024*1024)throw Error('원본은 16MB 이하로 올려 주세요.');const img=await createImageBitmap(file);try{const p=Math.min(1,1900/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.width*p));c.height=Math.max(1,Math.round(img.height*p));const ctx=c.getContext('2d',{alpha:false});ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);const out=await new Promise(res=>c.toBlob(res,'image/jpeg',.89));if(!out||out.size>=4*1024*1024)throw Error('사진 최적화에 실패했어요.');return out;}finally{img.close();}}
async function commitRecord(form){
 const {s,r,row}=editing, f=new FormData(form), check=cellId(s.id,r.id), now=new Date().toISOString(), uid=user?.uid||'demo',put=[],clean=[],bs={};
 try{for(const [k] of bands){const old=row?.bands?.[k]??{},file=f.get('file'+k);let path=old.path??'',visibility=f.get('vis'+k);
 if(file?.size){const blob=await processImage(file),newPath='checks/'+check+'/'+k+'/'+id()+'.jpg';await store.upload(newPath,blob);put.push(newPath);if(path)clean.push(path);path=newPath;if(visibility==='unknown')visibility='visible';}
 else if(f.has('remove'+k)&&path){clean.push(path);path='';}
 const db=f.get('db'+k), ch=f.get('ch'+k);bs[k]={path,visibility,ssid:String(f.get('ssid'+k)||'').trim(),channel:ch?Number(ch):null,dbm:db?Number(db):null};
 }
 const notes=String(f.get('notes')||'').trim();
 const keepAi=JSON.stringify(bs)===JSON.stringify(row?.bands)&&notes===(row?.notes??'');
 const data={id:check,roomId:r.id,sessionId:s.id,bands:bs,notes,ai:keepAi?(row?.ai??null):null,rev:(row?.rev??0)+1,updatedAt:now,updatedBy:uid};
 await store.save('checks',data,row?.rev??0);state.checks=[...state.checks.filter(x=>x.id!==check),data];for(const p of clean)await store.remove(p).catch(()=>{});return data;
 }catch(err){for(const p of put)await store.remove(p).catch(()=>{});throw err;}
}
async function analyze(){
 if(!editing||busy||!aiEnabled||demo)return;
 if(editing.dirty){say('수정한 내용을 먼저 저장해 주세요.');return;}
 if(!state.key){say('AI 설정에서 API 키를 입력해 주세요.');return;}
 const {row,s,r}=editing;if(!row)return;
 if(!confirm('이 시험실의 스크린샷(최대 3장), 기준 SSID, 측정값을 '+(state.provider==='openai'?'OpenAI':'Anthropic')+'에 전송할까요? AI 결과는 참고용입니다.'))return;
 await work(async()=>{const answer=await store.analyze({checkId:row.id,provider:state.provider,model:state.model[state.provider],apiKey:state.key});const data={...row,ai:{...answer,at:new Date().toISOString(),provider:state.provider,model:state.model[state.provider]},rev:row.rev+1,updatedAt:new Date().toISOString(),updatedBy:user.uid};await store.save('checks',data,row.rev);state.checks=[...state.checks.filter(x=>x.id!==row.id),data];render();recordForm(s.id,r.id);say('AI 분석을 저장했어요.');},'스크린샷을 분석하고 있어요…');
}
async function work(fn,label){
 if(busy)return;busy=true;const buttons=[...document.querySelectorAll('button:not(:disabled)')];for(const b of buttons)b.disabled=true;if(label)say(label);
 try{await fn();}catch(err){say(message(err));}finally{busy=false;for(const b of buttons)b.disabled=false;}
}
async function reload(){
 const [r,s,c]=await Promise.all(['rooms','sessions','checks'].map(k=>store.list(k)));Object.assign(state,{rooms:r,sessions:s,checks:c});render();
}
function exportCsv(){
 const rows=[['날짜','구분','교시','시작','종료','시험실','상태','대역','SSID','채널','dBm','사진','관측','메모','AI 결과']];
 for(const s of sessionRows())for(const r of selected()){const {row,st}=found(s,r);for(const [k,l] of bands){const b=row?.bands?.[k];rows.push([s.date,kinds[s.kind]??'고사',s.title,s.start,s.end,r.name,statusLabels[st],l,b?.ssid,b?.channel,b?.dbm,b?.path?'등록':'',b?.visibility,row?.notes,row?.ai?.text]);}}
 const csv=rows.map(r=>r.map(v=>{let x=String(v??'');if(/^[\s]*[=+\-@]/.test(x)&&!/^-[0-9]+$/.test(x))x="'"+x;return '"'+x.replace(/"/g,'""')+'"';}).join(',')).join('\r\n');
 const u=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download='wifi-'+state.date+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),10000);
}
document.addEventListener('click',ev=>{const b=ev.target.closest('[data-action]');if(!b||busy)return;const k=b.dataset.key;
 switch(b.dataset.action){case'tab':state.tab=k;render();break;case'login':work(()=>store.login());break;case'logout':state.key='';work(()=>store.logout());break;case'room':roomForm(k);break;case'session':sessionForm(k);break;case'bulk':sessionForm(null,true);break;case'cell':recordForm(k,b.dataset.room);break;case'close':dialog.close();break;case'reload':work(reload);break;case'today':state.date=dateKST();render();break;case'tomorrow':state.date=dateKST(new Date(Date.now()+86400000));render();break;case'band-jump':body.querySelector('#band-'+k)?.scrollIntoView({block:'start',behavior:'smooth'});break;case'export':exportCsv();break;case'analyze':analyze();break;case'clear-key':state.key='';render();say('이 탭의 API 키를 지웠어요.');break;}
});
document.addEventListener('change',ev=>{const x=ev.target;if(x.id==='day'||x.id==='savedDay'){if(x.value){state.date=x.value;render();}}if(x.id==='only'){state.only=x.checked;render();}if(x.id==='provider'){if(state.provider!==x.value)state.key='';state.provider=x.value;render();}if(x.closest('#record-form')&&editing){editing.dirty=true;if(x.dataset.file&&x.files?.[0]){(editing.picked??=new Set()).add(x.dataset.file);preview(x.files[0],x.dataset.file);}}});
document.addEventListener('input',ev=>{if(ev.target.closest('#record-form')&&editing)editing.dirty=true;});
document.addEventListener('submit',ev=>{const f=ev.target;if(!f.id.endsWith('-form')&&f.id!=='ai-settings')return;ev.preventDefault();const a=new FormData(f), k=f.dataset.key, goNext=ev.submitter?.value==='next';
 work(async()=>{
 if(f.id==='room-form'){const name=String(a.get('name')).trim();if(!name)throw Error('시험실 이름을 입력하세요.');const r={id:k||id(),name,ssids:split(a.get('ssids')),ssidsByBand:Object.fromEntries(bands.map(([b])=>[b,split(a.get('ssid'+b))])),archived:a.has('archived')};await store.save('rooms',r);dialog.close();await reload();say('시험실을 저장했어요.');}
 if(f.id==='session-form'||f.id==='bulk-form'){const date=a.get('date'),kind=a.get('kind'),list=f.id==='bulk-form'?periods(a.get('periods')):[{title:String(a.get('title')).trim(),start:a.get('start'),end:a.get('end')}];for(const s of list){const p=sessionProblem(date,s.start,s.end);if(!s.title||p)throw Error(p||'교시 이름을 입력하세요.');}if(new Set(list.map(s=>s.title+'|'+s.start)).size!==list.length)throw Error('같은 교시가 두 번 입력됐어요.');for(const s of list){if(state.sessions.some(x=>x.id!==k&&!x.archived&&x.date===date&&x.title===s.title&&x.start===s.start))throw Error('이미 같은 이름과 시작 시간의 교시가 있어요.');}for(const s of list)await store.save('sessions',{...s,id:k||id(),date,kind,archived:a.has('archived')});state.date=date;dialog.close();await reload();say('교시를 저장했어요.');}
 if(f.id==='record-form'){const {s,r,nextRoom}=editing;await commitRecord(f);render();recordForm(s.id,goNext&&nextRoom?nextRoom.id:r.id);dialog.scrollTop=0;say('점검 기록을 저장했어요.');}
 if(f.id==='ai-settings'){if(demo)throw Error('데모에서는 API 키를 보관하지 않아요.');const p=a.get('provider'),m=String(a.get('model')).trim(),key=String(a.get('key')).trim();if(!/^[a-zA-Z0-9._:-]{2,60}$/.test(m))throw Error('유효한 모델 ID를 입력하세요.');state.provider=p;state.model[p]=m;if(key)state.key=key;render();say('이 탭에만 적용했어요.');}
 });
});
async function start(){
 if(demo){store=demoStore();user=store.user;allowed=true;try{if(!(await store.list('rooms')).length&&!(await store.list('sessions')).length){const r={id:id(),name:'예시 1고사실',ssids:['SCHOOL-EXAM'],ssidsByBand:{},archived:false};const s={id:id(),date:state.date,title:'1교시',start:'09:00',end:'09:50',kind:'test',archived:false};await store.save('rooms',r);await store.save('sessions',s);}await reload();}catch(e){error=message(e);render();}return;}
 if(!firebaseConfig){render();return;}
 try{store=await cloudStore(firebaseConfig,functionsRegion);store.onUser(async(u,ok,err)=>{user=u;allowed=ok;error=err?'권한을 확인하지 못했어요: '+message(err):'';if(ok){try{await reload();}catch(e){error=message(e);render();}}else{state.key='';state.rooms=[];state.sessions=[];state.checks=[];if(dialog.open)dialog.close();render();}});}catch(e){error='Firebase 연결 실패: '+message(e);render();}
}
start();
