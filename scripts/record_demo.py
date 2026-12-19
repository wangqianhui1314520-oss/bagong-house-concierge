"""录制最新演示视频：前台语音对话（贾维斯语音模型）+ 住客麦克风 + 转人工。

用法：
    python -B -X utf8 scripts/record_demo.py [输出.mp4]

做三件事：
1. 用临时数据目录在 8932/8933 另起一套服务（不影响正在跑的 8832/8833），走一次性激活码开通前台账号；
2. 用本机贾维斯语音把一句住客提问合成成假麦克风输入，真实走完「识别 → 回答 → 播报」；
3. Playwright 录屏（1920×1080），同时把每次 /tts 返回的音频按时间戳存下来，最后用 ffmpeg 合成带声音的 MP4。
"""
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / 'docs' / 'demo.mp4'
WORK = Path(os.environ.get('BAGONG_REC_DIR') or (Path(os.environ.get('TEMP', '.')) / 'bagong-record'))
PORT = 8932
DESK = PORT + 1
PY = sys.executable
STAFF = ('前台01', 'Demo123456')
QUESTION = '退房后可以寄存行李吗？'
SIZE = {'width': 1920, 'height': 1080}


def run(args, **kw):
    return subprocess.run(args, capture_output=True, text=True, **kw)


def wait_status(timeout=90):
    end = time.time() + timeout
    while time.time() < end:
        try:
            with urllib.request.urlopen(f'http://127.0.0.1:{PORT}/status', timeout=3) as f:
                if json.load(f).get('app') == 'bagong32':
                    return
        except Exception:
            time.sleep(0.5)
    raise SystemExit('录制用服务没有起来')


def wait_voice(timeout=150):
    """等本机贾维斯语音模型加载完（首次启动要十几秒）。"""
    end = time.time() + timeout
    while time.time() < end:
        try:
            with urllib.request.urlopen(f'http://127.0.0.1:{PORT}/status', timeout=5) as f:
                if (json.load(f).get('voice') or {}).get('state') == 'ready':
                    return
        except Exception:
            pass
        time.sleep(1)
    raise SystemExit('语音模型没有就绪')


