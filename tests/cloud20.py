"""Use the first six recorded Kimi calls plus 14 new guest questions. One request per new question."""
from pathlib import Path
import sys,json
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine,kimi,service
out=engine.ROOT/'交付资料'
first=json.loads((out/'Kimi网关联调.json').read_text(encoding='utf8'))['cases']
cases=[
 ('我退了房，下午去逛街，能把行李放在前台吗？','luggage'),
 ('What time does breakfast start and where should I go?','breakfast'),
 ('Can I check in before my room is ready?','checkin'),
 ('已经住了一晚，想续住原房，要怎么申请？','extend_stay'),
 ('Could I borrow a travel adapter for my charger?','adapter'),
 ('我把房卡弄丢了，怎么办？','key_card'),
 ('Do you offer a wake-up call?','wakeup'),
 ('夜晚在附近逛夜市，有什么推荐？','night_market'),
 ('Where can I get a cup of coffee nearby?','coffee'),
 ('从这里出发去黄鹤楼，地铁怎么换乘？','yellow_crane'),
 ('Which metro stop should I use to get to Bagong House?','metro'),
 ('How did the workers restore the old wooden doors?','restoration'),
 ('万里茶道展览馆在哪，是不是在楼里面？','tea_gallery'),
 ('Could I check out later than noon?','late_checkout')]
assert len(first)==6 and kimi.configured()
results=first[:]
for q,expected in cases:
    r=service.assistant(q)
    ids=[c['id'] for c in r['cards']]
    item=dict(question=q,expected=expected,actual=ids,provider=r['provider'],status=r['state'],
            ms=r.get('ms'),answer=r.get('answer',''),hit=expected in ids,urls=[c['url'] for c in r['cards'] if c['url']])
    results.append(item)
    print(len(results),item['provider'],item['status'],ids,item['answer'],flush=True)
    hits=sum(x['hit'] and x['provider']==kimi.MODEL for x in results)
    report={'model':kimi.MODEL,'total':len(results),'cloudMatches':hits,'cases':results}
    (out/'Kimi双语20问.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
print('Kimi responses with expected card:',hits,'/ 20')
