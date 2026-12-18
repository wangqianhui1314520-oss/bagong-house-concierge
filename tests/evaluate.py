from pathlib import Path
import sys,time,json
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine
def test(ai):
    extra="--extra" in sys.argv
    if ai:engine.start()
    assert not ai or engine.online(), 'Local model offline'
    cases=json.loads((engine.ROOT/('tests/extra20.json' if extra else 'tests/guest20.json')).read_text(encoding='utf-8-sig'))
    results=[];correct=0;calls=0;agree=0
    for row in cases:
        t=time.monotonic()
        response=engine.respond(row['text'],allow_ai=ai)
        ms=round((time.monotonic()-t)*1000)
        actual=[c['id'] for c in response['cards']]
        ok=actual==[row['expected']]
        used=any(x['qwen'] for x in response['trace'])
        agree+=any(x['method']=='ai' for x in response['trace'])
        correct+=ok;calls+=used
        print(('PASS' if ok else 'MISS'),row['expected'],actual,ms,flush=True)
        results.append(dict(**row,actual=actual,match=ok,ms=ms,**response))
    summary={'mode':'Qwen2.5-0.5B-Instruct-Q4_K_M' if ai else 'lookup','matched':correct,'total':len(cases),'modelResponses':calls,'modelCardUsed':agree}
    print(json.dumps(summary))
    fname='AI双语20问.json' if ai else '检索对照20问.json'
    if extra:fname='追加口语'+fname
    (engine.ROOT/'交付资料'/fname).write_text(json.dumps(dict(summary=summary,results=results),ensure_ascii=False,indent=2),encoding='utf-8')
    assert correct>=17 and (not ai or calls>=17)
if __name__=='__main__':test('--baseline' not in sys.argv)

