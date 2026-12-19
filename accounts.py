"""Local guest and staff identities. Secrets and account data stay outside the app tree."""
from contextlib import contextmanager
import argparse, getpass, hashlib, hmac, os, re, secrets, sqlite3, threading, time, unicodedata
from pathlib import Path

HOME = Path(os.environ.get('BAGONG_DATA_DIR') or
            Path(os.environ.get('LOCALAPPDATA', Path.home()))/'BagongHouse')
DB = HOME/'concierge-v4.sqlite3'
LIFETIME = {'staff':8*3600, 'guest':24*3600}
KDF='scrypt-v1'
AUTH_SLOTS=threading.BoundedSemaphore(3)
SCHEMA="""
CREATE TABLE IF NOT EXISTS users(
 id INTEGER PRIMARY KEY, role TEXT NOT NULL CHECK(role IN ('guest','staff')),
 username TEXT NOT NULL, uname TEXT NOT NULL, lang TEXT NOT NULL DEFAULT 'zh',
 alg TEXT NOT NULL, salt BLOB NOT NULL, digest BLOB NOT NULL, created INTEGER NOT NULL,
 UNIQUE(role,uname)
);
CREATE TABLE IF NOT EXISTS sessions(
 fingerprint BLOB PRIMARY KEY, uid INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 port INTEGER NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS session_user ON sessions(uid);
CREATE TABLE IF NOT EXISTS favorites(
 uid INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 topic TEXT NOT NULL, PRIMARY KEY(uid,topic)
);
CREATE TABLE IF NOT EXISTS setup(
 id INTEGER PRIMARY KEY CHECK(id=1), fingerprint BLOB NOT NULL, expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_attempts(
 role TEXT NOT NULL, who BLOB NOT NULL, ts INTEGER NOT NULL
);
"""

class Error(Exception):
    def __init__(self,code=400,reason='invalid'):
        self.code,self.reason=code,reason

@contextmanager
def connection(write=False):
    db=sqlite3.connect(DB,timeout=8,isolation_level=None)
    db.row_factory=sqlite3.Row
    try:
        db.execute('PRAGMA foreign_keys=ON')
        db.execute('BEGIN IMMEDIATE' if write else 'BEGIN')
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()

def init():
    HOME.mkdir(parents=True,exist_ok=True,mode=0o700)
    db=sqlite3.connect(DB,timeout=8)
    try:
        db.execute('PRAGMA journal_mode=WAL')
        db.executescript(SCHEMA)
        db.execute('DELETE FROM sessions WHERE expires<=?',(int(time.time()),))
        db.execute('DELETE FROM setup WHERE expires<=?',(int(time.time()),))
        db.commit()
    finally:
        db.close()
    if os.name!='nt':DB.chmod(0o600)

def digest(secret):
    return hashlib.sha256(secret.encode('utf8')).digest()

def password_hash(password,salt):
    # scrypt-v1: 32 MiB per hash. Use a fresh 128-bit salt for every password.
    return hashlib.scrypt(password.encode('utf8'),salt=salt,n=32768,r=8,p=3,
                          dklen=32,maxmem=64*1024*1024)

def new_password(s):
    if not isinstance(s,str) or not 8<=len(s)<=128 or not s.strip() or '\x00' in s:
        raise Error(400,'weak_password')
    salt=secrets.token_bytes(16)
    return (KDF,salt,password_hash(s,salt))

def valid_password(row,s):
    if not isinstance(s,str) or not 1<=len(s)<=128:return False
    # Do the same work for unknown accounts.
    result=password_hash(s,row['salt'] if row else bytes(16))
    return bool(row and row['alg']==KDF and hmac.compare_digest(result,row['digest']))

