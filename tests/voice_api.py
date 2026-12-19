"""Contract + loopback checks. Uses one real model question; no microphone."""
import io, json, sys, urllib.request as u, urllib.error as e, wave,time,subprocess
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import service
port=int(sys.argv[1]) if len(sys.argv)>1 else 8832
def post(path,payload,*,desk=False,origin=None,code=200):
    mime='application/octet-stream' if isinstance(payload,bytes) else 'application/json'
    if not isinstance(payload,bytes):payload=json.dumps(payload).encode()
    headers={'Content-Type':mime}
    if origin:headers['Origin']=origin
    req=u.Request('http://127.0.0.1:'+str(port+int(desk))+path,payload,headers)
    try:res=u.urlopen(req,timeout=48)
    except e.HTTPError as err:res=err
    assert res.status==code,(path,res.status)
    return res
def tts(lang,text):
    with post('/tts',{'text':text,'lang':lang}) as resp:
        assert resp.headers.get_content_type()=='audio/wav'
        data=resp.read()
    with wave.open(io.BytesIO(data)) as w:
        assert w.getframerate()==24000 and w.getnchannels()==1 and w.getnframes()>4000
    return data
for utterance in ('我的电话是幺二三四五六七','My number is one two three four five six seven','我住在三零二','room one two three'):
    with post('/stream',{'text':utterance},code=422) as res:assert json.load(res)['error']=='blocked'
for q,k in [('那最晚几点取？','luggage'),('How late can I pick it up?','luggage'),('八公房子在哪儿','address'),('Where is Ba Gong House?','address'),('早餐几点开始？','breakfast')]:
    assert service.lookup(q,'luggage')['cards'][0]['id']==k,q
post('/asr',b'0'*640002,code=413).close()
post('/asr',bytes(32000),code=422).close()
post('/asr',bytes(32000),origin='https://invalid.example',code=403).close()
# Desk voice exists but is staff-only: unsigned desk calls are refused, guest-only routes stay closed.
post('/tts',{'text':'Test'},desk=True,code=401).close()
post('/asr',bytes(32000),desk=True,code=401).close()
post('/stream',{'text':'Test'},desk=True,code=404).close()
print('PASS privacy, previous topic, homophones, silence, size, origin and desk isolation')
for lang,q in [('zh','早餐几点开始？'),('en','What time is breakfast?')]:
    wav=tts(lang,q)
    pcm=subprocess.run(['ffmpeg','-v','error','-i','pipe:0','-ar','16000','-f','s16le','pipe:1'],input=wav,capture_output=True,check=True).stdout
    with post('/asr',pcm) as res:heard=json.load(res)['text']
    print(lang,heard,flush=True)
    assert ('早餐' in heard if lang=='zh' else 'breakfast' in heard.lower()),heard
start=time.monotonic()
pieces=[]
def ms():return round((time.monotonic()-start)*1000)
with post('/stream',{'text':'What time does breakfast end? Can I leave my suitcase after checkout?','lang':'en'}) as res:
    assert res.headers.get_content_type()=='application/x-ndjson'
    for line in res:
        obj=json.loads(line)
        if obj['type']=='delta':pieces.append((ms(),obj['text']))
        elif obj['type']=='done':reply=obj['reply'];end=ms()
assert reply['provider']=='kimi-k3.1-pro' and len(pieces)>1 and pieces[0][0]<end
assert ''.join(x[1] for x in pieces).strip()==reply['answer']
assert {'breakfast','luggage'}<={c['id'] for c in reply['cards']}
print('model=%s deltas=%s first_ms=%s done_ms=%s'%(reply['provider'],len(pieces),pieces[0][0],end))
print(reply['answer'])
assert tts('en',reply['answer'][:330])
print('PASS bilingual synthesized speech, local recognition, real SSE -> NDJSON, English audio')
