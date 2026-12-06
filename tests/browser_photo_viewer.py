"""Exercise the photo UI and memory cache against a synthetic storage adapter."""
import base64, os
from io import BytesIO
from PIL import Image
from playwright.sync_api import sync_playwright, expect
base=os.getenv("DEMO_URL","http://127.0.0.1:8335/")
data=BytesIO(); Image.new('RGB',(850,1200),'navy').save(data,format='JPEG')
raw=data.getvalue()
b64=base64.b64encode(raw).decode()
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.getenv("CHROMIUM","/usr/bin/chromium"),args=["--no-sandbox"])
 for width in (393,800):
  pg=browser.new_page(viewport={"width":width,"height":850})
  errors=[];pg.on("pageerror",lambda e:errors.append(str(e)))
  pg.route("**/store.mjs?*", lambda route:route.fulfill(content_type="text/javascript",body="""
   export const demoStore=()=>null;
   export async function cloudStore(){
    window.photoCalls=0;
    const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const room={id:'11111111-1111-4111-8111-111111111111',name:'사진 테스트실',ssids:[],ssidsByBand:{}};
    const session={id:'22222222-2222-4222-8222-222222222222',date,title:'1교시',kind:'test',start:'09:00',end:'09:50'};
    const b={path:'',ssid:'',channel:null,dbm:null,visibility:'unknown'}, key=session.id+'_'+room.id;
    let records=[{id:key,roomId:room.id,sessionId:session.id,bands:{24:{...b,path:'stored-image'},5:b,6:b},notes:'',ai:null,rev:1}];
    const image=Uint8Array.from(atob('__TEST_JPEG__'),letter=>letter.charCodeAt(0)), uploads=new Map();
    return {onUser:cb=>cb({uid:'fake',email:'photo@example.test'},true),
     list:async c=>({rooms:[room],sessions:[session],checks:records,examAssignments:[]})[c],
     get:async path=>{window.photoCalls++;return uploads.get(path)??new Blob([image],{type:'text/plain'});},
     save:async (c,row)=>{records=[row];},
     upload:async (path,blob)=>uploads.set(path,blob),
     remove:async path=>uploads.delete(path)
    };
   }
  """.replace('__TEST_JPEG__',b64)))
  pg.goto(base)
  tile=pg.get_by_role("button",name="사진 테스트실",exact=False)
  tile.click()
  d=pg.locator("#dialog")
  photo=d.get_by_role('button',name="2.4 GHz 스크린샷 크게 보기")
  expect(photo).to_be_visible()
  photo.click()
  v=pg.locator("#photo-viewer");expect(v).to_be_visible()
  img=v.locator("#photo-image")
  expect(img).to_be_visible()
  pg.wait_for_function("document.querySelector('#photo-image').naturalWidth === 850")
  assert pg.locator("#photo-image").evaluate("x=>x.src.startsWith('blob:')")
  assert len(pg.context.pages)==1
  v.get_by_role('button',name='원본 크기').click()
  expect(v.get_by_role('button',name='화면에 맞춤')).to_be_visible()
  pg.keyboard.press("Escape")
  expect(v).not_to_be_visible()
  expect(d).to_be_visible()
  d.get_by_role("button",name="닫기",exact=True).first.click()
  tile.click()
  expect(photo).to_be_visible()
  assert pg.evaluate("window.photoCalls")==1
  # View a newly chosen photo before saving it.
  d.locator('[name="file24"]').set_input_files({'name':'test.jpg','mimeType':'image/jpeg','buffer':raw})
  photo.click();expect(v).to_be_visible()
  pg.wait_for_function("document.querySelector('#photo-image').naturalWidth === 850")
  v.get_by_role('button',name='사진 닫기').click()
  d.get_by_role('button',name='기록 저장',exact=True).click()
  expect(d.locator("#record-save-status")).to_have_text("점검 기록을 저장했어요.")
  expect(photo).to_be_visible()
  assert pg.evaluate("window.photoCalls")==1
  assert not errors,errors
  pg.close()
 browser.close()
 print('PASS: native photo viewer, misleading content type, cache on revisit and after upload, phone and tablet.')
