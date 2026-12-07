"""Cross-device route UI smoke test; the browser never reaches production Firebase."""
import json, os
from playwright.sync_api import sync_playwright, expect

base = os.getenv('DEMO_URL', 'http://127.0.0.1:8338/')
mock = """
export const demoStore = () => {};
export async function cloudStore(){
 return {
  onUser: cb => cb({uid:window.testUid,email:'fixture@example.com'},true),
  list: async table => ({
   rooms:[{id:'a',name:'3-1'},{id:'b',name:'3-2'},{id:'c',name:'3-3'}],
   sessions:[{id:'test',date:new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'}),kind:'test',title:'1교시',start:'09:00',end:'09:50'}],
  })[table] || [],
  watchRoute:(cb,err)=>{
   let previous=Symbol('not read'), stopped=false;
   async function poll(){
    try{const order=await window.testRoute('get');if(!stopped&&previous!==order){previous=order;cb(order);}}catch(e){if(!stopped)err(e);}
   }
   poll();
   const timer=setInterval(poll,120);
   return ()=>{stopped=true;clearInterval(timer);};
  },
  initializeRoute: value=>window.testRoute('init',value),
  saveRoute: async(value, expected)=>{
   const error=await window.testRoute('set',value,expected);
   if(error)throw Object.assign(Error(error==='route-conflict'?'다른 기기에서 순서를 바꿨어요. 설정을 다시 열어 확인해 주세요.':error),{code:error});
  },
 };
}
"""
shared = dict(route=None, initializations=0, fail=False)

def db(op, value=None, expected=None):
    if op == 'init' and shared['route'] is None:
        shared['route'] = value
        shared['initializations'] += 1
    if op == 'set':
        if shared['fail']:
            return 'test-db-failed'
        if expected != shared['route']:
            return 'route-conflict'
        shared['route'] = value
        return None
    return shared['route']

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv('CHROMIUM', '/usr/bin/chromium'), args=['--no-sandbox'])

    def create(uid, width, legacy=None):
        ctx = browser.new_context(viewport={'width':width,'height':900})
        ctx.expose_function('testRoute', db)
        ctx.add_init_script('window.testUid='+json.dumps(uid))
        if legacy:
            ctx.add_init_script('localStorage.setItem("examwifi-grid-order-v1",'+json.dumps(json.dumps(legacy))+')')
        ctx.route(base+'store.mjs*', lambda rt:rt.fulfill(content_type='text/javascript',body=mock))
        ctx.route('https://www.gstatic.com/firebasejs/**',lambda rt:rt.abort())
        pg=ctx.new_page()
        pg.goto(base)
        pg.get_by_role('button',name='점검표',exact=True).click()
        return pg

    def edit(pg):
        pg.get_by_role('button',name='순회 순서 설정').click()
        return pg.get_by_label('시험실 이름 순서')

    def save(pg):
        pg.get_by_role('button',name='순회 순서 저장').click()

    phone=create('staff-phone',393,{'mode':'route','route':['3-3','3-1']})
    expect(phone.get_by_text('2곳 순회 순서',exact=False)).to_be_visible()
    assert shared['route']=='3-3\n3-1' and shared['initializations']==1
    tablet=create('staff-tablet',800,{'mode':'class','route':['3-2']})
    expect(edit(tablet)).to_have_value('3-3\n3-1')
    expect(edit(phone)).to_have_value('3-3\n3-1')

    shared['fail']=True
    tablet.get_by_label('시험실 이름 순서').fill('3-2,3-1')
    save(tablet)
    expect(tablet.get_by_role('alert')).to_contain_text('저장하지 못했어요')
    assert shared['route']=='3-3\n3-1'
    shared['fail']=False
    save(tablet)
    expect(tablet.locator('#dialog')).not_to_be_visible()

    save(phone)
    expect(phone.get_by_role('alert')).to_contain_text('다른 기기')
    phone.locator('#dialog .close').click()
    expect(edit(phone)).to_have_value('3-2\n3-1')
    phone.locator('#dialog .close').click()
    expect(phone.locator('.cell-head strong').first).to_contain_text('3-2')

    edit(tablet).fill('')
    save(tablet)
    expect(tablet.locator('#dialog')).not_to_be_visible()
    assert shared['route']==''
    phone.reload()
    expect(edit(phone)).to_have_value('')
    assert shared['route']=='' and shared['initializations']==1
    assert phone.evaluate('document.documentElement.scrollWidth<=innerWidth')
    browser.close()
print('PASS: legacy migration, device scope, live updates, safe retry/conflict, and explicit clear')
