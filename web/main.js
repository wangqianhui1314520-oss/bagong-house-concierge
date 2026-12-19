'use strict';
const $=id=>document.getElementById(id), desk=document.body.classList.contains('desk');
const paths={
 mic:'M8 6a4 4 0 0 1 8 0v6a4 4 0 1 1-8 0ZM5 11v1a7 7 0 0 0 14 0v-1M12 19v3M9 22h6',
 sound:'M3 9h4l5-5v16l-5-5H3ZM16 8c2 2 2 6 0 8M19 5c4 4 4 10 0 14',
 close:'M5 5l14 14M5 19 19 5',
 wave:'M2 10v4m5-8v12m5-15v18m5-14v10m5-7v4',
 globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2c-6 5-6 15 0 20 6-5 6-15 0-20Z',
 bell:'M2 19h20M3 16a9 9 0 0 1 18 0ZM12 7V4m-2 0h4M1 16h22',
 next:'M9 5l7 7-7 7', arrow:'M3 12h17m-7-7 7 7-7 7',
 send:'M12 20V4m-7 7 7-7 7 7',
 reset:'M3 12a9 9 0 1 0 2-6M3 3v5h5',
 stay:'M4 7h16a1 1 0 0 1 1 1v11H3V8a1 1 0 0 1 1-1ZM9 7V4h6v3M7 7v12M17 7v12M6 19v2m12-2v2',
 amenities:'M3 7h14v6a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6ZM17 9h2a3 3 0 0 1 0 6h-2M2 21h17M8 2v2m4-2v2',
 nearby:'M8 21 2 18V4l6 3 8-4 6 3v14l-6-3ZM8 7v14M16 3v14',
 travel:'M5 17V5Q5 2 12 2T19 5V17Q19 19 16 19H8Q5 19 5 17ZM5 6H19M5 12H19M12 6V12M8 15.5h1m6 0h1M8 19l-3 3m11-3 3 3',
 history:'M2 8 12 2l10 6ZM4 11v7m5-7v7m6-7v7m5-7v7M3 18h18M2 21h20',
 star:'M11 2q0 9-9 10 9 1 9 10 0-9 9-10-9-1-9-10ZM19 2v5m-2.5-2.5h5',
 shield:'M12 2l8 3v6q0 7-8 11-8-4-8-11V5ZM8 12l3 3 5-6',
 book:'M12 6c-3-2-6-2-10-2v14q7-1 10 2 3-3 10-2V4q-7 0-10 2ZM12 6v14',
 link:'M13 4h7v7M20 4 10 14m0-9H4v15h15v-6',
 chat:'M4 5h16v11H9l-5 4V5Z',
 sun:'M12 4V2m0 20v-2m8-8h2M2 12h2m13.7-5.7 1.4-1.4M4.9 19.1l1.4-1.4m0-11.4L4.9 4.9m14.2 14.2-1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
 moon:'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z'
};
function icon(k){const s=document.createElementNS('http://www.w3.org/2000/svg','svg'),p=document.createElementNS(s.namespaceURI,'path');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');p.setAttribute('d',paths[k]);s.append(p);return s}
function el(tag,cls='',txt=''){const n=document.createElement(tag);n.className=cls;n.textContent=txt;return n}
function btn(text,fn,cls=''){const b=el('button',cls,text);b.type='button';b.onclick=fn;return b}
function label(n,name){n.title=name;n.setAttribute('aria-label',name)}
let model='',cloud=false,generation=0,ongoing=null;
let en=false,ai=false,busy=false,filter='',topics=[],historyLog=[],previous='',ticket=null,queue=[],lastQueue='',deskReady=false;
const L=(zh,eng)=>en?eng:zh;
function warn(msg=''){$('warning').textContent=msg}
function errorText(code){
 if(code==='blocked')return L('请删除密码、证件信息、长号码或邮箱后重试。','Please remove passwords, ID details, long numbers or email addresses.');
 if(code==='too_long')return L('内容太长了，请缩短到 300 字以内再试。','That message is too long. Please keep it within 300 characters.');
 if(code==='empty')return L('请先输入内容再发送。','Please type something before sending.');
 if(code==='slow_down')return L('操作太频繁，请稍等片刻再试。','Too many requests. Please wait a moment and try again.');
 return L('连接未完成，请稍后重试。','Couldn’t connect. Please try again.');
}
function showError(e){warn(errorText(e&&e.message))}
async function request(route,data,account,signal){
 const headers=account==null?{}:{'X-Account':String(account)};
 const options={headers,cache:'no-store',signal};
 if(data!==undefined){headers['Content-Type']='application/json';options.method='POST';options.body=JSON.stringify(data)}
 const r=await fetch('/'+route,options);
 const value=await r.json();if(!r.ok)throw Error(value.error||'invalid');return value;
}
function isPrivate(s){
 s=s.normalize('NFKC').toLowerCase();
 if(/(?:我的|登录|账号|新|旧)?密码\s*(?:是|为|[:=])\s*[a-z0-9!#$%^&*_-]{3,}|\b(?:my |current |new )?password\s*(?:is\b|[:=])\s*\S{3,}/.test(s))return true;
 const spoken=s.replace(/\b(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)\b/g,'0').replace(/[\s,，。./、-]/g,'');
 if(/[零〇幺两一二三四五六七八九\d]{6}/.test(spoken)||/我住在?\s*[零一二三四五六七八九幺〇\d]{3,}|(?:房号|房间号)[是为叫：:\s]*[零一二三四五六七八九幺〇\d]|[零一二三四五六七八九幺〇]{3,}号房|my (?:room|number) is|room (one|two|three|four|five|six|seven|eight|nine)\b/.test(s))return true;
 const compact=s.replace(/[^a-z0-9\u4e00-\u9fff]/g,'');
 return /sk-[\w-]{8}|电话是|手机号是|我叫|我的名字|我的房号|房间号是|my (?:name|room number|phone number) is|(?:房间|房号|room\s*(?:no\.?|#)?)\s*\d{3,5}|(?:[\d\s-]{3,})号房|https?:\/\/|[a-z\d_-]{27,}/.test(s)||/\d{6}|[a-z]{1,3}\d{5}|[零〇一二三四五六七八九]{7}|护照|身份证|证件|通行证|驾驶证|passport|idcard|idnumber|nationalid/.test(compact)||/\d(?:[^a-z0-9]{0,4}\d){6}|@/.test(s)
}
const flow=$('flow'),input=$('entry'),suggestions=$('suggest'),state=$('state');
const voice=makeVoice(),guest=makeGuest();
$('send').append(icon('send'));
function lock(v){busy=v;$('call').disabled=v;$('send').disabled=v;input.disabled=v;if($('heroMic'))$('heroMic').disabled=v;if(!desk){$('transfer').disabled=v&&!pending();$('reset').disabled=false;$('story').disabled=v||!!ticket}}
function bubble(text,mine=false){const b=el('div',mine?'msg mine':'msg',text);flow.append(b);return b}
function info(txt){flow.append(el('div','info',txt))}
function bottom(){flow.scrollTop=flow.scrollHeight}
function pending(){const t=historyLog.at(-1);return !!t?.text&&!t.reply&&!ticket}
function status(){
 state.textContent=ticket?(ticket.status==='active'?L('已接入','Connected'):L('等待接入','Waiting')):(cloud?(pending()?L('Kimi · 正在思考','Kimi · Thinking'):'Kimi K3.1 Pro'):(ai?L('千问 · 本地运行','Qwen · Local'):L('资料检索','Guide only')));
 state.classList.toggle('wait',ticket?ticket.status!=='active':!ai)
}
// 前台就绪后，住客页顶部出现麦克风：点开就是同一个贾维斯语音对话（本机识别 + Kimi 回答 + 粒子球）。
function voiceCta(){
 const cta=$('voiceCta');if(!cta)return;
 cta.hidden=!deskReady||!!ticket;
 const b=$('heroMic');
 b.disabled=busy;
 b.replaceChildren(icon('mic'),el('span','',L('和贾维斯语音对话','Talk with Jarvis')));
 label(b,L('开始语音对话','Start a voice chat'));
 $('deskState').textContent=deskReady?L('前台在线 · 可直接开口问','Front desk online · Just speak'):''
}
function shell(){
 voice.labels();
 guest.labels();
 document.documentElement.lang=en?'en':'zh-CN';
 $('home').replaceChildren(icon('chat'),el('span','',L('问答助手','Guest guide')));
 $('lang').replaceChildren(icon('globe'),el('span','',L('English','中文')));
 const dark=window.themeNow()==='dark';
 $('theme').replaceChildren(icon(dark?'sun':'moon'));
 $('theme').setAttribute('aria-pressed',dark);
 label($('theme'),dark?L('切换到浅色','Switch to light theme'):L('切换到深色','Switch to dark theme'));
 $('transfer').replaceChildren(icon('bell'),el('span','',ticket?L('结束人工','End chat'):L('转前台','Front desk')));
 $('welcome').textContent=L('住进老汉口','Welcome to Hankou');
 $('sub').textContent=L('从红砖转角，开始今天的漫步。','Your stay starts at the red-brick corner.');
 $('credit').textContent=L('AI 辅助绘制','AI-assisted illustration');
 $('story').replaceChildren(icon('sound'),el('span','',L('老楼语音导览','Audio tour')));
 $('story').disabled=busy||!!ticket;
 $('gtitle').textContent=ticket?L('前台对话','Front desk'):L('住客助手','Guest guide');
 $('reset').replaceChildren(icon('reset'));$('reset').hidden=!!ticket;
 label($('reset'),L('新对话','Start over'));label($('send'),L('发送','Send'));
 input.placeholder=ticket?L('给前台留言…','Write to the front desk…'):L('输入问题，或点右侧说话…','Type or use voice…');
 label(input,ticket?L('给前台留言','Message the front desk'):L('输入问题','Ask a question'));
 $('privacy').replaceChildren(icon('shield'),cloud&&!ticket?L('语音在本机识别，问题文字发给 Kimi。请勿透露个人信息。','Local audio. Text goes to Kimi. Don’t share personal details.'):L('请勿输入姓名、房号、证件、电话等个人信息','Please don’t share names, room numbers, ID or contact details.'));
 $('demo').textContent=L('比赛演示 · 住宿须知为自拟示例，非酒店实际承诺。','Demo only. Sample policies, not official hotel terms.');
 status();voiceCta()
}
const cats={stay:['入住','Stay'],amenities:['设施','Facilities'],nearby:['周边','Nearby'],travel:['交通','Transit'],history:['历史','History']};
function guide(){
 flow.className='introview'+(filter?' browse':'');
 if(!filter)flow.append(el('p','lead',L('您好，今天想了解什么？','Hello! How can I help you today?')));
 const categories=el('div','categories');
 for(const [k,v] of Object.entries(cats)){
  const b=btn(L(...v),()=>{filter=filter===k?'':k;render()});b.prepend(icon(k));b.classList.toggle('active',filter===k);b.setAttribute('aria-pressed',filter===k);categories.append(b)
 }
 const section=el('div'),title=el('div','label',filter?L(...cats[filter])+L('问答',' guide'):L('大家都在问','Popular questions'));title.prepend(icon('star'));
 if(filter)title.append(btn(L('返回热门','Popular questions'),()=>{filter='';render()},'other'));
 const list=el('div','questions');section.append(title,list);flow.append(categories,section);
 const shown=filter?topics.filter(t=>t.category===filter):['checkin','breakfast','nearby','metro'].map(k=>topics.find(t=>t.id===k));
 for(const t of shown.filter(Boolean)){
  const text=en?t.en:t.zh,b=btn(text,()=>ask(text),'askTopic'),row=el('div','questionRow');
  b.append(icon('next'));row.append(b,guest.favorite(t));list.append(row)
 }
 flow.scrollTop=0
}
function author(text){
 const w=el('div','who'),mark=el('img');mark.src='/logo.svg';mark.alt='';w.append(mark,text);flow.append(w);return w
}
function words(r,english=r.lang==='en'){
 if(r.provider==='kimi-k3.1-pro'&&r.answer&&english===(r.lang==='en'))return r.answer;
 return r.cards.map(c=>english?c.answerEn:c.answerZh).join(' ')||
  (english?'I don’t have confirmed information about that. Would you like to speak to the front desk?':'这件事还没有确切资料。您可以转前台，请工作人员帮您确认。')
}
function readButton(who,r,english){
 const button=btn('',()=>voice.replay(words(r,english),english?'en':'zh',button),'read');
 button.replaceChildren(icon('sound'),L('朗读','Listen'));
 who.append(button)
}
function answer(turn){
 const r=turn.reply;
 bubble(turn.text,true);
 if(!r){
  if(turn.live){
   author('Kimi K3.1 Pro · '+L('正在回答','Answering'));
   bubble(turn.live).classList.add('streaming');return
  }
  author(cloud?L('Kimi 正在查阅资料…','Kimi is checking the guide…'):L('正在查询…','Checking the guide…')).classList.add('thinking');
  const c=turn.preview?.cards?.[0];
  if(c){
   const preview=el('div','msg quick');
   preview.append(el('small','',L('本地资料预览 · ','Local preview · ')+(turn.preview.lang==='en'?c.sourceEn:c.source)),el('p','',turn.preview.lang==='en'?c.answerEn:c.answerZh));flow.append(preview)
  }
  return
 }
 if(r.failed){info(errorText(r.reason));return}
 const english=turn.translation??(r.lang==='en');
 const generated=r.provider==='kimi-k3.1-pro'&&r.answer&&english===(r.lang==='en');
 if(generated){
  const who=author('Kimi K3.1 Pro · '+L('AI 生成','AI answer'));
  who.append(btn(english?'中文':'English',()=>{turn.translation=!english;render()},'other'));
  readButton(who,r,english);
  const b=bubble(r.answer);b.lang=r.lang;
  for(const card of r.cards){
   const d=el('details','evidence'),head=el('summary','source',english?card.sourceEn:card.source);
   const body=el('div','evidenceText',english?card.answerEn:card.answerZh);head.prepend(icon('book'));d.append(head,body);
   if(card.url){const a=el('a','outside',english?'Read source ↗':'查看原文 ↗');a.href=card.url;a.target='_blank';a.rel='noopener noreferrer';body.append(a)}
   b.append(d)
  }
  return
 }
 const aiMethod=r.trace.some(t=>t.method==='ai');
 if(cloud&&r.state&&!['guide','ok','unknown'].includes(r.state))info(L('本次已改用本地资料，请以卡片出处为准。','Using the local guide for this answer.'));
 const who=author(aiMethod?L('千问 AI · 资料匹配','Qwen AI · Guide match'):L('巴公房子 · 资料检索','Bagong House · Guest guide'));
 readButton(who,r,english);
 if(!r.cards.length){
  const b=bubble(words(r,english));
  b.append(btn(english?'Front desk':'转前台',handoff,'source'));return
 }
 who.append(btn(english?'中文':'English',()=>{turn.translation=!english;render()},'other'));
 for(const card of r.cards){
  const msg=bubble(english?card.answerEn:card.answerZh);msg.lang=english?'en':'zh-CN';
  const src=el(card.url?'a':'span','source',(english?card.sourceEn:card.source));
  src.prepend(icon(card.url?'link':'book'));
  if(card.url){src.href=card.url;src.target='_blank';src.rel='noopener noreferrer'}
  msg.append(src)
 }
}
function showTicket(){
 info(desk?(ticket.status==='active'?'正在与住客交流。请勿索要证件、电话或支付信息。':'仅收到匿名主题。可直接回复，或先点「接入」。'):L('前台演示席 · 仅转交咨询主题，不转发问答原文。可在下方留言。','Demo front desk · Only the topic is shared, not your earlier messages. You can write below.'));
 for(const m of ticket.messages){
  if(m.desk!==desk)author(desk?'住客':L('前台 · 人工回复','Front desk · Staff'));
  bubble(m.message,m.desk===desk)
 }
 if(!desk&&ticket.status==='waiting')info(L('请求已送达，请等待前台接入。','Your request is in the queue. Please wait for a staff member.'));
 if(!desk&&ticket.status==='active'&&!ticket.messages.some(m=>m.desk))info(L('前台已接入。','A staff member has joined.'));
}
function render(){
 flow.replaceChildren();suggestions.replaceChildren();flow.className='';
 document.body.classList.toggle('chat',!!(ticket||historyLog.length));
 shell();
 if(ticket){$('gtitle').textContent+=' · '+ticket.number;showTicket();bottom();return}
 if(!historyLog.length){guide();return}
 for(const turn of historyLog){
  if(turn.notice){info(turn.notice);continue}
  answer(turn);
  if(turn.reply)guest.offer(flow,turn.text)
 }
 const follow=previous&&topics.find(t=>t.id===previous)?.category==='history'?
   [['restoration','木门的故事','Old doors'],['opening','酒店开业','Hotel opening'],['architecture','大小巴公','Two buildings']]:
   [['breakfast','早餐','Breakfast'],['wifi','Wi-Fi','Wi-Fi'],['luggage','行李寄存','Bags'],['history','老楼历史','History']];
 suggestions.append(btn(L('全部问题','All topics'),reset));
 for(const [k,cn,eng] of follow)if(previous!==k)suggestions.append(btn(L(cn,eng),()=>topic(k)));
 bottom()
}
function reset(){if(ticket)return;voice.leave();ongoing?.abort();generation++;lock(false);historyLog=[];filter='';previous='';warn();input.value='';render()}
function clearGuestSession(){
 document.querySelector('#tour[open]')?.dispatchEvent(new Event('cancel',{cancelable:true}));
 const last=ticket;
 ticket=null;reset();
 if(last)request('end',{code:last.code}).catch(()=>{})
}
function language(value){
 voice.stopReplay();en=value==='en';
 for(const t of historyLog)if(t.reply)t.translation=en;
 warn();render()
}
function topic(k){const t=topics.find(v=>v.id===k);if(t)ask(en?t.en:t.zh)}
async function streamAnswer(payload,onDelta,signal){
 const res=await fetch('/stream',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal});
 if(!res.ok)throw Error((await res.json()).error||'invalid');
 const reader=res.body.getReader(),decoder=new TextDecoder();
 let tail='';
 try{
  while(true){
   const {done,value}=await reader.read();
   tail+=decoder.decode(value,{stream:!done});
   const lines=tail.split('\n');tail=lines.pop();
   for(const line of lines){
    if(!line)continue;
    const event=JSON.parse(line);
    if(event.type==='delta')onDelta(event.text,event.lang);
    else if(event.type==='done')return event.reply
   }
   if(done)throw Error('truncated')
  }
 }finally{reader.releaseLock()}
}
function wantsDesk(text){
 const s=text.toLowerCase().replace(/[\s,，!！?？.。]+$/,'').replace(/^(?:请问|你好|您好)[，,\s]*/,'');
 return /^(?:请|麻烦|能否|能不能|可以|能)?(?:帮我|给我|我想|我要|帮忙)?(?:转接到|转到|转接|转|找|联系|接通|呼叫|叫|接)?(?:一下)?(?:人工|人工服务|人工客服|前台|前台服务|前台工作人员)(?:吗|吧|一下)?$/.test(s)||
 /^(?:(?:please |can i |could i |may i |i(?:'d like| want) to |can you |could you )*(?:(?:talk|speak) (?:to|with) |call |(?:connect|transfer) me to )?(?:the |a )?(?:front desk|reception(?:ist)?|human|person|staff member)(?: please)?)$/.test(s)
}
async function ask(text,speech=null){
 if(!text||busy||ticket)return;
 if(isPrivate(text)){input.value='';showError(Error('blocked'));return}
 voice.stopReplay();
 if(wantsDesk(text)){input.value='';await handoff(/[\u4e00-\u9fff]/.test(text)?'zh':'en');return}
 warn();input.value='';
 const nonce=++generation,turn={text};ongoing=new AbortController();
 historyLog.push(turn);if(historyLog.length>24)historyLog.shift();lock(true);render();
 const payload={text,previous,lang:en?'en':'zh'};
 try{
  if(cloud){
   try{
    const quick=await request('preview',payload);
    if(nonce!==generation)return;
    if(quick.cards.length){turn.preview=quick;render();speech?.preview(quick)}
   }catch{}
  }
  if(nonce!==generation)return;
  const reply=await streamAnswer(payload,(piece,lang)=>{
   if(nonce!==generation)return;
   turn.live=(turn.live||'')+piece;
   const line=flow.querySelector('.streaming');
   if(line){line.textContent=turn.live;bottom()}else render();
   speech?.delta(piece,lang)
  },ongoing.signal);
  if(nonce!==generation)return;
  turn.reply=reply;previous=reply.cards.at(-1)?.id||'';return reply;
 }catch(e){if(nonce===generation){turn.reply={failed:true,reason:e&&e.message};showError(e)}}
 finally{if(nonce===generation){ongoing=null;lock(false);render();if(!speech&&innerWidth>820)input.focus()}}
}
function cancelPending(){
 if(pending()){
  ongoing?.abort();ongoing=null;
  generation++;const t=historyLog.pop();previous=t.preview?.cards?.at(-1)?.id||'';
  if(t.preview?.cards.length)historyLog.push({...t,reply:t.preview});
  lock(false);render()
 }
}
async function handoff(requested){
 if(desk)return;
 voice.leave();cancelPending();
 if(busy)return;
 warn();lock(true);const epoch=generation;
 try{
  if(ticket){await request('end',{code:ticket.code});if(epoch===generation)leave()}
  else{
   const joined=await request('join',{topic:previous,lang:typeof requested==='string'?requested:en?'en':historyLog.at(-1)?.reply?.lang});
   if(epoch!==generation){request('end',{code:joined.code}).catch(()=>{});return}
   ticket=joined;input.value='';render()
  }
 }catch(e){if(epoch===generation){if(e.message==='expired')leave();else showError(e)}}
 finally{if(epoch===generation)lock(false)}
}
function leave(){ticket=null;input.value='';historyLog.push({notice:L('本次前台对话已结束，消息已清除。','Front desk chat ended. Messages have been deleted.')});render()}
let polling=false;
async function poll(){
 if(polling||(!desk&&(!ticket||busy)))return;
 polling=true;const code=ticket.code;
 try{
  {
   const t=await request('read',{code});
   if(ticket?.code===code&&(ticket.status!==t.status||ticket.messages.length<t.messages.length)){ticket={...t,code};render()}
  }
 }catch(e){if(ticket?.code===code){if(e.message==='expired')leave();else showError(e)}}
 finally{polling=false}
}
$('composer').onsubmit=async e=>{
 e.preventDefault();const text=input.value.trim();if(!text||busy)return;
 if(!ticket){if(!desk)await ask(text);return}
 if(isPrivate(text)){input.value='';showError(Error('blocked'));return}
 warn();lock(true);const epoch=generation;
 try{
  const code=ticket.code,t=await request('say',{code,text});
  if(code===ticket?.code){input.value='';ticket={...t,code};render()}
 }catch(e){if(epoch===generation)showError(e)}
 finally{if(epoch===generation)lock(desk&&!ticket)}
};
async function updateStatus(){
 const data=await request('status');
 ({ai,cloud,model}=data);voice.update(data.voice);
 deskReady=!!data.deskReady;voiceCta();
}
async function init(){
 {
  $('lang').onclick=()=>guest.setLang(en?'zh':'en');
  $('theme').onclick=()=>window.toggleTheme();
  document.addEventListener('themechange',shell);
  $('home').onclick=reset;
  $('story').onclick=()=>window.openTour();$('reset').onclick=reset;$('transfer').onclick=handoff;
  if($('heroMic'))$('heroMic').onclick=()=>$('call').click();
  render();guest.init();
  try{topics=await request('topics');await updateStatus()}catch(e){showError(e)}
  render();setInterval(async()=>{try{await updateStatus()}catch{ai=false}if(!ticket)status()},15000)
 }
 setInterval(poll,900)
}
init();
