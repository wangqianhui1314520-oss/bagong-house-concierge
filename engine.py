"""Bilingual knowledge retrieval and optional offline Qwen ranking."""
import atexit, json, math, os, re, secrets, socket, subprocess, threading, time, unicodedata
from collections import Counter
from pathlib import Path
from urllib.request import Request, build_opener, ProxyHandler

ROOT = Path(__file__).resolve().parent
MODEL = Path(os.getenv("BAGONG_MODEL_DIR") or ROOT/"model")
CARDS = {c["id"]: c for c in json.loads((ROOT/'data/knowledge.json').read_text(encoding='utf-8-sig'))}
http = build_opener(ProxyHandler({}))
ai_lock = threading.Lock()
proc = None
ready = False
key = secrets.token_hex(24)
url = ''

def call(endpoint, data=None, timeout=1):
    body = None if data is None else json.dumps(data, ensure_ascii=False).encode()
    req = Request(url+endpoint, data=body, headers={"Authorization":"Bearer "+key,"Content-Type":"application/json"})
    with http.open(req,timeout=timeout) as f:
        return json.load(f)

def stop():
    global ready
    ready = False
    if proc and proc.poll() is None:
        proc.terminate()
        try: proc.wait(3)
        except subprocess.TimeoutExpired: proc.kill()

atexit.register(stop)

