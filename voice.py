"""Loopback-only speech bridge. One warm model process, no audio files or logs."""
import atexit, base64, json, os, subprocess, threading
from pathlib import Path

HOME=Path(os.getenv("BAGONG_JARVIS_HOME",r"D:\Jarvis"))
PY=HOME/'venv/Scripts/python.exe'
SCRIPT=Path(__file__).with_name("voice_worker.py")
lock=threading.Lock()
worker=None
info={'ok':False,'state':'loading' if PY.is_file() else 'unavailable'}

def status():
    return dict(info)

def shutdown():
    global worker
    p,worker=worker,None
    if p:
        try:
            p.stdin.close()
            p.wait(timeout=1)
        except (OSError,subprocess.TimeoutExpired):
            p.kill()
            p.wait()
        p.stdout.close()
atexit.register(shutdown)

def start():
    global worker
    # Do not pass any API keys, app settings or Python overrides to the voice runtime.
    allow={'PATH','SYSTEMROOT','WINDIR','TEMP','TMP','PROGRAMDATA','LOCALAPPDATA','APPDATA',
           'USERPROFILE','PROGRAMFILES','PROGRAMFILES(X86)','COMSPEC','PATHEXT','SYSTEMDRIVE',
           'PROCESSOR_ARCHITECTURE','NUMBER_OF_PROCESSORS','HOMEDRIVE','HOMEPATH'}
    env={k:v for k,v in os.environ.items() if k.upper() in allow}
    env['BAGONG_JARVIS_HOME']=str(HOME)
    if os.getenv('BAGONG_EN_VOICE')=='system':env['BAGONG_EN_VOICE']='system'
    worker=subprocess.Popen([str(PY),'-B','-u','-X','utf8',str(SCRIPT)],env=env,
        stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,
        creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))

def exchange(obj,deadline):
    p=worker
    watchdog=threading.Timer(deadline, p.kill)
    watchdog.daemon=True
    watchdog.start()
    try:
        p.stdin.write(json.dumps(obj,ensure_ascii=False).encode('utf-8')+b'\n')
        p.stdin.flush()
        line=p.stdout.readline(12582912)
        if not line.endswith(b'\n'):raise ValueError()
        value=json.loads(line)
        if not isinstance(value,dict):raise ValueError()
        return value
    finally:
        watchdog.cancel()

def call(op,**payload):
    global info
    if not PY.is_file() or not SCRIPT.is_file():
        info={'ok':False,'state':'unavailable'}
        return info
    if not lock.acquire(timeout=12):return {'ok':False,'state':'busy'}
    try:
        if worker is None or worker.poll() is not None:
            shutdown()
            start()
            ready=exchange({'op':'probe'},45)
            if not ready.get('ok'):raise ValueError()
            info={k:ready.get(k) for k in ('ok','asr','en','zh')}
            info['state']='ready'
        if op=='probe':return status()
        return exchange(dict(payload,op=op),28)
    except (ValueError,OSError,subprocess.SubprocessError):
        shutdown()
        info={'ok':False,'state':'unavailable'}
        return info
    finally:lock.release()

def warm():
    threading.Thread(target=call,args=('probe',),daemon=True).start()

def recognize(pcm):
    result=call('asr',audio=base64.b64encode(pcm).decode('ascii'))
    return result.get('text') if result.get('ok') else None

def speak(text,lang):
    result=call('tts',text=text,lang=lang)
    if not result.get('ok'):return None
    data=base64.b64decode(result['audio'],validate=True)
    return data if data.startswith(b'RIFF') and data[8:12]==b'WAVE' else None
