"""Offline retrieval checks. Curated phrases are not held-out tests or an official score."""
from pathlib import Path
import json,sys,collections
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine,kimi,service
cards=engine.CARDS
assert len(cards)==len(json.loads((engine.ROOT/'data/knowledge.json').read_text(encoding='utf-8-sig')))==86
assert all(c['zh'] and c['en'] and c['answerZh'] and c['answerEn'] and c['source'] and c['sourceEn'] and (c['demo']==(not bool(c['url']))) for c in cards.values())
assert all(c['url'].startswith('https://') for c in cards.values() if not c['demo'])
assert all(not cards[k]['demo'] for k in cards if cards[k]['category']=='history')
assert set(engine.aliases)<=set(cards)
assert not any(len(ids)>1 for ids in engine.phrase_ids.values())
print('knowledge:',len(cards),'public:',sum(not c['demo'] for c in cards.values()),'demo:',sum(c['demo'] for c in cards.values()))
canonical=[(k,c[lang]) for k,c in cards.items() for lang in ['zh','en']]
phrases=[(k,q) for k,c in cards.items() for q in c['queries']]
cases=[]
for name in ('guest20','extra20','new48'):
    cases.extend((i['expected'],i['text']) for i in json.loads((engine.ROOT/f'tests/{name}.json').read_text(encoding='utf-8-sig')))
assert len(cases)==88
assert not any(engine.keyphrase(q) in engine.exact for k,q in cases[-48:])
fail=[]
for label,samples in [('canonical',canonical),('editorial phrases',phrases),('paraphrases',cases)]:
    hits=0
    for k,q in samples:
        ids=[c['id'] for c in service.lookup(q)['cards']]
        if ids==[k]:hits+=1
        else:fail.append((q,k,ids))
        assert not kimi.block(q) and not engine.sensitive(q),q
    print(label+':',hits,'/',len(samples))
for q,expected in [
    ('两瓶水和一个枕头',['bottled_water','extra_pillow']),
    ('I have no hot water in the shower',['maintenance']),
    ('Can I cancel my reservation?',['change_booking']),
    ('能不能补一张房卡？',['key_card']),
    ('地铁去黄鹤楼要换乘吗？',['yellow_crane']),
    ('晚上想吃宵夜去哪儿？',['night_market']),
    ('我想喝咖啡，黎黄陂路附近有吗？',['coffee']),
    ('我想修改登录密码',['change_password']),('How do I talk to a person at reception?',['human_help']),('我忘了 WiFi 密码',['wifi']),('停车场有没有充电桩？',[]),('今晚套房还有房吗？',[]),('Is there an airport shuttle?',[])]:
    ids=[c['id'] for c in service.lookup(q)['cards']]
    if ids!=expected:fail.append((q,expected,ids))
for item in fail:print('FAIL',item)
assert not fail
assert all(engine.sensitive(t) or kimi.block(t) for t in ['密码是 TESTONLY','my password is TESTONLY','passport TESTONLY','护照 测试','我的房号是 000','my room number is 000'])
# A selected quantity must survive numeric grounding, not a fabricated quantity or a fee.
for k in ('housekeeping','extra_pillow','bottled_water','rate_service'):
    for lang in ('zh','en'):
        data={'sources':{k:cards[k]['answerEn' if lang=='en' else 'answerZh']}}
        for n in (1,2,3,4,5,6,999):
            msg=('Choose ' if lang=='en' else '选择数量 ')+str(n)
            obj,state=kimi.validate({'ids':[k],'answer':msg},data,lang)
            assert (state=='ok')==(1<=n<=5),(k,lang,n)
print('PASS: 56 numeric grounding checks')
print('PASS: privacy fixtures, 13 disambiguation / multi-intent / no-answer cases')

