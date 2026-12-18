"""Real server + muted Edge. Only a synthetic audio file, no hardware microphone."""
import io,json,sys,urllib.request as u,tempfile,time,wave
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
PORT=int(sys.argv[1]) if len(sys.argv)>1 else 8832
BASE='http://127.0.0.1:'+str(PORT)
out=Path(__file__).resolve().parent/'v4shots'
out.mkdir(exist_ok=True)
def synthetic(file):
    data=json.dumps({'lang':'zh','text':'早餐几点开始？'}).encode()
    with u.urlopen(u.Request(BASE+'/tts',data,{'Content-Type':'application/json'}),timeout=40) as f:
        raw=f.read()
    assert raw.startswith(b'RIFF')
    with wave.open(io.BytesIO(raw)) as w,wave.open(str(file),'wb') as target:
        target.setparams(w.getparams())
        rate=w.getframerate()
        target.writeframes(bytes(rate)+w.readframes(w.getnframes())+bytes(rate*10))
with tempfile.TemporaryDirectory() as work,sync_playwright() as pw:
    path=Path(work)/'sample.wav'
    synthetic(path)
    browser=pw.chromium.launch(channel='msedge',headless=True,args=['--mute-audio',
        '--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream',
        '--use-file-for-fake-audio-capture='+str(path)])
    p=browser.new_page(viewport={'width':1366,'height':860})
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('console',lambda m:print('console',m.type,m.text[:180],flush=True) if m.type=='error' else None)
    p.on('response',lambda r:print(r.url.rsplit('/',1)[-1],r.status,flush=True) if r.request.method=='POST' else None)
    p.add_init_script("""window.sourcesPlayed=0;window.sourcesStopped=0;window.levels=[];
    const s=AudioBufferSourceNode.prototype.start;AudioBufferSourceNode.prototype.start=function(...a){
      window.sourcesPlayed++;this.addEventListener('ended',()=>window.sourcesStopped++);return s.apply(this,a)};
    window.tracks=[];const gum=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia=async a=>{const input=await gum(a);tracks.push(...input.getTracks());return input};
    window.addEventListener('load',()=>new MutationObserver(()=>levels.push([performance.now(),document.getElementById('spokenReply').textContent])).observe(document.getElementById('spokenReply'),{subtree:true,childList:true}));""")
    p.goto(BASE)
    def shot(name):
        p.mouse.move(0,0)
        p.screenshot(path=out/(name+'.png'))
    def state(s,timeout=16000):
        try:expect(p.locator('#voice')).to_have_attribute('data-phase',s,timeout=timeout)
        except Exception:
            print('phase',p.locator('#voice').inner_text(),'errors',errors)
            shot('error')
            raise
    expect(p.locator('#state')).to_contain_text('Kimi')
    assert not p.evaluate('tracks.length')
    shot('home')
    p.locator('#call').click()
    state('listen')
    p.wait_for_timeout(920)
    shot('listening')
    state('play',45000)
    print('question',p.locator('#heard').inner_text(),flush=True)
    expect(p.locator('#heard')).to_contain_text('早餐')
    assert p.evaluate('tracks.every(t=>t.readyState==="ended")')
    p.wait_for_timeout(650)
    shot('speaking')
    print('answer',p.locator('#spokenReply').inner_text(),flush=True)
    expect(p.locator('.evidence').first).to_be_visible()
    assert p.evaluate('sourcesPlayed>=1')
    lengths=p.evaluate('levels.map(x=>x[1].length)')
    print('caption lengths',lengths,flush=True)
    assert len(set(lengths))>=4
    state('listen',35000)
    assert p.evaluate('tracks.length===2&&sourcesStopped===sourcesPlayed')
    p.locator('#confirm').check()
    state('check')
    p.locator('#draft').fill('再说一遍')
    p.locator('#submitVoice').click()
    state('play')
    p.locator('#speakNow').click()
    state('listen')
    assert p.evaluate('sourcesStopped===sourcesPlayed')
    state('check')
    p.locator('#draft').fill('Can I talk to the front desk?')
    p.locator('#submitVoice').click()
    expect(p.locator('#voice')).to_be_hidden()
    expect(p.locator('#flow')).to_contain_text('等待前台')
    p.locator('#transfer').click()
    expect(p.locator('#flow')).to_contain_text('消息已清除')
    p.locator('.read').first.click()
    expect(p.locator('.read').first).to_contain_text('停止')
    for _ in range(80):
        if p.evaluate('sourcesPlayed>sourcesStopped'):break
        p.wait_for_timeout(100)
    assert p.evaluate('sourcesPlayed>sourcesStopped')
    p.locator('.read').first.click()
    p.wait_for_timeout(200)
    assert p.evaluate('sourcesPlayed===sourcesStopped')
    p.locator('#reset').click()
    p.set_viewport_size({'width':390,'height':844})
    shot('mobile')
    p.locator('#call').click()
    state('listen')
    p.wait_for_timeout(1020)
    shot('mobile_voice')
    assert p.evaluate("""document.documentElement.scrollWidth<=innerWidth && document.querySelector('#voice').scrollWidth<=document.querySelector('#voice').clientWidth""")
    p.locator('#endCall').click()
    assert p.evaluate('tracks.every(t=>t.readyState==="ended")')
    assert not errors,errors
    print('PASS simulated microphone -> local ASR -> Kimi stream -> WAV playback -> listen again -> replay interrupt -> review -> front desk -> replay stop -> mobile exit',flush=True)
    browser.close()
