"""Guest service orders and staff FAQ edits. Caller owns the SQLite transaction."""
import re
import threading
import time
import unicodedata
from collections import Counter

import engine
import kimi


class Error(Exception):
    def __init__(self, code=400, reason='invalid'):
        super().__init__(reason)
        self.code, self.reason = code, reason


def init(db):
    # Individual statements: executescript() would commit the caller's transaction.
    db.execute("""CREATE TABLE IF NOT EXISTS service_orders (
        id INTEGER PRIMARY KEY, owner INTEGER NOT NULL, nonce TEXT NOT NULL,
        kind TEXT NOT NULL, qty INTEGER NOT NULL CHECK(qty BETWEEN 1 AND 5),
        status TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL,
        rating INTEGER CHECK(rating IS NULL OR (rating BETWEEN 1 AND 5 AND status='done')),
        UNIQUE(owner,nonce))""")
    db.execute("""CREATE TABLE IF NOT EXISTS order_events (
        id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES service_orders(id),
        status TEXT NOT NULL, time INTEGER NOT NULL, UNIQUE(order_id,status))""")
    db.execute("""CREATE TABLE IF NOT EXISTS knowledge_edits (
        id TEXT PRIMARY KEY, revision INTEGER NOT NULL,
        zh TEXT, en TEXT, CHECK((zh IS NULL) = (en IS NULL)))""")


_LIMIT = dict(towel=5, water=5, pillow=5, cleaning=1, repair=1, late_checkout=1)
_NEXT = dict(pending='accepted', accepted='working', working='done')


def _integer(value, low=1, high=2**63-1):
    if type(value) is not int or not low <= value <= high:
        raise Error()
    return value


def _orders(db, user, order_id=None):
    where, params = [], []
    if user['role'] == 'guest':
        where.append('o.owner=?')
        params.append(user['id'])
    if order_id is not None:
        where.append('o.id=?')
        params.append(order_id)
    sql = """SELECT o.id,o.kind,o.qty,o.status,o.created,o.updated,o.rating,
                    e.status AS event,e.time
             FROM service_orders o JOIN order_events e ON o.id=e.order_id"""
    if where:
        sql += ' WHERE ' + ' AND '.join(where)
    # Multiple transitions can occur in the same second.
    rows = db.execute(sql + ' ORDER BY o.id DESC,e.id', params)
    orders = {}
    for row in rows:
        key = row['id']
        if key not in orders:
            item = {k: row[k] for k in ('id','kind','qty','status','created','updated','rating')}
            orders[key] = dict(item, number=f'S{key:04d}', events=[])
        orders[key]['events'].append(dict(status=row['event'], time=row['time']))
    if order_id is not None:
        if order_id not in orders:
            raise Error(404, 'not_found')
        return {'order': orders[order_id]}
    counts = Counter(o['status'] for o in orders.values())
    ratings = [o['rating'] for o in orders.values() if o['rating'] is not None]
    stats = dict(total=len(orders), pending=counts['pending'], done=counts['done'],
                 active=counts['accepted'] + counts['working'], cancelled=counts['cancelled'],
                 rated=len(ratings), avgRating=round(sum(ratings)/len(ratings), 2) if ratings else None)
    return dict(orders=list(orders.values()), stats=stats)


def _new(db, user, data):
    kind, nonce = data.get('kind'), data.get('nonce')
    if not isinstance(kind, str) or kind not in _LIMIT:
        raise Error()
    if not isinstance(nonce, str) or not re.fullmatch('[A-Za-z0-9_-]{8,64}', nonce):
        raise Error()
    qty = _integer(data.get('qty'), high=_LIMIT[kind])
    now = int(time.time())
    inserted = db.execute("""INSERT INTO service_orders(owner,nonce,kind,qty,status,created,updated)
        VALUES(?,?,?,?,'pending',?,?) ON CONFLICT(owner,nonce) DO NOTHING""",
        (user['id'], nonce, kind, qty, now, now))
    if inserted.rowcount:
        key = inserted.lastrowid
        db.execute("INSERT INTO order_events(order_id,status,time) VALUES(?,'pending',?)", (key, now))
    else:
        row = db.execute('SELECT id,kind,qty FROM service_orders WHERE owner=? AND nonce=?',
                         (user['id'], nonce)).fetchone()
        if (row['kind'], row['qty']) != (kind, qty):
            raise Error(409, 'conflict')
        key = row['id']
    return _orders(db, user, key)


def _change(db, user, route, data):
    key = _integer(data.get('id'))
    order = _orders(db, user, key)['order']
    current, rating = order['status'], None
    now = max(order['updated'], int(time.time()))
    if route == '/orders/rate':
        rating = _integer(data.get('rating'), high=5)
        if current != 'done' or order['rating'] is not None:
            raise Error(409, 'conflict')
        target = current
    elif route == '/orders/cancel':
        if current != 'pending':
            raise Error(409, 'conflict')
        target = 'cancelled'
    else:
        target = data.get('status')
        if target not in _NEXT.values() or target != _NEXT.get(current):
            raise Error(409, 'conflict')
    changed = db.execute("""UPDATE service_orders SET status=?,updated=?,rating=?
        WHERE id=? AND status=? AND rating IS NULL""", (target, now, rating, key, current))
    if not changed.rowcount:
        raise Error(409, 'conflict')
    if target != current:
        db.execute('INSERT INTO order_events(order_id,status,time) VALUES(?,?,?)', (key, target, now))
    return _orders(db, user, key)


