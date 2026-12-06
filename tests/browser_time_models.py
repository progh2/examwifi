"""Mobile/desktop interaction regression against a local static server."""
import os
from playwright.sync_api import sync_playwright, expect
base=os.getenv("DEMO_URL","http://127.0.0.1:8326/")

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv("CHROMIUM","/usr/bin/chromium"), args=["--no-sandbox"])
    for width in (393,800):
        page=browser.new_page(viewport={"width":width,"height":850},has_touch=True)
        issues=[]
        page.on("pageerror",lambda err:issues.append(str(err)))
        page.goto(base+"?demo=1")
        page.get_by_role("button",name="날짜·교시").click()
        page.get_by_role("button",name="교시 추가",exact=True).click()
        d=page.locator("#dialog")
        d.locator("[name=title]").fill("실제 시간 입력 확인")
        minutes=d.get_by_role("combobox",name="시작 분")
        assert minutes.locator("option").all_text_contents()==["분"]+[f"{i:02}" for i in range(0,60,5)]
        minutes.select_option("35")
        end=d.get_by_role("textbox",name="종료 시간 직접 입력")
        expect(end).to_have_value("10:25")
        start=d.get_by_role("textbox",name="시작 시간 직접 입력")
        start.fill("0913")
        expect(end).to_have_value("10:03")
        end.fill("1017")
        d.get_by_role("button",name="저장").click()
        record=page.locator(".item").filter(has_text="실제 시간 입력 확인")
        expect(record).to_contain_text("09:13–10:17",use_inner_text=True)
        record.get_by_role("button",name="수정",exact=True).click()
        expect(end).to_have_value("10:17")
        start.fill("23:38")
        expect(end).to_have_value("")
        expect(d.get_by_text("자정을 넘는",exact=False)).to_be_visible()
        assert d.evaluate("el=>el.scrollWidth<=el.clientWidth+1")
        assert not issues,issues
        page.close()

    page=browser.new_page(viewport={"width":393,"height":852})
    # Stub only the Firebase adapter. Test the shipped UI without school
    # credentials or provider keys and without transmitting anything.
    page.route("**/store.mjs?*",lambda route: route.fulfill(content_type="text/javascript",body="""
    export const demoStore=()=>null;
    export async function cloudStore(){
      return {
        onUser:cb=>cb({uid:'test-only',email:'staff@example.test'},true),
        list:async()=>[],
        listModels:async ({provider,apiKey})=>{
          if(apiKey!=='mock-test-key-only')throw Error('API 키 조회 오류');
          return {models:provider==='openai'?[
            {id:'gpt-6.2-sol',label:'gpt-6.2-sol'},
            {id:'gpt-6-luna',label:'gpt-6-luna'}]:[
            {id:'claude-haiku-4-5',label:'Claude Haiku'}]};
        },
      };
    }"""))
    page.goto(base)
    page.get_by_role("button",name="설정",exact=True).click()
    key=page.locator("[name=key]")
    key.fill("bad-key")
    page.get_by_role("button",name="모델 불러오기").click()
    expect(page.locator(".model-status")).to_have_text("API 키 조회 오류")
    key.fill("mock-test-key-only")
    page.get_by_role("button",name="모델 불러오기").click()
    choices=page.locator("[name=modelList]")
    expect(choices).to_have_value("gpt-6-luna")
    choices.select_option("gpt-6.2-sol")
    expect(page.locator("[name=model]")).to_have_value("gpt-6.2-sol")
    expect(key).to_have_value("")
    assert page.evaluate("localStorage.length") == 0
    page.get_by_role("button",name="AI 설정 적용").click()
    expect(choices).to_have_value("gpt-6.2-sol")
    page.locator("[name=provider]").select_option("anthropic")
    expect(choices).to_have_count(0)
    expect(key).to_have_attribute("placeholder","API 키 입력")
    key.fill("mock-test-key-only")
    page.get_by_role("button",name="모델 불러오기").click()
    expect(choices).to_have_value("claude-haiku-4-5")
    page.get_by_role("button",name="키 지우기").click()
    expect(choices).to_have_count(0)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    browser.close()
    print("PASS: 393px/800px time picker, arbitrary minutes, automatic end, editing and saving; both provider lists, errors, provider switch and clearing.")