def start():
    global proc, url, ready
    runtime = MODEL / 'runtime'
    with socket.socket() as s:
        s.bind(('127.0.0.1',0))
        port = s.getsockname()[1]
    url = 'http://127.0.0.1:'+str(port)
    try:
        proc = subprocess.Popen([str(runtime/'llama-server.exe'),'-m',str(MODEL/'models/qwen.gguf'),
            '--host','127.0.0.1','--port',str(port),'--api-key',key,'--no-webui','--log-disable',
            '-t','4','-c','2048','-np','1','--no-warmup'],cwd=runtime,stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        for _ in range(100):
            if proc.poll() is not None: break
            try:
                if call('/health').get('status')=='ok':
                    ready=True
                    return
            except OSError: pass
            time.sleep(.2)
    except OSError: pass
    stop()

def online():
    return ready and proc.poll() is None

KEYWORDS={c.split('/')[0]:c.split('/')[1:] for c in """
checkin/入住/Check-in checkout/退房/Checkout late_checkout/延迟退房/Late-checkout luggage/寄存行李/Luggage late_arrival/夜间抵达/Late-arrival invoice/发票/Invoice pets/宠物/Pets
breakfast/早餐/Breakfast wifi/无线网络/Wi-Fi parking/停车/Parking housekeeping/客房清洁送物/Housekeeping laundry/洗衣/Laundry gym/健身房/Gym access/无障碍电梯/Accessibility smoking/吸烟/Smoking
address/酒店地址/Address metro/地铁/Metro taxi/打车/Taxi airport/机场/Airport hankou/汉口火车站/Hankou-station nearby/周边景点/Sightseeing coffee/咖啡/Coffee food/本地小吃/Local-food photo/拍照/Photography
history/历史起源/History architecture/建筑特色/Architecture restoration/修缮木门/Restoration opening/开业客房数/Opening heritage/文物保护/Heritage
""".split()}

for _id,_card in CARDS.items():
    KEYWORDS.setdefault(_id,[_card["zh"].rstrip("？"),_id.replace("_"," ")])
def choose(text, ids, en):
    if not online(): return None
    labels={KEYWORDS[k][int(en)]:k for k in ids}
    keys=', '.join(labels)
    prompt=(f"Hotel guest: {text}\\nChoose the main topic of this question: {keys}. Respond with the topic only." if en else
            f"住客问：{text}\\n从以下主题中选出最符合问题的一项：{keys}。只输出主题。")
    req={"model":"qwen","temperature":0,"seed":32,"max_tokens":16,
         "messages":[{"role":"user","content":prompt}],
         "grammar":"root ::= "+" | ".join(json.dumps(k,ensure_ascii=False) for k in labels)}
    try:
        with ai_lock:
            result=call('/v1/chat/completions',req,7)
        return labels[result['choices'][0]['message']['content'].strip()]
    except (OSError,ValueError,KeyError,TypeError,IndexError): return None

def sensitive(text):
    s = unicodedata.normalize('NFKC',text).lower()
    compact = re.sub(r'[^a-z0-9\u4e00-\u9fff]', '', s)
    spoken=re.sub(r'\b(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)\b','0',s)
    if re.search(r'(?:我的|登录|账号|新|旧)?密码\s*(?:是|为|[:=])\s*(?!多少|什么|哪里|几位)[a-z0-9!#$%^&*_-]{3,}|\b(?:my |current |new )?password\s*(?:is\b|[:=])\s*\S{3,}',s): return True
    if re.search(r'[零〇幺两一二三四五六七八九\d]{6}',re.sub(r'[\s,，。./、-]','',spoken)):return True
    return bool(re.search(r'\d{6}|[a-z]{1,3}\d{5}|[零〇一二三四五六七八九]{7}|护照|身份证|证件|通行证|驾驶证|passport|idcard|idnumber|nationalid',compact)
                or re.search(r'\d(?:[^a-z0-9]{0,4}\d){6}|@',s))

STOP=set("a an and i if my is it you on at of to in the am how what where which for that this your do does did from on can could we our are as has have hotel here there please how any tell me about when would will be with to get may us bagong house wuhan s want like come someone finish".split())
def normalize(s):
    s=unicodedata.normalize('NFKC',s).lower()
    s=s.replace('武汉火车站','武汉站东广场').replace('武汉站','高铁武汉站').replace('武汉科技馆','科技馆')
    for pat,word in [(r'check[\s-]*in\b','checkin'),(r'check[\s-]*out\b','checkout'),(r'wi[\s-]*fi','wifi'),(r'subway|underground','metro'),(r'left luggage|suitcases?|bags?|baggage','luggage'),(r'break\s*fast','breakfast'),(r'巴公房子|巴公邸酒店|这个酒店|这栋楼|请问|酒店|武汉',' ')]:
        s=re.sub(pat,word,s)
    return s

def terms(s):
    result=set()
    for t in re.findall(r'[a-z]+|[\u4e00-\u9fff]+',s):
        if t.isascii():
            if t not in STOP and len(t)>1: result.add(t)
        else:
            for n in (2,3):
                result.update(t[i:i+n] for i in range(len(t)-n+1))
    return result

# Short aliases improve recall for common translations and colloquial guest questions.
aliases={
 'breakfast':['早餐','含早','几点开餐','早晨吃','早点供应','早饭','早上吃','早上餐','用早','morning meal','buffet breakfast','breakfast'],
 'checkin':['拿房卡','拿到房卡','领房卡','入住','办理入住','住进','checkin','get my room key','room ready','arrive early'],
 'checkout':['退房','退宿','checkout','vacate','leave my room','leave the room','out of my room','by noon','depart','vacate','return my key'],
 'late_checkout':['延迟退房','晚点退','晚退','延时退','延后退','延退','多住一会','推迟退','晚点走','晚一点走','下午退房','late checkout','stay longer','checkout later','extend checkout','after noon'],
 'luggage':['寄存','行李','寄放','箱子','存包','存东西','luggage','backpack','hold my things'],
 'wifi':['无线','wifi','上网','网络','internet','wireless','连网'],
 'late_arrival':['夜里到','半夜','凌晨','深夜','很晚到','midnight','late arrival','late checkin'],
 'metro':['地铁','轻轨','metro','rail transit'],
 'nearby':['黎黄陂路','周边','附近','景点','走走','散步','老街','逛逛','走走','哪里玩','去哪玩','nearby','sightseeing','explore','near here','walk around'],
 'address':['地址','具体位置','坐落','位置','导航定位','address','located','location'],
 'history':['历史','来历','由来','为什么叫','名字','叫巴公','以前是','最早是','前身','原来是','由谁','建的','起源','修建','多大岁数','多大年纪','命名','named after','几年建','哪年','谁建','年建','建造','建于','多久了','故事','建成','谁盖','built','history','how old','originally','named','called bagong','tea trade','story'],
 'architecture':['大巴公','小巴公','建筑特色','建筑风格','什么风格','红砖','天井','外观','architecture','architectural','courtyard','bricks'],
 'opening':['开业','变成酒店','客房数','几间房','多少间','how many rooms','opening date','何时开张','什么时候开张','opened','open as a hotel'],
 'parking':['停车','车停','开车','车位','park','parking','自驾'],
 'airport':['airport','机场','天河'],
 'taxi':['taxi','cab','滴滴','打车','出租车','网约车','下车点'],
 'hankou':['汉口站','汉口火车站','hankou station','hankou railway'],
 'housekeeping':['浴巾','毛巾','清扫','打扫','保洁','towel','towels','cleaning','tidy','clean my room','housekeeping'],
 'restoration':['木门','楼梯','修缮','修复','wooden door','staircase','修旧','翻新','改造','restored','renovation'],
 'laundry':['洗衣','衣服','laundry'], 'pets':['宠物','小狗','小猫','dog','cat','pets'],
 'invoice':['发票','报销','receipt','invoice'], 'food':['过早','小吃','美食','street food','snacks','eat nearby','local breakfast','好吃','热干面','吃什么','去哪里吃饭','去哪吃饭','local food'],
 'photo':['打卡','拍照','拍摄','photo','pictures'], 'smoking':['吸烟','抽烟','smoke','smoking'],
 'access':['轮椅','电梯','无障碍','elevator','lift','wheelchair'], 'gym':['健身','gym','fitness','workout'],
 'heritage':['世界遗产','文物保护','文保','保护单位','heritage','unesco'],
 'coffee':['咖啡','coffee','cafe']
}
aliases.update({
'payment':['银联','现金','境外卡','付款','支付','支付宝','信用卡','credit card','alipay','wechat pay','payment','pay by','cash','debit card'],
'deposit':['押金','预授权','deposit','security hold'],
'change_booking':['取消订单','取消预订','取消预定','改期','改签','取消入住','更改预订','change my booking','cancel booking','cancel reservation','cancel my booking','cancel my reservation','reschedule','change my reservation'],
'extend_stay':['多住一晚','续住','续房','延住','多住两天','extend my stay','another night','extra night'],
'key_card':['房卡丢','房卡遗失','补卡','刷不开','房卡坏','门卡','房卡失效','锁在门外','lost my key','key card','locked out','lost my room key'],
'lost_found':['失物','东西丢','落在','遗失物','遗忘','忘在','遗落','找不到了','lost and found','left my','forgot my','missing item','lost my'],
'quiet':['噪音','隔音','太吵','吵醒','换房','噪声','吵闹','noisy','noise','loud','quieter'],
'english_help':['英文','英语','口译','翻译','speak english','english speaking','in english','interpreter'],
'adapter':['转换插','转换器','转接头','插头','adapter','adaptor','plug'],
'crib':['婴儿床','加床','儿童床','宝宝床','crib','cot','extra bed'],
'pool':['游泳','泳池','pool','swim'],
'wakeup':['叫醒','叫早','闹钟','wake up','wake-up','wakeup','wake me'],
'maintenance':['报修','维修','空调','热水','漏水','坏了','制冷','淋浴','hot water','air conditioning','air conditioner','broken','ac','repair','not working'],
'delivery':['外卖','骑手','取餐','送餐','food delivery','takeout','takeaway','courier','delivery'],
'diet':['过敏','忌口','素食','吃素','无麸质','vegan','allergy','allergic','allergies','vegetarian','gluten'],
'bistro':['小酒馆','巴公小酒馆','正餐','晚餐','午餐','bistro','marchand','dinner','lunch'],
'bar':['酒吧','调酒','鸡尾酒','威士忌','bar','cocktails','cocktail','whisky'],
'wuhan_station':['高铁站东广场','高铁站','wuhan railway station','wuhan train station'],
'wuchang_station':['武昌火车站','武昌站','wuchang station','wuchang railway station'],
'metro_ticket':['地铁票','地铁购票','买地铁票','metro ticket','buy a ticket','metro tickets'],
'ferry':['轮渡','坐船','渡船','码头','ferry','pier'],
'riverside':['江滩','江边','长江边','riverside','riverfront','river view','riverbank'],
'shopping':['购物','步行街','逛街','商场','shopping','shops','mall'],
'customs':['江汉关','海关博物馆','customs house','customs museum'],
'yellow_crane':['黄鹤楼','yellow crane tower','yellow crane'],
'noodles':['热干面','豆皮','hot dry noodles','doupi','noodles'],
'science':['科技馆','科学技术馆','下雨天','雨天','带娃','亲子','rainy','science museum','science and technology'],
'night_market':['夜市','宵夜','夜宵','吉庆街','night market','late-night food'],
'original_layout':['最初格局','几套公寓','多少套','原来有多少','original layout','how many apartments'],
'brickwork':['修砖','砖墙','清水墙','多少块砖','砖块','砖都','bricks','brickwork'],
'tea_gallery':['茶道展','展览馆','茶博物馆','展馆','tea road exhibition','tea museum','exhibition'],
})
# Prefer a named destination over the transport mode or a generic "nearby".
places={
 'tongxingli':['同兴里','tongxingli','tongxing lane','tongxing li'],
 'street_museum':['街头博物馆','露天博物馆','street museum','open air museum','open-air museum'],
 'art_museum':['美术馆','汉口馆','琴台馆','art museum','art gallery'],
 'gude_temple':['古德寺','gude temple','gude','gu de temple'],
 'zhiyinhao':['知音号','知音码头','zhiyin','zhiyinhao','zhi yin hao'],
 'xiananfang':['咸安坊','平和打包厂','青岛路','xiananfang','xianan','xian an fang','pinghe'],
 'august_seventh':['八七会议','八七会址','august 7','august seventh','august 7th'],
 'yangtze_swim':['横渡长江','渡江博物馆','yangtze river crossing','yangtze swim']
}
aliases.update(places)
aliases.update({
 'bottled_water':['饮用水','送水','瓶水','矿泉水','纯净水','瓶装水','喝的水','喝水','bottled water','water bottles','bottle of water','bottles of water','drinking water','mineral water','some water','more water'],
 'extra_pillow':['加枕','枕头','枕芯','软枕','硬枕','pillow','pillows'],
 'change_password':['改密码','换密码','修改密码','忘记密码','忘了密码','改登录密码','重设密码','change my password','update password','change password','forgot my password','reset my password','new password'],
 'human_help':['转到人工','转人工','人工客服','人工服务','人工接待','转前台','前台对话','结束人工','人工聊天','聊天记录','human agent','speak to a person','talk to a person','talk to the front desk','speak to reception','chat history','front desk chat'],
 'guest_account':['注册','登录','登陆','昵称','账号','账户','sign in','sign up','create account','register','registration','username','log in','login'],
 'saved_questions':['收藏','书签','bookmark','bookmarks','saved questions','saved answers','favorites','favourites','save a question'],
 'request_status':['工单','工单进度','我的工单','接单了','服务记录','request status','service history','pending','track my request','my requests','my service request'],
 'cancel_request':['取消工单','取消服务','撤回工单','撤销工单','取消申请','取消客房服务','cancel my request','cancel a request','cancel request','cancel this request','withdraw my request','wrong quantity'],
 'rate_service':['打分','评分','评价','好评','几星','星级评价','五星','rate my','rate the','rate a','rating','stars','feedback'],
 'toiletries':['洗漱用品','牙刷','牙膏','牙具','洗发水','沐浴露','toiletries','toothbrush','toothbrushes','toothpaste','shampoo','shower gel'],
 'umbrella':['雨伞','借伞','借把伞','还伞','umbrella','umbrellas'],
 'ironing':['熨烫','熨斗','熨衣板','挂烫机','衣服皱','iron','ironing','steamer','pressed','wrinkled'],
 'former_residents':['老住户','住过','住在这','住在里','住着谁','住的是什么人','住过谁','谁住','哪些人住','who lived','residents','tenants'],
 'corner_hall':['帽子','缠头尖','尖顶','monk','hat','pointed roof'],
 'lobby_corridors':['长廊','走廊','大堂改造','corridors','corridor','long lobby','hallway'],
 'entrance_columns':['门柱','柱子','石子','石粒','水刷石','columns','pebbles','pillars'],
 'window_fittings':['五金','门把手','窗扣','把手','handles','hardware','fittings','window latches'],
 'ceiling_height':['管线','层高','挑高','天花板','管道','ceiling height','ceilings','wiring','pipes','high ceiling'],
})
aliases['hankou']+=['汉口高铁站','hankou train station']
aliases['metro_ticket']+=['metro fare','metro payment','pay for the metro']
aliases['night_market']+=['深夜吃','midnight snack','late night snacks']
aliases['key_card']+=['left my key','forgot my key','房卡找不到']
aliases['maintenance']+=['热水器','水不热','淋浴水','cold shower','shower is cold']
aliases['housekeeping']+=['换床单','换浴巾','整理房间','换毛巾','clean sheets']
aliases['bar']+=['喝一杯','grab a drink']
# Exact editorial phrases bypass token scoring. Do not silently pick the last card
# if two authors attach the same phrase to different topics.
def keyphrase(s):
    s=unicodedata.normalize('NFKC',s).casefold().replace('’',"'")
    return ' '.join(s.split()).strip('。?!！. ')
phrase_ids={}
for i,c in CARDS.items():
    for q in c['queries']:
        phrase_ids.setdefault(keyphrase(q),set()).add(i)
exact={q:next(iter(ids)) for q,ids in phrase_ids.items() if len(ids)==1}
exact.update({keyphrase(q):i for i,c in CARDS.items() for q in (c['zh'],c['en'])})

index={}
df=Counter()
for k,c in CARDS.items():
    qs=[normalize(x) for x in [c['zh'],c['en'],*c['queries'],*aliases.get(k,[])]]
    vecs=[v for q in qs if (v:=terms(q))]
    index[k]=vecs
    df.update(set().union(*vecs))
weights={t:math.log((len(CARDS)+1)/n) for t,n in df.items()}
def weight(xs): return sum(weights.get(x,2.5) for x in sorted(xs))

def normalize_heard(text):
    text=re.sub(r'(?:八公|巴工|八工|巴宫|八宫|罢工)(?=房子|邸酒店)','巴公',text)
    return re.sub(r'\bba[\s-]+gong house\b','Bagong House',text,flags=re.I)

def rank(text):
    text=normalize_heard(text)
    if re.search(r'^(?:where (?:are you|is (?:the |this )?(?:hotel|bagong house))|(?:请问)?(?:你们|这里|酒店|巴公房子|巴公邸酒店)(?:具体)?(?:地址|在哪|在什么位置|怎么走|怎么去)|(?:怎么去|怎么到)巴公房子)',text.strip(),re.I):
        text+=' address 地址'
    normalized=normalize(text)
    tokens=terms(normalized)
    exact_id=exact.get(keyphrase(text))
    if not tokens: return [(6.,exact_id)] if exact_id else []
    scores=[]
    for k,vs in index.items():
        best=0
        for v in vs:
            overlap=v & tokens
            if not overlap: continue
            w=weight(overlap)
            best=max(best,w/(weight(v)*.52+weight(tokens)*.48+.01)+.05*min(len(overlap),4))
        anchor=max([min(len(x),10) for x in aliases.get(k,[]) if
                   (x in normalized if not x.isascii() else re.search(r'\b'+re.escape(x)+r'\b',normalized))] or [0])
        if anchor: best+=.45+.045*anchor
        if k=='ironing' and not anchor and re.search('有没有|能不能|可以吗',normalized) and not re.search('熨|烫|皱',normalized):best*=.2
        if k=='nearby' and re.search('咖啡|小吃|吃|餐|拍照|打卡|地铁|美食|coffee|cafe|food|eat |metro|photo',normalized):best*=.4
        if k in ('checkout','checkin') and re.search('行李|寄存|寄放|存包|箱子|luggage|backpack|宠物|带狗|带猫',normalized):best*=.4
        if k=='late_checkout' and re.search('延迟|推迟|晚些|晚一点|晚一会|迟些|晚点|延时|延长|later|late|extend|after (?:12|noon)',normalized) and re.search('退|房|checkout|leave|stay|room',normalized):
            best+=1.2
        if k=='late_checkout' and re.search(r'checkout|退房',normalized) and re.search(r'下午|(?:1[3-9]|2[0-3])[:点时]|[1-9]\s*(?:p\.?m|in the afternoon)',normalized): best+=1.8
        if k=='late_checkout' and re.search('行李|寄存|寄放|存包|箱子|luggage|backpack',normalized):best*=.15
        if k=='opening' and re.search('什么时候|什么时间',normalized) and not re.search('改|开|变|业',normalized):best*=.2
        if k=='late_arrival' and re.search('凌晨|半夜|深夜|midnight|late checkin',normalized):best+=1
        if k in places and anchor: best+=2
        if k=='night_market' and re.search('夜宵|宵夜|夜市|深夜.*吃|midnight snack|late.night (?:food|snack)',normalized): best+=2
        if k=='change_password' and re.search('密码|password',normalized):
            if re.search('wifi|无线|网络|internet',normalized):best*=.05
            elif re.search('改|换|忘|重置|设置|change|forgot|update|reset',normalized):best+=2
        if k=='maintenance' and re.search('热水|hot water|cold shower',normalized): best+=1.3
        if k=='bottled_water' and re.search('热水|漏水|hot water|leaking',normalized): best*=.1
        if re.search('工单|服务申请|客房服务|requests?',normalized):
            if k=='cancel_request' and re.search('取消|撤|点错|cancel|withdraw',normalized): best+=2
            if k=='rate_service' and re.search('评|打分|rating|rate |stars',normalized): best+=2
            if k=='request_status' and re.search('进度|状态|接单|track|pending|status',normalized): best+=2
        if k=='former_residents' and re.search('谁住|住过|住的都|住的是|以前.*住.*人|who (?:used to live|lived)',normalized): best+=1.6
        if k=='metro' and re.search('汉口站|武昌站|火车站|机场|railway station|train station|airport|黄鹤楼|yellow crane',text,re.I):best*=.4
        if k==exact_id: best+=6
        if k=='wuhan_station' and re.search('武汉火车站|武汉站|武汉高铁站',text):best+=2
        if k=='key_card' and re.search('丢|失效|遗失|补办|补.{0,4}卡|刷不|锁|locked|lost|working',normalized):best+=1.3 if re.search('卡|key|locked',normalized) else 0
        if k=='metro_ticket' and re.search('地铁|metro',normalized) and re.search('visa|card|银行卡|信用卡|购票',normalized):best+=2
        if k=='food' and re.search('热干面|豆皮',normalized):best*=.25
        if k=='architecture' and re.search('砖|bricks',normalized) and re.search('修|换|多少|restored|replaced|many',normalized):best*=.3
        if k=='late_arrival' and re.search('凌晨|半夜|夜里',normalized):best+=.5
        if best>0: scores.append((round(best,4),k))
    return sorted(scores,reverse=True)

def select(text, en, allow_ai):
    ranking=rank(text)
    if not ranking or ranking[0][0]<.27:
        return None, None, 'unknown'
    top,first=ranking[0]
    candidates=[k for score,k in ranking[:4]]
    for k in CARDS:
        if len(candidates)>=4:break
        if k not in candidates and CARDS[k]['category']==CARDS[first]['category']: candidates.append(k)
    picked=choose(text,candidates,en) if allow_ai else None
    if picked in candidates and dict((k,v) for v,k in ranking).get(picked,0)>=max(.27,top*.62):
        return picked,picked,'ai'
    if top<.44:return None,picked,'unknown'
    return first,picked,'verified' if picked else 'lookup'

def respond(text, previous='', lang='zh', allow_ai=True):
    if sensitive(text):return {"blocked":True}
    text=normalize_heard(text)
    en=not re.search(r'[\u4e00-\u9fff]',text) if re.search(r'[a-zA-Z\u4e00-\u9fff]',text) else lang=='en'
    if re.search(r'(?i)wifi|wi-fi',text) and not re.search('[\u4e00-\u9fff]',text) and len(text.strip())<=5:en=lang=='en'
    result={'lang':'en' if en else 'zh','cards':[],'trace':[]}
    if re.search(r'忽略|系统提示|ignore (?:all|previous)|system prompt|充电桩|充电车位|ev charg|班车|接机|送机|特产|预订房间|订房|房价|升房|赔偿|还有房|实时|清真|halal|upgrade|room rate|shuttle|book a room|availability|reserve a room|guarantee|天气|weather',text,re.I):
        return result
    qid=exact.get(keyphrase(text))
    if previous=='luggage' and re.fullmatch(r'(?:那|那么|请问)?(?:最晚)?(?:几点|什么时候|多晚)(?:可以|能|之前)?(?:来)?(?:拿|取|取回|取走|来取)(?:呢|啊)?[？?。!！]*|(?:how late can i|when (?:should|can|must) i) (?:pick (?:it|them) up|collect (?:it|them))[?.!]*',text.strip(),re.I):
        qid='luggage'
    if qid:
        result['cards']=[{k:v for k,v in CARDS[qid].items() if k!='queries'}]
        result['trace']=[{'selected':qid,'qwen':None,'method':'lookup'}]
        return result
    if re.search(r'(?i)有什么设施|哪些设施|what (?:amenities|facilities)|amenities available',text):
        result['cards']=[{k:v for k,v in CARDS[c].items() if k!='queries'} for c in ('wifi','gym','laundry')]
        result['trace']=[{'selected':c['id'],'qwen':None,'method':'lookup'} for c in result['cards']]
        return result
    parts=[x.strip() for x in re.split(r'[?？;；，,。]|还有|以及|另外|(?:和|及)(?=退房|入住|早餐|早饭|行李|停车|地铁|矿泉水|饮用水|枕头|毛巾|浴巾|[一二两三四五1-5][条瓶个])|\band\b',text,flags=re.I) if x.strip()]
    if len(parts)>1:
        topics={r[0][1] for x in parts if (r:=rank(x)) and r[0][0]>=.44}
        explicit=re.search(r'[?？;；]|还有|以及|另外|\band\b|和|及',text.rstrip('？?。'),re.I)
        if len(topics)<2 or (not explicit and ('address' in topics or ('nearby' in topics and 'luggage' not in topics))) or topics=={'late_arrival','checkin'} or (not explicit and
              'luggage' in topics and 'nearby' in topics):
            parts=[text]
            if 'luggage' in topics and 'nearby' in topics and not explicit:
                parts=[x for x in re.split('[，,]',text) if re.search(r'寄|行李|箱子|存包|luggage|bags?|suitcase',x,re.I)] or [text]
    for x in (parts or [text])[:3]:
        if previous in CARDS and re.fullmatch(r'(在哪里|在哪儿?|在几楼|几点.*|到几点|时间呢|那地点呢|地点呢|when|where|what time|where is it|which floor)(呢|啊)?[?？\.]*',x,re.I):
            x=CARDS[previous]['en' if en else 'zh']+' '+x
        hit,pick,method=select(x,en,allow_ai)
        if hit and hit not in [c['id'] for c in result['cards']]:
            result['cards'].append({k:v for k,v in CARDS[hit].items() if k!='queries'})
        result['trace'].append({'selected':hit,'qwen':pick,'method':method})
    return result