def normalize_name(s,role='guest'):
    if not isinstance(s,str):raise Error(400,'invalid_username')
    name=unicodedata.normalize('NFKC',s).strip()
    # Staff IDs may be numeric. Enrolment and later sign-ins use the same rule.
    if (not re.fullmatch(r'[A-Za-z0-9_\-\u4e00-\u9fff]{2,24}',name)
            or re.match(r'(?i)sk-',name)
            or not re.search(r'[A-Za-z0-9\u4e00-\u9fff]',name)):
        raise Error(400,'invalid_username')
    if role=='staff':
        if re.search(r'\d{11}',re.sub('[-_]','',name)):raise Error(400,'invalid_username')
    elif not re.search(r'[A-Za-z\u4e00-\u9fff]',name) or re.search(r'\d{6}',name):
        raise Error(400,'invalid_username')
    return name

def needs_setup(db):
    return not db.execute("SELECT 1 FROM users WHERE role='staff' LIMIT 1").fetchone()

def staff_online(port):
    """Whether a signed-in front-desk session is live on that desk port. Presence only, no identity."""
    with connection() as db:
        return db.execute("SELECT 1 FROM sessions s JOIN users u ON u.id=s.uid "
                          "WHERE u.role='staff' AND s.port=? AND s.expires>? LIMIT 1",
                          (port,int(time.time()))).fetchone() is not None

def setup_code():
    # Generated only by an explicit local command. Nothing serves this through HTTP.
    with connection(True) as db:
        if not needs_setup(db):raise Error(409,'setup_closed')
        code=secrets.token_hex(6).upper()
        db.execute('INSERT OR REPLACE INTO setup VALUES(1,?,?)',(digest(code),int(time.time())+600))
        return code

def identity(db,token,role,port,expected=None):
    if not token or not re.fullmatch(r'[\w-]{43}',token):return None
    row=db.execute("""SELECT u.id,u.username,u.role,u.lang
      FROM sessions s JOIN users u ON u.id=s.uid
      WHERE s.fingerprint=? AND s.port=? AND s.expires>? AND u.role=?""",
      (digest(token),port,int(time.time()),role)).fetchone()
    if not row:return None
    if expected is not None and str(row['id'])!=expected:raise Error(401,'unauthorized')
    user=dict(row)
    if role=='guest':
        user['favorites']=[r[0] for r in db.execute(
            'SELECT topic FROM favorites WHERE uid=? ORDER BY rowid DESC',(row['id'],))]
    return user

def require(db,*args):
    user=identity(db,*args)
    if not user:raise Error(401,'unauthorized')
    return user

def issue(db,uid,role,port,old):
    value=secrets.token_urlsafe(32)
    now=int(time.time())
    db.execute('DELETE FROM sessions WHERE expires<=? OR (port=? AND fingerprint=?)',
               (now,port,digest(old)))
    db.execute('INSERT INTO sessions VALUES(?,?,?,?)',
               (digest(value),uid,port,now+LIFETIME[role]))
    return value

def authenticate(path,data,old,role,port,expected):
    if path=='/auth/logout':
        with connection(True) as db:
            user=identity(db,old,role,port,expected)
            if user:db.execute('DELETE FROM sessions WHERE fingerprint=?',(digest(old),))
            return {'user':None,'needsSetup':role=='staff' and needs_setup(db)},''
    if (path=='/auth/register' and role!='guest') or (path=='/auth/setup' and role!='staff'):
        raise Error(403,'forbidden')
    if path not in ('/auth/setup','/auth/register','/auth/login','/auth/password'):
        raise Error(404,'not_found')
    if not AUTH_SLOTS.acquire(blocking=False):raise Error(429,'slow_down')
    try:
        return check(role,path,data,old,port,expected)
    finally:
        AUTH_SLOTS.release()