def post(url, payload):
    req = urllib.request.Request(url, json.dumps(payload).encode(), {'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=90) as f:
        return json.load(f)


def wav_seconds(path):
    with wave.open(str(path)) as w:
        return w.getnframes() / float(w.getframerate())


def record(name, steps, extra_clips=()):
    """打开一个带录屏的页面，执行 steps，返回 (视频文件, [{file, t}])。"""
    from playwright.sync_api import sync_playwright
    clips = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True, args=[
            '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
            f'--use-file-for-fake-audio-capture={WORK / "fake_mic.wav"}',
            '--autoplay-policy=no-user-gesture-required'])
        ctx = browser.new_context(viewport=SIZE, record_video_dir=str(WORK / 'video'),
                                  record_video_size=SIZE)
        page = ctx.new_page()
        video = page.video
        t0 = time.time()

        def on_response(resp):
            if '/tts' in resp.url and resp.status == 200:
                try:
                    body = resp.body()
                except Exception:
                    return
                f = WORK / f'{name}-tts-{len(clips):02d}.wav'
                f.write_bytes(body)
                clips.append({'file': f, 't': time.time() - t0})

        page.on('response', on_response)
        for marker in extra_clips:
            clips.append(marker)  # 由 steps 里记录的时间点补进来
        steps(page, t0, clips)
        page.wait_for_timeout(1200)
        ctx.close()
        browser.close()
        return Path(video.path()), clips


def slow_type(page, selector, text, delay=110):
    """像真人一样逐字敲，方便录屏里看清输入过程。"""
    box = page.locator(selector)
    try:
        box.press_sequentially(text, delay=delay)
    except AttributeError:
        page.type(selector, text, delay=delay)


def wait_text(page, selector, min_len=1, timeout=45):
    """页面有 CSP，不能用 wait_for_function（它要 eval），改成轮询文本。"""
    end = time.time() + timeout
    while time.time() < end:
        try:
            if len(page.locator(selector).inner_text().strip()) >= min_len:
                return
        except Exception:
            pass
        page.wait_for_timeout(300)
    raise TimeoutError(f'{selector} 一直没有内容')


def wait_value(page, selector, timeout=30):
    end = time.time() + timeout
    while time.time() < end:
        try:
            if page.locator(selector).input_value().strip():
                return
        except Exception:
            pass
        page.wait_for_timeout(300)
    raise TimeoutError(f'{selector} 一直没有值')


def login(page):
    page.goto(f'http://127.0.0.1:{DESK}/')
    page.wait_for_selector('#staffForm:not([hidden])', timeout=20000)
    page.fill('#staffName', STAFF[0])
    page.fill('#staffPassword', STAFF[1])
    page.click('#signIn')
    page.wait_for_selector('#desk:not([hidden])', timeout=20000)


def steps_desk_idle(page, t0, clips):
    login(page)
    page.wait_for_selector('#idle:not([hidden])', timeout=15000)
    page.wait_for_timeout(1500)
    page.click('#idleEntry')
    slow_type(page, '#idleEntry', '早餐几点开始？')
    page.wait_for_timeout(500)
    page.click('#idleAsk button[type="submit"]')
    wait_text(page, '#idleReply')
    page.wait_for_timeout(14000)


def steps_guest(page, t0, clips):
    page.goto(f'http://127.0.0.1:{PORT}/')
    page.wait_for_selector('#voiceCta:not([hidden])', timeout=20000)  # 前台在线后出现
    page.wait_for_timeout(1200)
    page.click('#heroMic')         # 顶部麦克风 → 语音对话（首屏才有，所以先做这一步）
    page.wait_for_selector('#voice[open]', timeout=15000)
    page.wait_for_timeout(600)
    clips.append({'file': WORK / 'fake_mic.wav', 't': time.time() - t0})
    wait_text(page, '#spokenReply', 10, timeout=60)
    page.wait_for_timeout(11000)
    page.click('#hangup')
    page.wait_for_timeout(1000)
    page.click('#entry')
    slow_type(page, '#entry', '早餐几点结束？')
    page.click('#send')
    page.wait_for_selector('.read', timeout=45000)
    page.wait_for_timeout(800)
    page.locator('.read').last.click()   # 朗读这条文字回答
    page.wait_for_timeout(9000)
    page.click('#transfer')        # 转前台
    page.wait_for_timeout(3000)


def steps_desk_ticket(page, t0, clips):
    login(page)
    page.wait_for_selector('#tickets .ticket', timeout=20000)
    page.wait_for_timeout(1200)
    page.click('#tickets .ticket')
    page.wait_for_timeout(900)
    page.click('#accept')          # 接入
    page.wait_for_timeout(1500)
    page.click('#generate')        # AI 拟答
    wait_value(page, '#entry')
    page.wait_for_timeout(1200)
    page.click('#speak')           # 朗读草稿
    page.wait_for_timeout(9000)
    page.click('#send')            # 发送
    page.wait_for_timeout(3000)


def build(parts, out):
    """parts: [(视频, [{file, t}])] → 先拼接视频，再按时间点铺一条音轨。"""
    lst = WORK / 'concat.txt'
    lst.write_text(''.join(f"file '{v.as_posix()}'\n" for v, _ in parts), encoding='utf-8')
    silent = WORK / 'video-only.mp4'
    run(['ffmpeg', '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', str(lst),
         '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '30', str(silent)], check=True)

    inputs, filters, labels, offset = ['-i', str(silent)], [], [], 0.0
    index = 1
    for video, clips in parts:
        # 同一段里：接口返回时间不早于上一段播完的时间
        starts, cursor = [], 0.0
        for c in sorted(clips, key=lambda x: x['t']):
            start = max(c['t'], cursor)
            try:
                dur = wav_seconds(c['file'])
            except Exception:
                continue
            starts.append((c['file'], start))
            cursor = start + dur
        for f, start in starts:
            inputs += ['-i', str(f)]
            filters.append(f'[{index}:a]aresample=48000,adelay={int((offset + start) * 1000)}:all=1[a{index}]')
            labels.append(f'[a{index}]')
            index += 1
        offset += video_duration(video)
    if not labels:
        shutil.copy(silent, out)
        return
    filters.append(''.join(labels) + f'amix=inputs={len(labels)}:normalize=0:dropout_transition=0[aout]')
    total = offset
    out.parent.mkdir(parents=True, exist_ok=True)
    run(['ffmpeg', '-y', '-v', 'error', *inputs, '-filter_complex', ';'.join(filters),
         '-map', '0:v', '-map', '[aout]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k',
         '-t', f'{total:.3f}', str(out)], check=True)


def video_duration(path):
    r = run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(path)])
    try:
        return float(r.stdout.strip())
    except ValueError:
        return 0.0


def main():
    if WORK.exists():
        shutil.rmtree(WORK, ignore_errors=True)
    (WORK / 'video').mkdir(parents=True, exist_ok=True)
    env = dict(os.environ, BAGONG_DATA_DIR=str(WORK / 'data'))
    server = subprocess.Popen([PY, '-B', '-X', 'utf8', 'server.py', '--port', str(PORT), '--local'],
                              cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        wait_status()
        wait_voice()
        code = run([PY, '-B', '-X', 'utf8', 'accounts.py', '--setup-code'], cwd=ROOT, env=env).stdout
        code = code.splitlines()[0].split('：')[-1].strip().split()[0]
        post(f'http://127.0.0.1:{DESK}/auth/setup', {'username': STAFF[0], 'password': STAFF[1], 'code': code})

        # 住客“开口”的那段声音：用贾维斯合成，再转成 16 kHz 单声道并留 2 秒静音
        q24 = WORK / 'q24.wav'
        req = urllib.request.Request(f'http://127.0.0.1:{PORT}/tts',
                                     json.dumps({'text': QUESTION, 'lang': 'zh'}).encode(),
                                     {'Content-Type': 'application/json'})
        for attempt in range(4):
            try:
                q24.write_bytes(urllib.request.urlopen(req, timeout=90).read())
                break
            except Exception:
                if attempt == 3:
                    raise
                time.sleep(3)
        run(['ffmpeg', '-y', '-v', 'error', '-i', str(q24), '-ar', '16000', '-ac', '1',
             '-c:a', 'pcm_s16le', '-af', 'apad=pad_dur=2', str(WORK / 'fake_mic.wav')], check=True)

        parts = []
        for name, steps in (('desk-idle', steps_desk_idle), ('guest', steps_guest), ('desk-ticket', steps_desk_ticket)):
            print('录制', name, flush=True)
            parts.append(record(name, steps))
        build(parts, OUT)
        print('完成：', OUT, f'{OUT.stat().st_size / 1e6:.1f} MB', flush=True)
    finally:
        server.terminate()
        try:
            server.wait(timeout=10)
        except Exception:
            server.kill()


if __name__ == '__main__':
    main()
