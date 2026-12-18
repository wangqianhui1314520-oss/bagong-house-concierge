"""Run once to collect actual cloud integration cases. Uses the configured API account."""
from pathlib import Path
import json,sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import service,kimi,engine
cases=[
 ('Does the hotel have a pool? Can I still work out?', '', 'pool'),
 ('这幢楼什么时候建成的？是谁出资？','','history'),
 ('有多少间客房呢？','history','opening'),
 ('Can I take a ferry to Wuchang? Where do I board?','','ferry'),
 ('我坐高铁到武汉站，应该怎么去酒店？','','wuhan_station'),
 ('早餐供应到几点，还想寄存行李。','','breakfast')]
assert kimi.configured()
results=[]
for q,prev,expected in cases:
    r=service.assistant(q,prev)
    ids=[c['id'] for c in r['cards']]
    result=dict(question=q,previous=prev,expected=expected,actual=ids,provider=r['provider'],status=r['state'],
                ms=r.get('ms'),answer=r.get('answer',''),hit=expected in ids,urls=[c['url'] for c in r['cards'] if c['url']])
    results.append(result)
    print(q,r['provider'],r['state'],ids,r.get('ms'),r.get('answer'),flush=True)
report={'endpoint':kimi.URL,'metrics':kimi.status(),'cases':results}
(engine.ROOT/'交付资料/Kimi网关联调.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
assert any(t['provider']==kimi.MODEL and t['hit'] for t in results)
