"""Public read-only pages; muted narration. No accounts or microphone access."""
from playwright.sync_api import sync_playwright,expect
from pathlib import Path
root=Path(__file__).resolve().parents[1]
shots=root/'tests'/'v4shots'
shots.mkdir(exist_ok=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='msedge',headless=True,args=['--mute-audio'])
    p=browser.new_page(viewport={'width':1440,'height':900})
    p.goto('http://127.0.0.1:8832/')
    expect(p.locator('#state')).to_contain_text('Kimi')
    p.locator('#account').click()
    expect(p.locator('#registerTab')).to_be_visible()
    p.wait_for_timeout(300)
    p.screenshot(path=shots/'accountLive.png')
    p.locator('#guestClose').click()
    p.locator('#story').click()
    expect(p.locator('.tour-nav button')).to_have_count(5)
    p.locator('.tour-play').click()
    expect(p.locator('.tour-notice')).to_have_text('正在播放',timeout=16000)
    p.screenshot(path=shots/'tourLive.png')
    p.locator('.tour-play').click()
    p.locator('.tour-nav button').nth(3).click()
    p.locator('.tour-lang').click()
    p.locator('.tour-play').click()
    expect(p.locator('.tour-notice')).to_have_text('Playing',timeout=16000)
    p.locator('.tour-close').click()
    expect(p.locator('#tour')).to_be_hidden()
    p.goto('http://127.0.0.1:8833/')
    expect(p.locator('#staffName')).to_be_visible()
    expect(p.locator('#desk')).to_be_hidden()
    print('PASS live guest login UI, 5 chapters, muted zh/en playback and stop, anonymous desk locked')
    browser.close()
