import os
from playwright.sync_api import sync_playwright,expect
base=os.getenv('DEMO_URL','http://127.0.0.1:8338/')
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
 for width in (393,800):
  pg=browser.new_page(viewport={'width':width,'height':850})
  errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
  pg.goto(base+'?demo=1')
  pg.get_by_role('button',name='설정',exact=True).click()
  pg.locator('#plan-input').fill(
   '| 날짜 | 교시 | 시작 | 시험실 | 과목명 | 정감독 |\n'
   '| --- | --- | --- | --- | --- | --- |\n'
   '| 2090-12-07 | 1교시 | 09:00 | 2-4 | 수학 | 예시 |\n'
   '| 2090-12-07 | 1교시 | 09:00 | 2-5 | 국어 | 예시 |\n'
   '| 2090-12-07 | 1교시 | 09:00 | 3-1 | 영어 | 예시 |\n'
   '| 2090-12-07 | 1교시 | 09:00 | 3-5 | 시험없음 | |\n'
   '| 2090-12-07 | 1교시 | 09:00 | 3학년 6반 | 사회 | 예시감독 |')
  pg.get_by_role('button',name='반영 미리보기').click()
  expect(pg.locator('.plan-preview .exam-tile').get_by_text('시험 없음')).to_be_visible()
  pg.get_by_role('button',name='이대로 반영').click()
  expect(pg.locator('#scheduleDay')).to_have_value('2090-12-07')
  pg.get_by_role('button',name='점검표',exact=True).click()
  def tile(room):return pg.locator('.tile').filter(has=pg.locator('.cell-head strong',has_text=room))
  for room in ('2-4','3-1'):expect(tile(room)).to_have_css('background-color','rgb(237, 247, 255)')
  for room in ('2-5','3학년 6반'):expect(tile(room)).to_have_css('background-color','rgb(255, 240, 246)')
  gray=tile('3-5');expect(gray).to_have_css('background-color','rgb(240, 242, 244)')
  expect(gray).to_contain_text('시험 없음')
  expect(gray).to_contain_text('점검 대상 아님')
  gray.click()
  d=pg.locator('#dialog')
  expect(d.get_by_role('checkbox',name='시험 없음')).to_be_checked()
  expect(d.get_by_label('시험 과목',exact=True)).not_to_be_visible()
  d.get_by_role('button',name='닫기',exact=True).first.click()
  target=tile('3학년 6반')
  target.click()
  check=d.get_by_role('checkbox',name='시험 없음')
  check.check()
  expect(d.get_by_label('정감독',exact=True)).not_to_be_visible()
  d.get_by_role('button',name='시험 정보만 저장').click()
  expect(pg.get_by_text('시험 정보만 저장했어요.')).to_be_visible()
  d.get_by_role('button',name='닫기',exact=True).first.click()
  expect(target).to_have_css('background-color','rgb(240, 242, 244)')
  expect(target).not_to_contain_text('예시감독')
  target.click()
  expect(check).to_be_checked()
  check.uncheck()
  expect(d.get_by_label('정감독',exact=True)).to_have_value('예시감독')
  d.get_by_label('시험 과목',exact=True).fill('사회')
  d.get_by_role('button',name='시험 정보만 저장').click()
  expect(pg.get_by_text('시험 정보만 저장했어요.')).to_be_visible()
  d.get_by_role('button',name='닫기',exact=True).first.click()
  expect(target).to_have_css('background-color','rgb(255, 240, 246)')
  assert pg.evaluate('document.documentElement.scrollWidth<=innerWidth')
  assert not errors,errors
  pg.close()
 browser.close()
 print('PASS: Markdown marker, checkbox and restore, grey precedence, grade-independent colors on phone and tablet.')