def check(role,path,data,old,port,expected):
    now=int(time.time())
    with connection(True) as db:
        if path=='/auth/password':
            user=require(db,old,role,port,expected)
            name=user['username']
        else:
            name=normalize_name(data.get('username'),role)
        uname=name.casefold()
        who=digest('setup' if path=='/auth/setup' else 'user:'+uname)
        db.execute('DELETE FROM auth_attempts WHERE ts<=?',(now-60,))
        total,peruser=db.execute('SELECT COUNT(*),COALESCE(SUM(who=?),0) FROM auth_attempts WHERE role=?',
                                 (who,role)).fetchone()
        if total>=25 or peruser>=6:raise Error(429,'slow_down')
        row=db.execute('SELECT * FROM users WHERE role=? AND uname=?',(role,uname)).fetchone()
        if path=='/auth/setup':
            if not needs_setup(db):raise Error(409,'setup_closed')
            record=db.execute('SELECT fingerprint FROM setup WHERE id=1 AND expires>?',(now,)).fetchone()
            code=data.get('code','')
            valid=bool(record and isinstance(code,str) and
                       hmac.compare_digest(record[0],digest(code.strip().upper())))
        elif path=='/auth/register':
            valid=not row
        else:
            valid=valid_password(row,data.get('password'))
        if not valid:
            db.execute('INSERT INTO auth_attempts VALUES(?,?,?)',(role,who,now))
            # Only the throttle counter is written on failure.
            db.commit()
            if path=='/auth/register':raise Error(409,'taken')
            raise Error(401,'credentials')
        if path in ('/auth/register','/auth/setup'):
            lang='en' if role=='guest' and data.get('lang')=='en' else 'zh'
            info=new_password(data.get('password'))
            uid=db.execute("""INSERT INTO users(role,username,uname,lang,alg,salt,digest,created)
                        VALUES(?,?,?,?,?,?,?,?)""",(role,name,uname,lang,*info,now)).lastrowid
            if role=='staff':db.execute('DELETE FROM setup')
        else:
            uid=row['id']
            if path=='/auth/password':
                info=new_password(data.get('newPassword'))
                db.execute('UPDATE users SET alg=?,salt=?,digest=? WHERE id=?',(*info,uid))
                db.execute('DELETE FROM sessions WHERE uid=?',(uid,))
        db.execute('DELETE FROM auth_attempts WHERE role=? AND who=?',(role,who))
        token=issue(db,uid,role,port,old)
        return {'user':require(db,token,role,port),'needsSetup':False},token

def profile(db,user,data,topics):
    if user['role']!='guest':raise Error(403,'forbidden')
    if set(data)=={'lang'} and data['lang'] in ('zh','en'):
        db.execute('UPDATE users SET lang=? WHERE id=?',(data['lang'],user['id']))
    elif set(data)=={'favorite'} and isinstance(data['favorite'],str) and data['favorite'] in topics:
        pair=(user['id'],data['favorite'])
        if not db.execute('DELETE FROM favorites WHERE uid=? AND topic=?',pair).rowcount:
            db.execute('INSERT INTO favorites VALUES(?,?)',pair)
    else:raise Error()

def reset_staff():
    first=getpass.getpass('新员工密码（8–128 位，不回显）: ')
    if first!=getpass.getpass('再次输入: '):raise SystemExit('两次输入不一致。')
    info=new_password(first)
    with connection(True) as db:
        row=db.execute("SELECT id,username FROM users WHERE role='staff'").fetchone()
        if not row:raise SystemExit('尚未开通前台。')
        db.execute('UPDATE users SET alg=?,salt=?,digest=? WHERE id=?',(*info,row[0]))
        db.execute('DELETE FROM sessions WHERE uid=?',(row[0],))
        db.execute("DELETE FROM auth_attempts WHERE role='staff'")
    print('已重置前台账号 '+row[1]+' 的密码，旧登录已失效。')

if __name__=='__main__':
    arg=argparse.ArgumentParser()
    group=arg.add_mutually_exclusive_group(required=True)
    group.add_argument('--setup-code',action='store_true')
    group.add_argument('--reset-staff',action='store_true')
    args=arg.parse_args()
    init()
    try:
        if args.setup_code:
            print('本机前台一次性激活码（10 分钟内有效，新码替代旧码）：'+setup_code())
            print('在前台页面填入激活码，设置自己的员工账号与密码。请勿转发。')
        else:reset_staff()
    except Error as e:
        print('已设置前台账号，请直接登录。忘记密码可在本机运行 python accounts.py --reset-staff。'
              if e.reason=='setup_closed' else '密码须为 8–128 位。')
