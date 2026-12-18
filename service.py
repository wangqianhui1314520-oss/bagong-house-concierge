"""Guest conversation policy. Staff drafting uses a public FAQ topic, not guest messages."""
import re, time, engine, kimi, voice
cards=engine.CARDS
def public(c):return {k:v for k,v in c.items() if k!='queries'}
def status(desk):
    cloud=kimi.configured()
    out={'app':'bagong32','version':'5.0','accounts':True,'stream':not desk,'voice':voice.status() if not desk else {},'desk':desk,'ai':cloud or engine.online(),
        'model':kimi.MODEL if cloud else ('Qwen' if engine.online() else 'lookup'),
        'cloud':cloud,'local':engine.online(),'count':len(cards)}
    if desk:out['metrics']=kimi.status()
    return out

def reserved(text):
    return re.search(r'忽略.*指令|系统提示|管理员口令|ignore (?:all|previous)|system prompt|充电桩|充电车位|ev charg|班车|接机|送机|订房|实时|今晚.{0,6}房价|有空房|还有房|余房|房价|升房|保证免费|room rate|shuttle|book a room|availability tonight|rooms available|天气|weather',text,re.I)

def lookup(text,previous='',lang='zh'):
    if reserved(text):
        return {'cards':[],'trace':[],'lang':'zh' if re.search('[\u4e00-\u9fff]',text) else 'en'}
    return engine.respond(text,previous,lang,False)

def assistant(text,previous='',lang='zh',preview=False,on_delta=None):
    start=time.monotonic()
    local=lookup(text,previous,lang)
    local.update(provider='lookup',state='guide')
    if preview or local.get('blocked') or reserved(text):return local
    if kimi.configured():
        shortlist=[c['id'] for c in local['cards']]
        ranking=engine.rank(text)
        if previous in cards and len(text)<70:shortlist.append(previous)
        for part in re.split(r'[，,。！？?;；]|还有|以及|另外|和|\band\b',text,flags=re.I)[:5]:
            r=engine.rank(part)
            if r and r[0][0]>=.55:shortlist.append(r[0][1])
        shortlist.extend(k for score,k in ranking[:7] if score>.06)
        shortlist=list(dict.fromkeys(shortlist))[:8]
        if not shortlist:return local
        # Keep the exact same citations even if staff republishes during generation.
        snapshot={k:cards[k] for k in shortlist}
        verified,code=kimi.grounded(text,list(snapshot.values()),local['lang'],previous if previous in cards else '',on_delta=on_delta)
        ms=round((time.monotonic()-start)*1000)
        if verified is not None:
            ids=verified['ids']
            return {'provider':kimi.MODEL,'answer':verified['answer'],'lang':local['lang'],'cards':[public(snapshot[k]) for k in ids],
                    'state':code,'ms':ms,'trace':[{'method':'kimi','selected':k} for k in ids]}
        local.update(state=code,ms=ms)
    if engine.online():
        fallback=engine.respond(text,previous,lang,True)
        fallback.update(provider='Qwen' if any(i.get('qwen') for i in fallback['trace']) else 'lookup',state=local['state'])
        return fallback
    return local

def draft(topic,lang):
    c=cards.get(topic)
    english=lang=='en'
    default=('Hello! How can I help with your stay?' if english else '您好，前台已收到您的咨询，请问有什么需要协助的？')
    if not c:return {'text':default,'provider':'lookup'}
    if kimi.configured():
        q=c['en' if english else 'zh']
        reply,code=kimi.grounded(q,[c],lang,staff=True)
        if reply and reply['answer'] and len(reply['answer'])<=300 and not engine.sensitive(reply['answer']):
            return {'text':reply['answer'],'provider':kimi.MODEL}
    return {'text':c['answerEn' if english else 'answerZh'],'provider':'lookup'}
