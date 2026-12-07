"""Exercise synthetic screenshots and a mocked Firebase adapter, never school data."""
import os
from io import BytesIO
from PIL import Image
from playwright.sync_api import sync_playwright, expect
base=os.getenv("DEMO_URL","http://127.0.0.1:8329/")
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv("CHROMIUM","/usr/bin/chromium"),args=["--no-sandbox"])
 for width in (393,800):
  page=b.new_page(viewport={"width":width,"height":850},has_touch=True)
  errors=[]
  page.on("pageerror",lambda err:errors.append(str(err)))
  prompts=[]
  def accept_dialog(d):
   prompts.append(d.type)
   d.accept()
  page.on("dialog",accept_dialog)
  page.route("**/store.mjs?*",lambda route:route.fulfill(content_type="text/javascript",body=r"""
  export const demoStore=()=>null;
  export async function cloudStore(){
   const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
   const room={id:'11111111-1111-4111-8111-111111111111',name:'테스트실',ssids:['LAB-EXAM'],ssidsByBand:{}};
   const nextRoom={...room,id:'55555555-5555-4555-8555-555555555555',name:'후속실'};
   const slot={id:'22222222-2222-4222-8222-222222222222',date:day,title:'2교시',kind:'exam',start:'10:00',end:'10:50'};
   const path='old-photo', images=new Map([[path,new Blob(['fake'],{type:'image/jpeg'})]]);
   const fileNames=new Map();let failOnce=true,uploadCount=0,scans=0,analyses=0;
   const id=slot.id+'_'+room.id, empty={path:'',visibility:'unknown',ssid:'',channel:null,dbm:null};
   const old={level:'insufficient',model:'mock-sonnet',summary:'포맷 확인',text:'{"level":"insufficient","summary":"이전 화면 요약","text":"[2.4 GHz] 내용을 읽었어요.\\n[5 GHz] 중간까지'};
   let rows=[{id,roomId:room.id,sessionId:slot.id,bands:{24:{...empty,path},5:empty,6:empty},notes:'',ai:old,rev:1}];
   const baseline={...slot,id:'33333333-3333-4333-8333-333333333333',title:'사전점검',kind:'test',start:'08:00',end:'08:50'};
   const previous={...slot,id:'44444444-4444-4444-8444-444444444444',title:'1교시',start:'09:00',end:'09:50'};
   const fixture=(s,ssid)=>({id:s.id+'_'+room.id,sessionId:s.id,roomId:room.id,bands:{24:{...empty,readings:[{ssid,channel:6,dbm:-51,truncated:false}]}}});
   const comparisonRows=[fixture(baseline,'예시-기준망'),fixture(previous,'예시-새 관측')];
   const read={ssid:'LAB-EX…',channel:6,dbm:-63,truncated:true};
   return {
    onUser:cb=>cb({uid:'fake',email:'test@example.test'},true),
    list:async c=>({rooms:[room,nextRoom],sessions:[baseline,previous,slot],checks:[...rows,...comparisonRows]})[c],
    save:async (c,row,rev)=>{if(c==='checks'){if(rows[0].rev!==rev)throw Error('revision');
        if(failOnce){failOnce=false;throw Object.assign(Error('mock transport'),{code:'unavailable'});}
        if(uploadCount!==3)throw Error('Expected to reuse all three uploaded images');
        rows=[row];}},
    get:async path=>images.get(path),getPhotoName:async path=>fileNames.get(path),upload:async(path,img,name)=>{if(!name?.endsWith(".png"))throw Error("Missing original name");uploadCount++;fileNames.set(path,name);images.set(path,img);},remove:async path=>images.delete(path),
    scanBatch:async args=>{
     if(++scans!==1)throw Error('Do not rerun OCR when retrying a saved draft');
     if(args.images.length!==3||args.images.some(x=>!x.startsWith('/9j/')))throw Error('bad upload payload');
     return {scans:[{index:1,band:'6',state:'empty',readings:[]},{index:2,band:'24',state:'observed',readings:[read,{ssid:'Another AP',channel:11,dbm:-77,truncated:false}]},{index:3,band:'5',state:'empty',readings:[]}]};
    },
    analyze:async args=>{
     if(++analyses===1)throw Error("요청이 많아요. 잠시 기다렸다가 다시 시도해 주세요.");
     if(args.structuredVersion!==2)throw Error('missing format version');
     return {level:'attention',summary:'5 GHz 관측 0건',text:'[대역별 판독]\n- 5 GHz에 표시된 네트워크 없음.\n\n[권장 조치]\n- 위치를 바꿔 재측정.',readings:{24:[read,{ssid:'예시-새 관측',channel:6,dbm:-65,truncated:false}],5:[],6:[]}};
    }
   };
  }"""))
  page.set_default_timeout(10000)
  page.goto(base)
  page.get_by_role("button",name="설정",exact=True).click()
  page.locator("[name=key]").fill("fake-key-for-mock-data")
  page.get_by_role("button",name="AI 설정 적용").click()
  page.get_by_role("button",name="점검표").click()
  page.locator(".group").filter(has=page.get_by_role("heading",name="2교시",exact=True)).get_by_role("button",name="테스트실",exact=False).click()
  d=page.locator("#dialog")
  expect(d.locator(".analysis-summary")).to_have_text("이전 화면 요약")
  expect(d.get_by_text("이전 분석이 중간에",exact=False)).to_be_visible()
  assert '{"level"' not in d.locator(".analysis-report").inner_text()
  images=[]
  for name,color in [('out-of-order1.png','navy'),('out-of-order2.png','green'),('out-of-order3.png','gold')]:
   stream=BytesIO();Image.new('RGB',(400,600),color).save(stream,format='PNG')
   images.append({'name':name,'mimeType':'image/png','buffer':stream.getvalue()})
  d.locator('[name="batch"]').set_input_files(images)
  expect(d.locator('#batch-status')).to_contain_text('사진 3장 보관됨')
  d.get_by_role('button',name='보관하고 다음 실').click()
  expect(d.get_by_role('heading',name='후속실 · 2교시')).to_be_visible()
  d.locator('.close').click()
  expect(page.locator('.draft-badge')).to_have_text('사진 3장 보관 · 판독 대기')
  page.reload()
  expect(page.locator('.draft-badge')).to_have_text('사진 3장 보관 · 판독 대기')
  page.get_by_role('button',name='설정',exact=True).click()
  page.locator('[name=key]').fill('fake-key-for-mock-data')
  page.get_by_role('button',name='AI 설정 적용').click()
  page.get_by_role('button',name='점검표').click()
  page.locator(".group").filter(has=page.get_by_role("heading",name="2교시",exact=True)).get_by_role("button",name="테스트실",exact=False).click()
  expect(d.locator('#batch-items img')).to_have_count(3)
  d.locator('.close').click()
  page.get_by_role('button',name='설정',exact=True).click()
  page.get_by_label('API 사용 잠그기').check()
  expect(page.get_by_role('button',name='모델 불러오기')).to_be_disabled()
  expect(page.locator('[name=key]')).to_have_attribute('placeholder','현재 탭에 키 있음 · 바꿀 때만 입력')
  page.get_by_role('button',name='점검표').click()
  exam_group=page.locator('.group').filter(has=page.get_by_role('heading',name='2교시',exact=True))
  exam_group.get_by_role('button',name='테스트실',exact=False).click()
  d.get_by_role('button',name='AI 판독 · 배치 · 저장').click()
  expect(d.locator('#record-save-status')).to_contain_text('API 사용 잠그기를 해제')
  d.locator('.close').click()
  page.get_by_role('button',name='설정',exact=True).click()
  page.get_by_label('API 사용 잠그기').uncheck()
  expect(page.get_by_role('button',name='모델 불러오기')).to_be_enabled()
  page.get_by_role('button',name='점검표').click()
  exam_group.get_by_role('button',name='테스트실',exact=False).click()
  d.get_by_role('button',name='AI 판독 · 배치 · 저장').click()
  expect(d.locator('#record-save-status')).to_contain_text('점검 기록 저장 실패')
  expect(d.locator('.shot img')).to_have_count(3)
  expect(d.locator('#batch-status')).to_contain_text('임시 사진은 남아 있어요')
  expect(d.locator('.analysis-summary')).to_have_text('이전 화면 요약')
  d.get_by_role('button',name='AI 판독 · 배치 · 저장').click()
  expect(d).not_to_be_visible()
  expect(page.locator('#toast')).to_contain_text('사진 3장의 배치와 저장')
  expect(exam_group.get_by_role('button',name='후속실',exact=False)).to_be_enabled()
  exam_group.get_by_role('button',name='테스트실',exact=False).click()
  expect(d.locator('.shot img')).to_have_count(3)
  expect(d.locator('#batch-items img')).to_have_count(0)
  expect(d.locator('#band-24 .photo-filename')).to_have_text('out-of-order2.png')
  shot=d.locator('#band-24 .shot')
  expect(shot).to_have_css('overflow-y','auto')
  expect(shot).to_have_class('shot with-photo')
  shot.evaluate("el=>{el.scrollTop=100}")
  assert shot.evaluate("el=>el.scrollTop>0 && el.querySelector('img').offsetWidth === el.clientWidth")
  expect(d.locator('#band-24 .ai-readings li')).to_have_count(2)
  expect(d.locator('[name="ssid24"]')).to_have_value('LAB-EX…')
  expect(d.locator('.analysis-summary')).to_have_text('이전 화면 요약')
  expect(d.locator('.analysis-report').get_by_text('재분석 필요')).to_be_visible()
  prompts_before=len(prompts)
  d.get_by_role('button',name='저장된 기록 AI 분석').click()
  expect(d.locator('#record-save-status')).to_contain_text('examwifi 앱의 사용 한도')
  assert len(prompts)==prompts_before
  d.get_by_role('button',name='저장된 기록 AI 분석').click()
  expect(d.locator('.analysis-summary')).to_have_text('5 GHz 관측 0건')
  expect(d.get_by_role('heading',name='권장 조치')).to_be_visible()
  expect(d.get_by_role('heading',name='사전점검과 비교')).to_be_visible()
  expect(d.get_by_role('heading',name='직전 교시와 비교')).to_be_visible()
  expect(d.get_by_text('이전 판독 목록에 없는 관측',exact=False)).to_contain_text('예시-새 관측')
  expect(d.get_by_text('14 dB 하락',exact=False)).to_be_visible()
  expect(d.locator('.analysis-report').get_by_text('재분석 필요')).to_have_count(0)
  d.locator('[name="notes"]').fill('메모만 추가')
  d.get_by_role('button',name='기록 저장',exact=True).click()
  expect(d.locator('#record-save-status')).to_have_text('점검 기록을 저장했어요.')
  expect(d.locator('.analysis-summary')).to_have_text('5 GHz 관측 0건')
  expect(d.locator('.analysis-report').get_by_text('재분석 필요')).to_have_count(0)
  expect(d.locator('[name="ssid24"]')).to_have_value('LAB-EX…')
  d.locator('#band-24 .measure summary').click()
  d.locator('[name="db24"]').fill('-72')
  d.get_by_role('button',name='기록 저장',exact=True).click()
  expect(d.locator('.analysis-summary')).to_have_text('5 GHz 관측 0건')
  expect(d.locator('.analysis-report').get_by_text('재분석 필요')).to_be_visible()
  assert d.evaluate('el=>el.scrollWidth<=el.clientWidth+1')
  assert not errors,errors
  page.close()
 b.close()
 print('PASS: phone/tablet, capture then next room, reload, one-click recognition/placement, retry without duplicate uploads or OCR, saved Wi-Fi comparisons.')
