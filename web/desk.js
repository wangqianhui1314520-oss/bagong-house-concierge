'use strict';
const $=id=>document.getElementById(id),make=(tag,cls='',text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n};
const icons={
 list:'M9 5H5v16h14V5h-4M9 3h6v4H9zM9 12h6m-6 4h5',
 chart:'M4 3v17h17M9 15v-5m5 5V4m5 11V8',
 user:'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a8 7 0 0 1 16 0',
 star:'M12 3l3 6 6.5 1-4.8 4.6 1.1 6.4-5.8-3-5.8 3 1.1-6.4L2.5 10 9 9Z',
 close:'M6 6l12 12M18 6 6 18',
 link:'M6 18 19 5M6 5h13v13',expand:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
 team:'M15 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM3 20a8 7 0 0 1 16 0M18 5q6 3 0 7m1 3q3 1 3 5',
 spark:'M10 3q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9ZM19 2v6m-3-3h6',
 book:'M12 6c-3-2-6-2-10-2v14q7-1 10 2 3-3 10-2V4q-7 0-10 2ZM12 6v14',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',send:'M3 4l18 8L3 20l3-8ZM6 12h14',
 shield:'M12 2l8 3v6q0 7-8 11-8-4-8-11V5ZM8 12l3 3 5-6',
 box:'M4 8 12 4l8 4v10l-8 4-8-4ZM4 8l8 4 8-4m-8 4v10M8 6l8 4',
 mic:'M8 6a4 4 0 0 1 8 0v6a4 4 0 1 1-8 0ZM5 11v1a7 7 0 0 0 14 0v-1M12 19v3M9 22h6',
 sound:'M3 9h4l5-5v16l-5-5H3ZM16 8c2 2 2 6 0 8M19 5c4 4 4 10 0 14'
};
function vector(k){const ns='http://www.w3.org/2000/svg',s=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');p.setAttribute('d',icons[k]);s.append(p);return s}
document.querySelectorAll('[data-i]').forEach(n=>n.append(vector(n.dataset.i)));
$('guest').href=$('try').href=location.protocol+'//'+location.hostname+':'+(Number(location.port)-1)+'/';
const entry=$('entry'),kb=$('kb'),flow=$('flow'),tickets=$('tickets');
let rows=[],cur=null,filter='all',cat='all',cards=[],last='',thinking='',cloud=false,fetching=false,sending=false,online=false,toastTimer,confirmCode,voicePhase='';
const drafts=new Map(),categories={all:'全部',stay:'入住',amenities:'设施',nearby:'周边',travel:'交通',history:'历史'};
const pad=x=>String(x).padStart(2,'0'),age=t=>Math.max(0,Math.floor(Date.now()/1000-t)),timer=t=>pad(Math.floor(age(t)/60))+':'+pad(age(t)%60);
function tick(){
 const now=new Date();$('clock').textContent=now.toLocaleTimeString('zh-CN',{hour12:false});$('date').textContent=now.toLocaleDateString('zh-CN',{month:'2-digit',day:'2-digit',weekday:'short'});
 if(cur)$('duration').textContent=(cur.language==='EN'?'英语':'中文')+' · '+timer(cur.created);
 document.querySelectorAll('[data-timer]').forEach(n=>n.textContent=timer(+n.dataset.timer))
}
function toast(s){$('toast').textContent=s;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3400)}
function mode(){
 const pending=rows.some(t=>t.status==='waiting');
 const gen=!!thinking&&cur?.code===thinking;
 $('orb').dataset.mode=voicePhase==='speak'?'speaking':voicePhase==='listen'?'active':(voicePhase==='asr'||voicePhase==='ask')?'thinking':(gen?'thinking':pending?'waiting':cur?'active':'idle');
 $('generate').disabled=gen||!!thinking||!cur?.topicId;
 $('genlabel').textContent=gen?'正在拟答…':(cloud?'AI 拟答':'引用资料');
 $('generate').title=cur?.topicId?'只使用转交主题，不上传人工消息；拟答不会自动发送。':'此会话没有主题，请在知识库选择资料。';
 $('accept').disabled=sending||!online;$('send').disabled=sending||!online||!entry.value.trim();
 $('standby').textContent=online?'前台就绪':'正在连接';
 $('guide').textContent=online?'等待住客转接，收到请求后在此回复。':'暂未连接本机接待服务。';
}
function renderTickets(){
 $('count').textContent=pad(rows.length);
 $('numWait').textContent=rows.filter(r=>r.status==='waiting').length;
 badge('waitingChats',Number($('numWait').textContent),'待接入');
 $('numActive').textContent=rows.filter(r=>r.status==='active').length;
 document.querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('on',filter===b.dataset.filter));
 const list=rows.filter(t=>filter==='all'||filter===t.status);
 tickets.replaceChildren();
 if(!list.length){
  const empty=make('div','empty');empty.append(vector('box'),make('strong','',rows.length?'本组暂无会话':'暂无接待请求'));
  tickets.append(empty)
 }
 for(const t of list){
  const waiting=t.status==='waiting',b=make('button','ticket'+(cur?.code===t.code?' active':''));
  const row=make('span');row.append(make('strong','',t.number),t.language,make('b',waiting?'wait':'',waiting?'待接入':'接待中'));
  const meta=make('span'),time=make('time');time.dataset.timer=t.created;meta.append(time,' · '+t.messages.length+' 条消息');
  b.append(row,make('p','',t.topic),meta);
  b.onclick=()=>{if(!sending)select(t)};
  tickets.append(b)
 }
 tick()
}
function select(t){
 const changed=cur?.code!==t?.code;
 if(changed&&cur&&rows.some(r=>r.code===cur.code))drafts.set(cur.code,entry.value);
 cur=t;
 if(changed){
  entry.value=drafts.get(t?.code)||'';$('draftnote').textContent='';
  $('search').value='';cat='all';library();
 }
 $('idle').hidden=!!t;$('chat').hidden=!t;$('mini').hidden=!t;
 const parent=$(t?'miniOrb':'orbHome');if($('orb').parentNode!==parent)parent.append($('orb'));
 renderTickets();mode();
 if(!t){flow.replaceChildren();return}
 const waiting=t.status==='waiting';
 $('accept').classList.toggle('end',!waiting);
 $('accept').textContent=waiting?'接入':'结束会话';
 $('gtitle').textContent='住客 · '+t.number;
 $('topic').textContent=t.topic;
 $('state').textContent=waiting?'等待接入':'正在接待';
 $('state').classList.toggle('wait',waiting);
 const bottom=changed||flow.scrollHeight-flow.clientHeight-flow.scrollTop<85;
 flow.replaceChildren(make('div','info',waiting?'收到匿名转接 · 接入后可继续对话':'已接入 · 本次会话仅在本机保留'));
 if(!t.messages.length)flow.append(make('div','info','尚无留言。可用问候语开始接待。'));
 for(const m of t.messages){
  const who=make('div','who'+(m.desk?' me':''),m.desk?'前台 · 人工':'住客 '+t.number);
  who.append(make('span','',new Date(m.time*1000).toLocaleTimeString('zh-CN',{hour12:false})));
  const msg=make('div',m.desk?'msg mine':'msg',m.message);
  if(!m.desk){
   const b=make('button','readMsg','朗读');b.type='button';
   b.onclick=()=>window.deskVoice&&window.deskVoice.read(m.message,t.language==='EN'?'en':'zh');
   msg.append(b)
  }
  flow.append(who,msg)
 }
 if(bottom)flow.scrollTop=flow.scrollHeight
}
function library(preserve=false){
 const open=preserve===true?[...kb.querySelectorAll('details[open]')].map(el=>el.dataset.card):[];
 const top=kb.scrollTop;
 document.querySelectorAll('#cats button').forEach(b=>b.classList.toggle('on',cat===b.dataset.cat));
 const q=$('search').value.toLowerCase().trim();
 const list=cards.filter(c=>(cat==='all'||c.category===cat)&&[c.en,c.zh,c.answerZh,c.answerEn,c.source,c.sourceEn,...(c.keywords||[])].join(' ').toLowerCase().includes(q));
 const pins=[cur?.topicId,'breakfast','checkin','luggage','late_checkout','wifi','history','metro','airport','ferry','diet'];
 list.sort((a,b)=>(pins.indexOf(a.id)<0?100:pins.indexOf(a.id))-(pins.indexOf(b.id)<0?100:pins.indexOf(b.id)));
 kb.replaceChildren();$('matches').textContent=list.length+' / '+cards.length;$('nCards').textContent=cards.length+' 条';
 for(const c of list){
  const row=make('details'),head=make('summary',c.demo?'demo':'',c.zh);
  row.dataset.card=c.id;row.open=open.includes(c.id);
  const ref=make(c.url?'a':'span','',c.source+(c.url?' ↗':'')+(c.demo?(c.edited?' · 已更新':''):' · 只读'));
  if(c.url){ref.href=c.url;ref.target='_blank';ref.rel='noopener noreferrer'}
  row.append(head,make('p','',c.answerZh),make('p','',c.answerEn),ref);
  if(c.demo){
   const edit=make('button','editCard','编辑双语');edit.onclick=()=>editCard(c);row.append(edit)
  }
  if(cur){
   const ask=make('button','','按此拟答');ask.onclick=()=>generate(c.id);row.append(ask);
   for(const [lang,txt] of [['插入中文',c.answerZh],['Insert EN',c.answerEn]]){
    const b=make('button','',lang);b.onclick=()=>fill(txt,'已引用知识卡，发送前请核对。');row.append(b)
   }
  }
  kb.append(row)
 }
 if(!list.length)kb.append(make('div','empty','没有匹配的资料，试试其他关键词。'))
 kb.scrollTop=preserve===true?top:0
}
function fill(text,note=''){
 if(!cur)return;
 if((entry.value+text).length>(entry.value?299:300)){toast('草稿过长，请先精简输入框内容');return}
 entry.value+=(entry.value?'\n':'')+text;
 $('draftnote').textContent=note;entry.focus();mode()
}
for(const [id,label] of Object.entries(categories)){
 const b=make('button','',label);b.dataset.cat=id;b.onclick=()=>{cat=id;library()};$('cats').append(b)
}
$('search').oninput=library;
entry.oninput=()=>{if(!entry.value)$('draftnote').textContent='';mode()};
document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;renderTickets()});
$('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{toast('请按 F11 进入全屏')}};
$('welcome').onclick=()=>fill(cur.language==='EN'?'Hello! How can I help with your stay?':'您好，欢迎来到巴公房子。有什么可以帮您？');
$('hold').onclick=()=>fill(cur.language==='EN'?'Let me check that for you. I’ll be right back.':'好的，我来帮您核实，请稍候。');
$('generate').onclick=()=>generate(cur?.topicId);
async function generate(topic){
 if(!cur||thinking)return;
 const owner=session,code=cur.code;thinking=code;mode();$('draftnote').textContent='只使用所选主题，人工聊天内容不发送到云端。';
 try{
  const r=await api('assist',{code,topic});
  if(cur?.code===code)fill(r.text,r.provider==='lookup'?'本地参考答复，请核对后发送。':'Kimi 草稿 · 请核对后发送，未自动发给住客。')
 }catch(e){if(session===owner)toast(e.message)}finally{if(session===owner){thinking='';mode();health()}}
};
$('accept').onclick=async()=>{
 if(!cur)return;
 if(cur.status==='active'){confirmCode=cur.code;$('confirm').showModal();return}
 await send('accept')
};
$('cancel').onclick=()=>$('confirm').close();
$('end').onclick=()=>{$('confirm').close();if(cur?.code===confirmCode)send('end')};
entry.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('reply').requestSubmit()}};
$('reply').onsubmit=e=>{
 e.preventDefault();const text=entry.value.trim();
 if(/护照|身份证|证件|护照号码|passport|id card|sk-[\w-]{8}|@|\d{6}/i.test(text.normalize('NFKC'))){toast('请移除个人信息或密钥。');return}
 if(text)send('say',text)
};
async function send(path,text){
 if(!cur||sending)return;
 const owner=session,code=cur.code;sending=true;mode();
 try{
  await api(path,{code,text});
  if(cur?.code===code&&path==='say'&&entry.value.trim()===text){entry.value='';$('draftnote').textContent=''}
  if(path==='accept')filter='all';
  last='';await poll()
 }catch(e){if(session===owner)toast(e.message)}finally{if(session===owner){sending=false;mode()}}
}
async function poll(){
 if(!session||fetching)return;
 const owner=session;
 fetching=true;
 try{
  const data=await api('queue',{});online=true;
  $('live').textContent='接待在线';$('live').classList.remove('wait');
  const sig=JSON.stringify(data.requests);
  if(last!==sig){
   last=sig;rows=data.requests;
   for(const key of drafts.keys())if(!rows.some(r=>r.code===key))drafts.delete(key);
   if(!cur&&rows.length)filter='all';
   select(rows.find(r=>r.code===cur?.code)||rows.find(r=>r.status==='waiting')||rows[0]||null)
  }
 }catch{if(session===owner){online=false;$('live').textContent='连接中断';$('live').classList.add('wait')}}
 finally{if(session===owner){fetching=false;mode()}}
}
async function health(){
 if(!session)return;
 const owner=session;
 try{
  const s=await api('status'),t=s.metrics;cloud=s.cloud;
  $('model').textContent=s.model==='lookup'?'资料检索':s.model;
  $('health').textContent=cloud?(t.inflight?'推理中':t.last==='ok'?'请求成功':t.last==='standby'?'已配置':'上次请求失败'):'本地模式';
  $('usage').textContent=t.ok+' / '+t.requests;
  $('latency').textContent=t.lastMs!=null?(t.lastMs/1000).toFixed(1)+'s':'—';
  $('backup').textContent=s.local?'Qwen':'资料卡';
  mode()
 }catch{if(session===owner)$('health').textContent='连接中断'}
}
function clearDesk(){
 rows=[];cur=null;cards=[];drafts.clear();cat=filter='all';
 last=thinking=entry.value=$('search').value='';
 cloud=fetching=sending=online=false;confirmCode=null;
 kb.replaceChildren();flow.replaceChildren();tickets.replaceChildren();
 for(const id of ['gtitle','topic','duration','draftnote','nCards','matches','state','model','usage','latency','backup','health','toast'])$(id).textContent='';
 $('live').classList.remove('wait');$('live').textContent='连接中';
 $('toast').hidden=true;clearTimeout(toastTimer);
 $('chat').hidden=$('mini').hidden=true;$('idle').hidden=false;
 $('count').textContent='00';$('numActive').textContent=$('numWait').textContent='0'
}
tick();setInterval(tick,1000);
