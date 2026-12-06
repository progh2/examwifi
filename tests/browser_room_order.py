import os
from urllib.parse import quote
from playwright.sync_api import sync_playwright,expect
base=os.getenv('DEMO_URL','http://127.0.0.1:8338/')
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
 for width in (393,800):
  pg=browser.new_page(viewport={'width':width,'height':900})
  pg.goto(base+'?demo=1#route='+quote('3-3,3-2,특별점검실,3-1'))
  pg.get_by_role('button',name='설정',exact=True).click()
  pg.locator('#plan-input').fill('날짜,교시,시작,시험실,과목명\n2090-12-08,1교시,09:00,3-1,영어\n2090-12-08,1교시,09:00,3-3,수학\n2090-12-08,1교시,09:00,3-2,시험없음\n2090-12-08,1교시,09:00,특별 점검실,음악')
  pg.get_by_role('button',name='반영 미리보기').click()
  pg.get_by_role('button',name='이대로 반영').click()
  expect(pg.locator('#scheduleDay')).to_have_value('2090-12-08')
  pg.get_by_role('button',name='점검표',exact=True).click()
  def tile(n):return pg.locator('.tile').filter(has_text=n)
  def order():
   return pg.locator('.cell-head strong').evaluate_all("(xs)=>xs.map(x=>[...x.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim())")
  expect(pg.get_by_role('button',name='순회 정렬')).to_have_attribute('aria-pressed','true')
  assert not pg.evaluate('location.hash')
  assert order()[:4]==['3-3','3-2','특별 점검실','3-1']
  tile('3-3').click()
  expect(pg.locator('#dialog').get_by_role('button',name='저장 후 다음 실')).to_have_attribute('title','특별 점검실')
  pg.locator('#dialog .close').click()
  pg.get_by_role('button',name='반별 정렬').click()
  assert order()[:3]==['3-1','3-2','3-3']
  pg.reload()
  expect(pg.get_by_role('button',name='반별 정렬')).to_have_attribute('aria-pressed','true')
  pg.get_by_role('button',name='순회 순서 설정').click()
  field=pg.get_by_label('시험실 이름 순서')
  expect(field).to_have_value('3-3\n3-2\n특별점검실\n3-1')
  field.fill('3-1,3-3')
  pg.get_by_role('button',name='순회 순서 저장').click()
  expect(pg.get_by_role('button',name='순회 정렬')).to_have_attribute('aria-pressed','true')
  assert pg.evaluate('document.documentElement.scrollWidth<=innerWidth')
  pg.close()
 browser.close()
print('PASS: route import, ordering, next room skips no exam, persistence, editing on phone and tablet')
