"""Two loopback-only views. Markyin for guest Q&A, localhost-only human chat and staff console."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import argparse,json,re,secrets,threading,time,webbrowser,urllib.request
from http.cookies import SimpleCookie, CookieError
import sqlite3
import accounts, operations
import engine,kimi,service,voice

STAFF_ACTIONS=('/queue','/assist','/accept','/end','/say','/read')
TOUR=('history','architecture','brickwork','restoration','tea_gallery')
def refresh_guide():
    # Each port pair can run in a separate process but shares a single local store.
    with accounts.connection() as db:
        operations.reload_cards(db)

def init_data():
    accounts.init()
    with accounts.connection(True) as db:operations.init(db)
    refresh_guide()

WEB=engine.ROOT/'web'
store={}
mutex=threading.Lock()
speech_slots=threading.BoundedSemaphore(4)
capacity=threading.BoundedSemaphore(3)
seq=0
TTL=1800
class Error(Exception):
    def __init__(self,code=400,reason='invalid'):
        self.code=code
        self.reason=reason

def clean(data,limit=300):
    text=data.get('text','')
    if not isinstance(text,str): raise Error()
    stripped=text.strip()
    if not stripped: raise Error(400,'empty')
    if len(stripped)>limit: raise Error(400,'too_long')
    if engine.sensitive(text) or kimi.block(text): raise Error(422,'blocked')
    return stripped

def narration(data):
    text=data.get('text')
    if not isinstance(text,str) or not 1<=len(text.strip())<=350:raise Error()
    # Source cards can contain numeric ranges and dates, not personal phone numbers.
    field='answerEn' if data.get('lang')=='en' else 'answerZh'
    if not any(text in c[field] for c in engine.CARDS.values()):
        check=re.sub(r'\b(?:[01]?\d|2[0-3]):[0-5]\d(?!\d)','time',text)
        check=re.sub(r'(?:19|20)\d\d\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日','日期',check)
        clean({'text':check},350)
    if field=='answerZh':
        def clock(m):return str(int(m[1]))+'点'+(str(int(m[2]))+'分' if int(m[2]) else '')
        text=re.sub(r'(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)',clock,text)
        text=re.sub(r'(?<=[点分])\s*[-–—~]\s*(?=\d+点)','到',text)
    return text.strip()

def staff_narration(data):
    """Front-desk read-aloud: staff text, still refused when it carries private details or keys."""
    text=data.get('text')
    if not isinstance(text,str) or not 1<=len(text.strip())<=350:raise Error()
    clean({'text':text},350)
    return text.strip()

def tickets(route,data,desk):
    global seq
    now=time.time()
    with mutex:
        for k in list(store):
            if now-store[k]['updated']>TTL: del store[k]
        if route=='/queue' and desk:
            return {'requests':[{**obj,'code':k} for k,obj in reversed(list(store.items()))]}
        if route=='/join' and not desk:
            if len(store)>=60: raise Error(429)
            topic=data.get('topic','')
            if not isinstance(topic,str) or topic not in engine.CARDS: topic=''
            seq+=1
            code=secrets.token_urlsafe(24)
            store[code]={'topicId':topic,'created':now,'number':'B%03d'%seq,'topic':engine.CARDS[topic]['zh'] if topic else '其他咨询',
                         'language':'EN' if data.get('lang')=='en' else '中文',
                         'status':'waiting','messages':[],'updated':now}
            return {**store[code],'code':code}
        code=data.get('code')
        if not isinstance(code,str) or code not in store: raise Error(404,'expired')
        t=store[code]
        if route=='/read':return dict(t)
        if route=='/end':
            del store[code]
            return {'closed':True}
        if route=='/accept' and desk: t['status']='active'
        elif route=='/say':
            if len(t['messages'])>=100: raise Error(429)
            message=clean(data)
            if desk: t['status']='active'
            t['messages'].append({'desk':desk,'message':message,'time':now})
        else: raise Error(404)
        t['updated']=now
        return dict(t)

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def reply(self,value,code=200,mime='application/json',cookie=None):
        if not isinstance(value,bytes):
            value=json.dumps(value,ensure_ascii=False).encode()
        self.send_response(code)
        if cookie is not None:
            age=accounts.LIFETIME[self.role] if cookie else 0
            self.send_header('Set-Cookie',f'{self.cookie_name}={cookie}; Path=/; Max-Age={age}; HttpOnly; SameSite=Strict')
        self.send_header('Content-Type',mime if mime.startswith('audio/') else mime+'; charset=utf-8')
        self.send_header('Permissions-Policy','microphone=(self)')
        self.send_header('Content-Length',str(len(value)))
        self.send_header('Cache-Control','no-store')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Security-Policy',"default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        self.end_headers()
        try:self.wfile.write(value)
        except (BrokenPipeError,ConnectionResetError,ConnectionAbortedError):pass
    def allowed(self):
        host=self.headers.get('Host','')
        return host in (f'127.0.0.1:{self.server.server_port}',f'localhost:{self.server.server_port}') and self.headers.get('Origin','http://'+host)=='http://'+host
    @property
    def role(self):return 'staff' if self.server.desk else 'guest'
    @property
    def cookie_name(self):return f'bagong_{self.role}_{self.server.server_port}'
    def credentials(self):
        jar=SimpleCookie()
        try:jar.load(self.headers.get('Cookie',''))
        except CookieError:pass
        entry=jar.get(self.cookie_name)
        token=entry.value if entry and re.fullmatch('[a-zA-Z0-9_-]{43}',entry.value) else ''
        return token,self.role,self.server.server_port,self.headers.get('X-Account')
    def require_user(self):
        with accounts.connection() as db:return accounts.require(db,*self.credentials())
    def session(self):
        with accounts.connection() as db:
            user=accounts.identity(db,*self.credentials())
            setup=self.server.desk and accounts.needs_setup(db)
        return self.reply({'user':user,'needsSetup':setup})
    def business(self,path,data):
        with accounts.connection(write=path!='/orders') as db:
            auth=self.credentials()
            user=accounts.require(db,*auth)
            if path=='/profile':
                accounts.profile(db,user,data,engine.CARDS)
                result={'user':accounts.require(db,*auth),'needsSetup':False}
            else:result=operations.handle(db,path,data,user)
        if path=='/knowledge':refresh_guide()
        self.reply(result)
    def do_GET(self):
        try:return self.get_resource()
        except (Error,accounts.Error,operations.Error) as e:self.reply({'error':e.reason},e.code)
        except sqlite3.Error:self.reply({'error':'storage'},503)
    def get_resource(self):
        if not self.allowed():return self.reply({},403)
        name=self.path.split('?')[0]
        if name=='/session':return self.session()
        if name=='/orders':return self.business(name,{})
        if self.server.desk and name in ('/topics','/status'):self.require_user()
        if name=='/tour' and not self.server.desk:
            return self.reply([service.public(engine.CARDS[k]) for k in TOUR])
        if name=='/topics':refresh_guide()
        if name=='/status':
            out=service.status(self.server.desk)
            # Presence only: lets the guest page offer voice chat once the desk is signed in.
            if not self.server.desk:out['deskReady']=accounts.staff_online(self.server.server_port+1)
            return self.reply(out)
        if name=='/topics' and self.server.desk:return self.reply([dict(service.public(c),keywords=c["queries"]+engine.aliases.get(c["id"],[])) for c in engine.CARDS.values()])
        if name=='/topics' and not self.server.desk:
            return self.reply([{p:v[p] for p in ('id','category','zh','en')} for v in engine.CARDS.values()])
        if name=='/': name='/desk.html' if self.server.desk else '/index.html'
        shared=('/logo.svg','/orb.js','/style.css','/theme.js')
        specific=('/desk.css','/desk.js','/desk.html','/staff.css','/staff.js','/deskvoice.js','/mic.js','/recorder.js','/voice.js') if self.server.desk else (
            '/account.js','/account.css','/tour.css','/tour.js','/house.svg','/main.js','/index.html','/mic.js','/recorder.js','/voice.js','/voice.css')
        if name in shared+specific:
            f=WEB/name[1:]
            if f.is_file():return self.reply(f.read_bytes(),200,{'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml'}[f.suffix])
        self.reply({},404)
    def stream(self,text,previous,lang):
        # HTTP/1.0 close-delimited NDJSON. Every complete event is separately flushed.
        self.send_response(200)
        self.send_header('Content-Type','application/x-ndjson; charset=utf-8')
        self.send_header('Cache-Control','no-store, no-transform')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Connection','close')
        self.end_headers()
        self.close_connection=True
        def emit(**event):
            try:
                self.wfile.write(json.dumps(event,ensure_ascii=False).encode()+b'\n')
                self.wfile.flush()
            except OSError:raise kimi.Disconnected() from None
        try:
            def notify(piece,language):emit(type='delta',text=piece,lang=language)
            out=service.assistant(text,previous,lang,on_delta=notify)
            emit(type='done',reply=out)
        except kimi.Disconnected:pass

    def speech(self,n):
        if self.headers.get_content_type()!='application/octet-stream':raise Error(415)
        if not 3200<=n<=640000 or n%2:raise Error(413)
        if not speech_slots.acquire(blocking=False):raise Error(429)
        try:
            pcm=self.rfile.read(n)
            if len(pcm)!=n:raise Error(400)
            text=voice.recognize(pcm)
            if text is None:raise Error(503,'speech')
            if not text.strip():raise Error(422,'silent')
            return self.reply({'text':engine.normalize_heard(clean({'text':text}))})
        finally:speech_slots.release()

    def do_POST(self):
        try:
            if not self.allowed() or self.headers.get('Sec-Fetch-Site','same-origin') not in ('same-origin','none'):
                raise Error(403)
            if self.headers.get('Transfer-Encoding') or len(self.headers.get_all('Content-Length',[]))!=1:raise Error()
            if self.server.desk and self.path in STAFF_ACTIONS:self.require_user()
            n=int(self.headers.get('Content-Length','0'))
            if self.path=='/asr':
                if self.server.desk:self.require_user()
                return self.speech(n)
            if self.headers.get_content_type()!='application/json':raise Error(403)
            if not 0<n<4096: raise Error(413)
            data=json.loads(self.rfile.read(n))
            if not isinstance(data,dict):raise Error()
            if self.path.startswith('/auth/'):
                obj,token=accounts.authenticate(self.path,data,*self.credentials())
                return self.reply(obj,cookie=token)
            if self.path in ('/profile','/knowledge') or self.path.startswith('/orders/'):
                return self.business(self.path,data)
            if self.path in ('/ask','/preview','/stream','/assist','/tts'):refresh_guide()
            if self.path=='/tts':
                if self.server.desk:
                    self.require_user()
                    text=staff_narration(data)
                else:
                    text=narration(data)
                if not speech_slots.acquire(blocking=False):raise Error(429)
                try:audio=voice.speak(text,'en' if data.get('lang')=='en' else 'zh')
                finally:speech_slots.release()
                if not audio:raise Error(503,'speech')
                return self.reply(audio,200,'audio/wav')
            if self.path=='/assist' and self.server.desk:
                sess=tickets('/read',data,True)
                topic=data.get('topic') or sess['topicId']
                if not isinstance(topic,str) or topic not in engine.CARDS:topic=''
                if not capacity.acquire(blocking=False):raise Error(429)
                try:out=service.draft(topic, 'en' if sess['language']=='EN' else 'zh')
                finally:capacity.release()
            elif self.path=='/ask' and self.server.desk:
                # Front-desk chat with the same assistant guests get. Staff session required.
                self.require_user()
                text=clean(data)
                if not capacity.acquire(blocking=False):raise Error(429)
                try:
                    prev=data.get('previous')
                    out=service.assistant(text,prev if isinstance(prev,str) else '','en' if data.get('lang')=='en' else 'zh')
                finally:capacity.release()
            elif self.path in ('/ask','/preview','/stream') and not self.server.desk:
                text=clean(data)
                if not capacity.acquire(blocking=False):raise Error(429)
                try:
                    prev=data.get('previous')
                    prev=prev if isinstance(prev,str) else ''
                    lang='en' if data.get('lang')=='en' else 'zh'
                    if self.path=='/stream':return self.stream(text,prev,lang)
                    out=service.assistant(text,prev,lang,self.path=='/preview')
                finally:capacity.release()
            else: out=tickets(self.path,data,self.server.desk)
            self.reply(out)
        except sqlite3.Error:self.reply({'error':'storage'},503)
        except (Error,accounts.Error,operations.Error) as e: self.reply({'error':e.reason},e.code)
        except (TypeError,ValueError,UnicodeError,RecursionError): self.reply({'error':'invalid'},400)

def run():
    parser=argparse.ArgumentParser()
    parser.add_argument('--port',type=int,default=8832)
    parser.add_argument('--no-ai',action='store_true')
    parser.add_argument('--local',action='store_true',help='disable all calls to the cloud model')
    parser.add_argument('--open',action='store_true')
    args=parser.parse_args()
    kimi.enabled=not (args.local or args.no_ai)
    base='http://127.0.0.1:'
    guest,desk=base+str(args.port)+'/',base+str(args.port+1)+'/'
    if args.open:
        try:
            op=urllib.request.build_opener(urllib.request.ProxyHandler({}))
            with op.open(guest+'status',timeout=.5) as f:
                if json.load(f).get('app')=='bagong32':
                    webbrowser.open(desk);webbrowser.open(guest)
                    return
        except (OSError,ValueError): pass
    with ThreadingHTTPServer(('127.0.0.1',args.port),Handler) as g, ThreadingHTTPServer(('127.0.0.1',args.port+1),Handler) as d:
        g.desk=False;d.desk=True
        init_data()
        voice.warm()
        if not args.no_ai: engine.start()
        print('Guest:',guest,'Desk:',desk,'Model:',service.status(False)['model'],'Local backup:',engine.online(),flush=True)
        threading.Thread(target=d.serve_forever,daemon=True).start()
        if args.open:
            webbrowser.open(desk);webbrowser.open(guest)
        try:g.serve_forever()
        except KeyboardInterrupt:pass
        finally:d.shutdown();engine.stop();voice.shutdown()

if __name__=='__main__':run()
