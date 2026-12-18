"""Repro: short Chinese aliases and numeric employee IDs, isolated per fixture."""
from v4_fixture import fixture,accounts
import secrets
from playwright.sync_api import sync_playwright,expect

def setup(browser,raw,canonical):
    with fixture() as (guest,desk):
        ctx=browser.new_context()
        p=ctx.new_page()
        p.set_default_timeout(6500)
        errors=[]
        p.on('pageerror',lambda err:errors.append(str(err)))
        p.goto('http://127.0.0.1:%d/'%desk)
        p.locator('#setupCode').wait_for()
        key=accounts.setup_code()
        password=secrets.token_urlsafe(15)
        p.fill('#staffName','前')
        p.fill('#setupCode','invalid')
        p.click('#signIn')
        expect(p.locator('#loginError')).to_contain_text('2–24')
        p.fill('#staffName',raw)
        p.click('#signIn')
        expect(p.locator('#loginError')).to_contain_text('12 位')
        p.fill('#setupCode',key[:6].lower()+' '+key[6:])
        p.fill('#staffPassword','short')
        p.click('#signIn')
        expect(p.locator('#loginError')).to_contain_text('至少')
        p.fill('#staffPassword',password)
        p.click('#signIn')
        expect(p.locator('#staffLabel')).to_have_text(canonical)
        p.click('#account');p.click('#logout')
        expect(p.locator('#setupCode')).to_be_hidden()
        p.fill('#staffName',canonical);p.fill('#staffPassword',password)
        p.click('#signIn')
        expect(p.locator('#deskTab')).to_be_visible()
        assert not errors
        print('PASS staff setup -> logout -> login:',canonical)
        if canonical=='前台':
            p.goto('http://127.0.0.1:%d/'%guest)
            p.click('#account');p.click('#registerTab')
            p.fill('#username','小舟')
            p.fill('#password',password);p.fill('#passwordAgain',password);p.click('#authSubmit')
            expect(p.locator('#guestDialog')).to_be_hidden()
            p.click('#account');p.click('#logout')
            expect(p.locator('#guestDialog')).to_be_hidden()
            p.click('#account');p.fill('#username','小舟');p.fill('#password',password)
            p.click('#authSubmit')
            expect(p.locator('#guestDialog')).to_be_hidden()
            p.click('#account')
            expect(p.locator('.guestName')).to_have_text('小舟')
            print('PASS guest registration -> logout -> login: 小舟')
        ctx.close()

with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='msedge',headless=True)
    for raw,name in [(' 前台 ','前台'),('１０００８６','100086')]:setup(browser,raw,name)
    browser.close()
