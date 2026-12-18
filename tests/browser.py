"""Browser verification. V4 uses a temporary database + Playwright/Edge. Makes real API calls."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import re,json
from v4_fixture import fixture,enroll
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'tests'/'v4shots'
OUT.mkdir(exist_ok=True)
errors=[]
def shot(page,label):
    page.mouse.move(0,0)
    page.evaluate('document.fonts.ready')
    path=OUT/(label+'.png')
    page.screenshot(path=path)
    assert path.read_bytes()[:8]==b'\x89PNG\r\n\x1a\n'
def send(page,text):
    page.locator('#entry').fill(text)
    page.locator('#send').click()
def ai(g,q):
    with g.expect_response(lambda x:x.url.endswith('/stream'),timeout=45000) as f:send(g,q)
    assert f.value.ok
    expect(g.locator('#send')).to_be_enabled(timeout=45000)
    turn=g.evaluate('historyLog.at(-1)')
    r=turn['reply']
    assert turn.get('live','').strip()==r.get('answer')
    print('guest',r.get('provider'),[c['id'] for c in r.get('cards',[])],r.get('state'),r.get('ms'),flush=True)
    assert r.get('provider')=='kimi-k3.1-pro' and r['answer']
    expect(g.locator('#flow')).to_contain_text(r['answer'][:15])
    expect(g.locator('#send')).to_be_enabled()
    return r
with fixture(cloud=True) as (gp,dp),sync_playwright() as pw:
    b=pw.chromium.launch(channel='msedge',headless=True)
    g=b.new_page(viewport={'width':1440,'height':920})
    d=b.new_page(viewport={'width':1440,'height':900})
    for pg,port in [(d,dp),(g,gp)]:
        pg.on('pageerror',lambda e:errors.append(str(e)))
        pg.goto('http://127.0.0.1:%d/'%port)
    enroll(d)
    expect(g.locator('#state')).to_contain_text('Kimi')
    expect(d.locator('#nCards')).to_contain_text('86')
    expect(g.locator('.questions .askTopic')).to_have_count(4)
    shot(g,'01-双语入口与五类服务')
    d.locator('#search').fill('ferry')
    expect(d.locator('summary').first).to_contain_text('轮渡')
    d.locator('#search').fill('')
    g.locator('#lang').click()
    r=ai(g,'What time does breakfast end? Can I leave my suitcase after checkout?')
    assert {'breakfast','luggage'}<={c['id'] for c in r['cards']}
    g.locator('.evidence summary').first.click()
    shot(g,'02-英文早餐和行李寄存')
    g.locator('#reset').click();g.locator('#lang').click()
    r=ai(g,'巴公房子建于哪年？修复老木门时有什么故事？')
    assert {'history','restoration'}<={c['id'] for c in r['cards']}
    for summ in g.locator('.evidence summary').all():summ.click()
    links=g.locator('a.outside').evaluate_all('els=>els.map(e=>e.href)')
    assert len(links)>=2 and all(u.startswith('https://www.wuhan.gov.cn/') for u in links)
    shot(g,'03-巴公历史与两条史料')
    g.locator('#reset').click()
    r=ai(g,'在汉口，去古德寺要到哪站下？知音号是过江轮渡吗？')
    assert {'gude_temple','zhiyinhao'}<={c['id'] for c in r['cards']}
    for summ in g.locator('.evidence summary').all():summ.click()
    shot(g,'06-汉口出行与知音号')
    g.locator('#reset').click()
    r=ai(g,'能再给我两瓶矿泉水吗？')
    assert 'bottled_water' in {c['id'] for c in r['cards']}
    expect(g.locator('[data-service=water]')).to_contain_text('2')
    shot(g,'07-送水申请预填')
    g.locator('#reset').click()
    seen=[];g.on('request',lambda req:seen.append(req.url) if req.method=='POST' else None)
    send(g,'护照 TESTONLY');expect(g.locator('#warning')).to_contain_text('请删除')
    assert not seen
    assert g.request.post(f'http://127.0.0.1:{gp}/ask',data={'text':'passport TESTONLY'}).status==422
    assert g.request.post(f'http://127.0.0.1:{gp}/queue',data={}).status==404
    print('privacy: blocked before POST, server 422, queue isolated',flush=True)
    send(g,'今晚套房还有房吗？');expect(g.locator('#flow')).to_contain_text('没有确切资料')
    g.locator('#reset').click()
    ai(g,'能延迟退房吗？')
    d.wait_for_timeout(500)
    d.screenshot(path=OUT/'前台待命.png')
    g.locator('#transfer').click()
    expect(g.locator('#flow')).to_contain_text('请求已送达')
    expect(d.locator('.ticket').first).to_contain_text('延迟退房')
    assert '能延迟退房吗' not in d.locator('body').inner_text()
    send(g,'我想下午两点离店，能帮我确认一下吗？')
    expect(d.locator('#flow')).to_contain_text('下午两点')
    d.locator('#accept').click()
    expect(g.locator('#state')).to_have_text('已接入')
    with d.expect_response(lambda x:x.url.endswith('/assist'),timeout=45000) as f:
        d.locator('#generate').click()
    draft=f.value.json()
    assert draft['provider']=='kimi-k3.1-pro',draft['provider']
    expect(d.locator('#entry')).to_have_value(draft['text'])
    assert draft['text'] not in g.locator('#flow').inner_text()
    d.locator('summary').first.click()
    d.screenshot(path=OUT/'前台AI拟答.png')
    send(d,'您好，我来核对今天的房态和费用。请稍等，确认前仍按中午 12 点退房。')
    expect(g.locator('#flow')).to_contain_text('我来核对')
    shot(d,'04-前台收到请求并人工回复')
    g.set_viewport_size({'width':390,'height':844})
    shot(g,'05-手机住客收到人工回复')
    assert g.evaluate('document.documentElement.scrollWidth<=innerWidth')
    g.locator('#transfer').click()
    expect(g.locator('#flow')).to_contain_text('消息已清除')
    expect(d.locator('.ticket')).to_have_count(0)
    g.locator('#reset').click()
    g.locator('#lang').click()
    g.locator('.categories button').nth(3).click()
    expect(g.locator('.questions .askTopic')).to_have_count(11)
    assert g.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert not errors,errors
    print('PASS: Kimi generated guest answers and a staff draft; not auto-sent; staff override, receipt and cleanup; desktop + mobile; 0 page errors',flush=True)
    b.close()
