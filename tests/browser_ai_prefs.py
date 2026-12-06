"""Checks opt-in credential preferences with synthetic identities and keys."""
from playwright.sync_api import sync_playwright,expect
import os
base=os.getenv("DEMO_URL","http://127.0.0.1:8331/")
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
 page=b.new_page(viewport={'width':393,'height':852})
 page.route("**/store.mjs?*",lambda route:route.fulfill(content_type="text/javascript",body="""
 export const demoStore=()=>null;
 export async function cloudStore(){
  const uid=location.search.includes('second')?'second-test-user':'first-test-user';
  return {onUser:cb=>cb({uid,email:uid+'@example.test'},true),list:async()=>[]};
 }
 """))
 def settings(url):
  page.goto(url)
  page.get_by_role('button',name='설정',exact=True).click()
 def save(key,remember=False):
  page.locator('[name=key]').fill(key)
  if remember:page.get_by_label('이 브라우저에서 키와 모델 기억').check()
  page.get_by_role('button',name='AI 설정 적용').click()
 def hint(value):expect(page.locator('[name=key]')).to_have_attribute('placeholder',value)
 settings(base)
 save('test-fake-key-session')
 hint('현재 탭에 키 있음 · 바꿀 때만 입력')
 settings(base)
 hint('API 키 입력')
 page.locator('[name=model]').fill('gpt-6-luna')
 save('test-fake-key-first-permanent',True)
 hint('이 브라우저에 저장됨 · 바꿀 때만 입력')
 settings(base)
 hint('이 브라우저에 저장됨 · 바꿀 때만 입력')
 expect(page.locator('[name=model]')).to_have_value('gpt-6-luna')
 assert page.locator('[name=key]').input_value()==''
 settings(base+'?second=1')
 hint('API 키 입력')
 settings(base)
 page.locator('[name=provider]').select_option('anthropic')
 hint('API 키 입력')
 save('test-fake-key-claude',True)
 hint('이 브라우저에 저장됨 · 바꿀 때만 입력')
 settings(base)
 expect(page.locator('[name=provider]')).to_have_value('anthropic')
 hint('이 브라우저에 저장됨 · 바꿀 때만 입력')
 page.get_by_role('button',name='이 제공사의 키 지우기').click()
 hint('API 키 입력')
 settings(base)
 expect(page.locator('[name=provider]')).to_have_value('openai')
 hint('이 브라우저에 저장됨 · 바꿀 때만 입력')
 page.get_by_role('button',name='이 제공사의 키 지우기').click()
 hint('API 키 입력')
 settings(base)
 hint('API 키 입력')
 b.close()
 print('PASS: opt-in only, survives reload, provider and user separation, deletion, no real key.')