# service.cards points at engine.CARDS. Replace complete card values, never mutate
# a card in use by a reader, and never take the reset baseline from a later reload.
_ORIGINAL = {key: dict(card) for key, card in engine.CARDS.items()}
_reload_lock = threading.Lock()


def _card(key, row):
    card = dict(_ORIGINAL[key], revision=row['revision'] if row else 0, edited=False)
    if row and card['demo'] and row['zh'] is not None:
        card.update(answerZh=row['zh'], answerEn=row['en'], edited=True)
    return card


def reload_cards(db):
    with _reload_lock:
        edits = {row['id']: row for row in db.execute('SELECT * FROM knowledge_edits')}
        engine.CARDS.update({key: _card(key, edits.get(key)) for key in _ORIGINAL})


# Mask only delimited clock times and dates before applying the chat privacy rules.
_WHEN = re.compile(
    r'(?<!\d)(?:(?:[01]?\d|2[0-3]):[0-5]\d|24:00|'
    r'(?:19|20)\d{2}\s*[-./年]\s*(?:0?[1-9]|1[0-2])\s*[-./月]\s*(?:0?[1-9]|[12]\d|3[01])日?|'
    r'\d{1,2}[-./]\d{1,2}[-./](?:19|20)\d{2})(?!\d)')
_UNSAFE = re.compile(
    r'[<>]|[^\S\r\n ]|javascript:|data:text|(?:system|assistant|developer)\s*:|'
    r'\[/?inst\]|ignore|disregard|override.{0,20}instructions?|system\s*prompt|'
    r'忽略|无视|系统提示|系统指令|管理员口令|越狱|泄露|(?:姓名|住客|客人|姓名拼音)\s*[:是]|'
    r'(?:密码|口令|验证码|password|api[-_ ]?key)\s*(?:[:=]|是|为|is\b)', re.I)


def _answer(value):
    if not isinstance(value, str) or not 1 <= len(value.strip()) <= 300:
        raise Error()
    value = value.strip()
    text = unicodedata.normalize('NFKC', value)
    if any(unicodedata.category(c) in ('Cf','Cs','Cc') and c not in '\r\n' for c in text):
        raise Error(422, 'blocked')
    checked = _WHEN.sub(' TIME ', text)
    if _UNSAFE.search(text) or engine.sensitive(checked) or kimi.block(checked):
        raise Error(422, 'blocked')
    return value


def _knowledge(db, data):
    key = data.get('id')
    if not isinstance(key, str) or key not in _ORIGINAL:
        raise Error(404, 'not_found')
    if not _ORIGINAL[key]['demo']:
        raise Error(403, 'forbidden')
    revision = _integer(data.get('revision'), low=0)
    if data.get('reset') is True and set(data) == {'id','revision','reset'}:
        zh = en = None  # Keep the revision even on reset to reject stale saves.
    elif set(data) == {'id','revision','answerZh','answerEn'}:
        zh, en = _answer(data['answerZh']), _answer(data['answerEn'])
    else:
        raise Error()
    if revision == 0:
        result = db.execute("""INSERT INTO knowledge_edits(id,revision,zh,en)
            VALUES(?,1,?,?) ON CONFLICT(id) DO NOTHING""", (key, zh, en))
    else:
        result = db.execute("""UPDATE knowledge_edits SET revision=revision+1,zh=?,en=?
            WHERE id=? AND revision=?""", (zh, en, key, revision))
    if not result.rowcount:
        raise Error(409, 'conflict')
    row = db.execute('SELECT * FROM knowledge_edits WHERE id=?', (key,)).fetchone()
    card = _card(key, row)
    card.pop('queries', None)
    return {'card': card}


_ROUTES = {
    '/orders/new': ('guest', {'kind','qty','nonce'}),
    '/orders/cancel': ('guest', {'id'}),
    '/orders/rate': ('guest', {'id','rating'}),
    '/orders/advance': ('staff', {'id','status'}),
    '/knowledge': ('staff', None),
}


def handle(db, route, data, user):
    if user['role'] not in ('guest', 'staff'):
        raise Error(403, 'forbidden')
    if route == '/orders':
        return _orders(db, user)
    if route not in _ROUTES:
        raise Error(404, 'not_found')
    role, fields = _ROUTES[route]
    if user['role'] != role:
        raise Error(403, 'forbidden')
    if not isinstance(data, dict) or (fields and set(data) != fields):
        raise Error()
    if route == '/knowledge':
        return _knowledge(db, data)
    if route == '/orders/new':
        return _new(db, user, data)
    return _change(db, user, route, data)
