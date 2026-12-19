'use strict';
// A session owns its timers and fetches. Discard late replies from a previous login.
let session=null,setup=false;
const errors={
 invalid_username:'请使用 2–24 位员工账号，例如 前台01 或 100086。',
 weak_password:'密码须为 8–128 位，请选择不易猜测的密码。',
 taken:'账号已被使用。',credentials:'员工账号或密码不正确。',slow_down:'尝试次数过多，请稍后重试。',
 invalid:'内容有误，请核对后重试。',unauthorized:'登录已失效，请重新登录。',setup_closed:'前台已初始化，请登录。',
 empty:'请先输入内容再发送。',too_long:'内容太长了，请缩短到 300 字以内再试。',
 blocked:'请删除证件、号码或密钥等敏感内容。',conflict:'记录已更新，请刷新后重试。'
};
const offline='暂时无法连接服务，请检查本机服务后重试。';
async function request(path,body,owner=null){
 const headers={};
 const options={headers,cache:'no-store',credentials:'same-origin'};
 if(owner){
  options.signal=owner.controller.signal;
  headers['X-Account']=String(owner.user.id)
 }
 if(body!==undefined){
  headers['Content-Type']='application/json';
  options.method='POST';options.body=JSON.stringify(body)
 }
 let res,data;
 try{
  res=await fetch('/'+path,options);
  data=await res.json().catch(()=>null)
 }catch{throw Error(offline)}
 if(owner&&owner!==session)throw Error(errors.unauthorized);
 if(!res.ok||!data){
  const code=data?.error;
  const expired=code==='unauthorized'||((res.status===401||res.status===403)&&code!=='credentials');
  if(owner&&expired)lock(false,errors.unauthorized);
  const message=errors[code]||(res.status===422?errors.blocked:res.status===404?'记录已结束或不存在。':offline);
  throw Object.assign(Error(message),{code,status:res.status})
 }
 return data
}
function api(path,body){
 if(!session)throw Error(errors.unauthorized);
 return request(path,body,session)
}
function badge(id,count,label){
 const n=$(id);
 n.hidden=!count;n.textContent=count||'';n.title=count?count+' 项'+label:''
}
function showView(id){
 if(!session)return;
 for(const b of $('tabs').children){
  const active=b.dataset.view===id;
  $(b.dataset.view).hidden=!active;
  b.setAttribute('aria-pressed',String(active))
 }
 if(id==='desk'){if(cur)flow.scrollTop=flow.scrollHeight}
 else{
  if(id==='orders'){
   if(snapshot?.stats.pending&&group==='all'&&
      snapshot.orders.some(o=>o.id===selected&&groupOf(o.status)==='closed')){
    selected=null;$('jobList').scrollTop=0
   }
   renderOrders()
  }
  refreshOrders()
 }
}
for(const b of $('tabs').children)b.onclick=()=>showView(b.dataset.view);
function lock(needsSetup,message=''){
 const old=session;session=null;
 if(old){old.timers.forEach(clearInterval);old.controller.abort()}
 for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
 for(const form of document.forms)form.reset();
 for(const id of ['desk','orders','stats','tabs','accountNav','retrySession'])$(id).hidden=true;
 for(const id of ['staffLabel','accountName','editQuestion','editError','passwordError','lenZh','lenEn'])$(id).textContent='';
 clearDesk();clearOrders();
 editing=null;publishing=false;
 $('authOrb').append($('orb'));$('orb').dataset.mode='idle';
 $('access').hidden=$('publicTitle').hidden=false;
 setup=needsSetup;
 $('accessTitle').textContent=setup?'初始化前台':'员工登录';
 $('staffForm').hidden=false;
 $('codeLabel').hidden=$('nameHint').hidden=$('setupCode').disabled=!setup;
 $('setupCode').required=setup;
 $('staffName').placeholder=setup?'例如：前台01 或 100086':'请输入员工账号';
 $('staffPassword').autocomplete=setup?'new-password':'current-password';
 $('staffPassword').placeholder=setup?'设置密码，8–128 位':'请输入密码';
 $('loginError').textContent=message;
 $('signIn').textContent=setup?'创建账号并登录':'登录工作台';
 $('signIn').disabled=false
}
function openDesk(data){
 if(!data.user||data.user.role!=='staff'){lock(data.needsSetup);return}
 $('staffForm').reset();$('loginError').textContent='';
 $('access').hidden=$('publicTitle').hidden=true;
 $('staffLabel').textContent=$('accountName').textContent=data.user.username;
 $('tabs').hidden=$('accountNav').hidden=false;
 $('orbHome').append($('orb'));
 const owner=session={user:data.user,controller:new AbortController(),timers:[]};
 showView('desk');select(null);library();
 for(const [fn,delay] of [[poll,1000],[health,5000],[refreshOrders,3000],[refreshCards,12000]]){
  let busy=false;
  const run=async()=>{
   if(owner!==session||busy)return;
   busy=true;
   try{await fn()}finally{busy=false}
  };
  owner.timers.push(setInterval(run,delay));run()
 }
}
async function bootstrap(){
 $('accessTitle').textContent='正在连接…';
 $('staffForm').hidden=$('retrySession').hidden=true;
 try{openDesk(await request('session'))}
 catch{$('accessTitle').textContent='服务未连接';$('retrySession').hidden=false}
}
$('retrySession').onclick=bootstrap;
function staffNameError(name){
 if(!name)return '请填写员工账号，例如 前台01。';
 if(name.length<2||name.length>24)return '员工账号须为 2–24 位，例如 前台 或 admin。';
 if(/^sk-/i.test(name)||/\d{11}/.test(name.replace(/[-_]/g,'')))return '请用员工账号或 2–10 位工号，不要用手机号、证件号或密钥。';
 if(!/^[A-Za-z0-9_\-\u4e00-\u9fff]+$/.test(name)||!/[A-Za-z0-9\u4e00-\u9fff]/.test(name))return '员工账号支持汉字、字母、数字、下划线和短横线，不含空格，例如 前台01。';
 return ''
}
for(const field of ['staffName','setupCode','staffPassword']){
 $(field).addEventListener('input',()=>{$('loginError').textContent='';$(field).removeAttribute('aria-invalid')})
}
$('staffForm').onsubmit=async e=>{
 e.preventDefault();
 if($('signIn').disabled||session)return;
 const username=$('staffName').value.normalize('NFKC').trim(),password=$('staffPassword').value;
 const payload={username,password};
 const error=$('loginError');error.textContent='';
 const invalid=(field,why)=>{error.textContent=why;$(field).setAttribute('aria-invalid','true');$(field).focus()};
 const problem=staffNameError(username);
 if(problem)return invalid('staffName',problem);
 if(setup){
  payload.code=$('setupCode').value.normalize('NFKC').replace(/[\s-]/g,'');
  if(!/^[a-f0-9]{12}$/i.test(payload.code))return invalid('setupCode','激活码为 12 位数字和字母 A–F。请只粘贴最新的激活码。')
 }
 if(!password.trim()||Array.from(password).length<8)return invalid('staffPassword','密码至少需要 8 位，请重新填写。');
 $('signIn').disabled=true;
 try{openDesk(await request(setup?'auth/setup':'auth/login',payload))}
 catch(err){
  if(err.code==='setup_closed')lock(false,err.message);
  else if(setup&&err.code==='credentials')invalid('setupCode','激活码不匹配或已过期。请重新运行「查看前台激活码.cmd」，只填最新的码。');
  else error.textContent=err.message
 }finally{$('signIn').disabled=false}
};
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close();
$('account').onclick=()=>{
 $('changePassword').reset();$('passwordError').textContent='';
 $('change').disabled=$('logout').disabled=false;
 $('profile').showModal()
};
$('profile').onclose=()=>$('changePassword').reset();
$('profile').oncancel=e=>{if($('change').disabled)e.preventDefault()};
function busyProfile(value){
 $('profile').querySelector('[data-close]').disabled=$('logout').disabled=$('change').disabled=value
}
$('logout').onclick=async()=>{
 const owner=session;
 busyProfile(true);
 try{
  const data=await api('auth/logout',{});
  lock(data.needsSetup,'已退出登录。')
 }catch(e){
  if(owner===session)$('passwordError').textContent='退出失败，请检查连接后重试。'
 }finally{busyProfile(false)}
};
$('changePassword').onsubmit=async e=>{
 e.preventDefault();
 const owner=session,password=$('oldPassword').value,newPassword=$('newPassword').value;
 const msg=$('passwordError');msg.textContent='';
 if(newPassword!==$('repeatPassword').value){msg.textContent='两次新密码不一致。';return}
 if(newPassword===password){msg.textContent='新密码与当前密码相同。';return}
 busyProfile(true);
 try{
  const data=await api('auth/password',{password,newPassword});
  if(!data.user||data.user.id!==owner.user.id){lock(false,'密码已更新，请重新登录。');return}
  $('profile').close();toast('密码已更新。')
 }catch(err){if(owner===session)msg.textContent=err.code==='credentials'?'当前密码不正确。':err.message}
 finally{busyProfile(false)}
};

// Topics are shared across desks. Never replace an in-progress edit during polling.
let editing=null,publishing=false;
function updateCards(list){
 const known=new Map(cards.map(c=>[c.id,c]));
 const next=list.map(c=>(known.get(c.id)?.revision??0)>(c.revision??0)?known.get(c.id):c);
 if(!cards.length||JSON.stringify(next)!==JSON.stringify(cards)){
  cards=next;library(true)
 }
}
async function refreshCards(){
 const owner=session;
 try{updateCards(await api('topics'))}
 catch{if(session===owner&&!cards.length)kb.replaceChildren(make('div','empty','知识库未连接，正在重试…'))}
}
function countAnswers(){
 for(const lang of ['Zh','En'])$('len'+lang).textContent=$('answer'+lang).value.length+' / 300'
}
for(const id of ['answerZh','answerEn'])$(id).oninput=()=>{
 countAnswers();
 $('resetCard').textContent='恢复默认'
};
function editCard(card){
 if(!card.demo||!session||publishing)return;
 editing=card;
 $('editQuestion').textContent=card.zh+(card.en?' · '+card.en:'');
 $('answerZh').value=card.answerZh;$('answerEn').value=card.answerEn;countAnswers();
 $('resetCard').textContent='恢复默认';$('resetCard').hidden=!card.edited;
 $('publish').disabled=$('resetCard').disabled=false;
 $('reloadCard').hidden=true;$('editError').textContent='';
 if(!$('editor').open)$('editor').showModal()
}
$('editor').oncancel=e=>{if(publishing)e.preventDefault()};
$('editor').onclose=()=>{editing=null;$('publishForm').reset()};
$('reloadCard').onclick=async()=>{
 const original=editing;
 try{
  const list=await api('topics');
  if(original!==editing)return;
  updateCards(list);
  const latest=cards.find(c=>c.id===original.id);
  if(latest)editCard(latest);else $('editor').close()
 }catch(e){if(original===editing)$('editError').textContent=e.message}
};
async function saveCard(reset){
 if(!editing?.demo||publishing)return;
 const owner=session;
 const payload={id:editing.id,revision:editing.revision??0};
 if(reset)payload.reset=true;
 else{
  payload.answerZh=$('answerZh').value.trim();payload.answerEn=$('answerEn').value.trim();
  if(!payload.answerZh||!payload.answerEn){$('editError').textContent='请填写中英文答复。';return}
 }
 publishing=$('resetCard').disabled=$('publish').disabled=true;
 $('editor').querySelector('[data-close]').disabled=true;
 try{
  const {card}=await api('knowledge',payload);
  updateCards(cards.map(c=>c.id===card.id?{...card,keywords:c.keywords}:c));
  $('editor').close();toast(reset?'已恢复默认答复。':'已发布双语答复。')
 }catch(e){
  if(session!==owner)return;
  if(e.status===409){
   $('editError').textContent='另一个前台已更新这条答复。请先复制要保留的文字，再载入最新版本。';
   $('reloadCard').hidden=false
  }else $('editError').textContent=e.message
 }finally{
  publishing=false;
  $('editor').querySelector('[data-close]').disabled=false;
  $('publish').disabled=$('resetCard').disabled=!$('reloadCard').hidden
 }
}
$('publishForm').onsubmit=e=>{e.preventDefault();saveCard(false)};
$('resetCard').onclick=()=>{
 if($('resetCard').textContent==='确认恢复')saveCard(true);
 else{$('resetCard').textContent='确认恢复';$('editError').textContent='将用默认答复替换已发布的中英文内容，请再次确认。'}
};

// Work orders contain no guest information; only service type, quantity, progress and rating.
const kinds={towel:'加送毛巾',water:'加送饮用水',pillow:'加送枕头',cleaning:'客房清洁',repair:'设施报修',late_checkout:'延迟退房'};
const orderLabel=o=>kinds[o.kind]+(['water','towel','pillow'].includes(o.kind)?' × '+o.qty:'');
const states={pending:'待接单',accepted:'已接单',working:'处理中',done:'已完成',cancelled:'已取消'};
const transitions={pending:['accepted','接单'],accepted:['working','开始处理'],working:['done','完成工单']};
const groupOf=s=>s==='pending'?'pending':transitions[s]?'active':'closed';
const dateTime=(ts,full=true)=>new Date(ts*1000).toLocaleString('zh-CN',{
 month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:full?'2-digit':undefined,hour12:false
});
let snapshot=null,group='all',selected=null,advancing=false,orderSeq=0;
function clearOrders(){
 orderSeq++;snapshot=null;group='all';selected=null;advancing=false;
 for(const id of ['orderCount','jobList','jobDetail','synced','metrics','mix','stars','ratingCount'])$(id).replaceChildren();
 badge('pendingOrders',0);badge('waitingChats',0);
 for(const n of document.querySelectorAll('.orderHint'))n.textContent=''
}
async function refreshOrders(){
 if(!session)return;
 const seq=++orderSeq;
 try{
  const data=await api('orders');
  if(seq!==orderSeq)return;
  for(const n of document.querySelectorAll('.orderHint'))n.textContent='';
  $('synced').textContent='累计 · '+new Date().toLocaleTimeString('zh-CN',{hour12:false})+' 更新';
  if(JSON.stringify(snapshot)===JSON.stringify(data))return;
  const pending=data.stats.pending;
  if(snapshot&&pending>snapshot.stats.pending)toast('收到新工单，待接单 '+pending+' 项。');
  badge('pendingOrders',pending,'待接单');
  snapshot=data;renderOrders();renderStats()
 }catch{
  if(seq!==orderSeq)return;
  for(const n of document.querySelectorAll('.orderHint'))n.textContent='工单连接中断，正在重试…'
 }
}
function renderOrders(){
 const list=$('jobList');
 for(const b of $('jobFilters').children)b.setAttribute('aria-pressed',String(group===b.dataset.group));
 if(!snapshot){list.replaceChildren(make('div','empty','正在同步工单…'));return}
 const rows=snapshot.orders.filter(o=>group==='all'||group===groupOf(o.status));
 const priority={pending:0,active:1,closed:2};
 rows.sort((a,b)=>priority[groupOf(a.status)]-priority[groupOf(b.status)]||
  (a.status==='pending'?a.created-b.created:b.updated-a.updated));
 const current=rows.find(o=>o.id===selected)||rows[0];
 selected=current?.id;
 $('orderCount').textContent=rows.length+' / '+snapshot.stats.total;
 list.replaceChildren();
 if(!current)list.append(make('div','empty','暂无符合条件的工单'));
 for(const order of rows){
  const b=make('button','job');b.dataset.order=order.id;
  b.setAttribute('aria-pressed',String(order.id===selected));
  const title=make('span','jobTitle',orderLabel(order));
  title.append(make('span','tag '+order.status,states[order.status]));
  const line=make('span','jobMeta',order.number);
  line.append(make('time','',dateTime(order.created,false)));
  b.append(title,line);
  b.onclick=()=>{
   if(advancing)return;
   selected=order.id;
   for(const other of list.children)other.setAttribute('aria-pressed',String(other===b));
   renderDetail(order);
   if(matchMedia('(max-width: 760px)').matches)$('jobDetail').scrollIntoView({block:'nearest'})
  };
  list.append(b)
 }
 renderDetail(current)
}
for(const b of $('jobFilters').children)b.onclick=()=>{
 if(advancing)return;
 group=b.dataset.group;selected=null;$('jobList').scrollTop=0;renderOrders()
};
function renderDetail(order){
 const panel=$('jobDetail');panel.replaceChildren();
 if(!order){
  const empty=make('div','empty');
  empty.append(vector('list'),make('strong','','暂无工单'),make('span','','住客提交的服务请求将自动显示。'));
  panel.append(empty);return
 }
 const top=make('div','detailHeader');
 top.append(make('div','eyebrow','SERVICE   /   '+order.number),make('span','tag '+order.status,states[order.status]));
 const title=make('h1','',orderLabel(order));
 const rating=make('div','feedback',order.rating?'住客评价':'');
 if(order.rating)rating.append(make('strong','',order.rating+' / 5'),make('span','','★'.repeat(order.rating)));
 else if(order.status==='done')rating.textContent='住客尚未评价';
 const timeline=make('ol','timeline');
 for(const evt of order.events){
  const step=make('li','',evt.status==='pending'?'住客提交工单':states[evt.status]);
  step.append(make('time','',dateTime(evt.time)));timeline.append(step)
 }
 panel.append(top,title,make('h2','','处理时间线'),timeline,rating);
 const next=transitions[order.status];
 if(next){
  const advance=make('button','solid',next[1]);
  advance.dataset.next=next[0];advance.disabled=advancing;
  advance.onclick=()=>advanceOrder(order.id,next[0],advance);
  panel.append(advance)
 }
}
async function advanceOrder(id,status,button){
 if(advancing||id!==selected)return;
 const owner=session;
 advancing=button.disabled=true;
 try{
  const {order}=await api('orders/advance',{id,status});
  if(group!=='all'&&group!==groupOf(order.status))group='all';
  selected=id;
  // Only present actions after the server confirms the move.
  snapshot.orders=snapshot.orders.map(o=>o.id===id?order:o);
  toast(order.number+' · '+states[order.status])
 }catch(e){
  if(session!==owner)return;
  toast(e.status===409?'工单状态已变化，已请求刷新。':e.message)
 }finally{
  if(session===owner){
   advancing=false;
   renderOrders();
   await refreshOrders()
  }
 }
}
function barRow(title,count,total){
 const line=make('div','barRow'),bar=make('progress');
 bar.max=Math.max(1,total);bar.value=count;
 bar.setAttribute('aria-label',title);
 line.append(make('span','',title),bar,make('b','',String(count)));
 return line
}
function renderStats(){
 const {stats:s,orders}=snapshot;
 const metrics=$('metrics');metrics.replaceChildren();
 for(const [title,value] of [['工单总数',s.total],['待接单',s.pending],['进行中',s.active],['已完成',s.done],['已取消',s.cancelled],['平均评分',s.avgRating==null?'—':s.avgRating.toFixed(1)]]){
  const item=make('div','metric',title);item.append(make('strong','',String(value)));metrics.append(item)
 }
 const mix=$('mix'),stars=$('stars');mix.replaceChildren();stars.replaceChildren();
 const counts=Object.entries(kinds).map(([k,title])=>[title,orders.filter(o=>o.kind===k).length]);
 for(const [title,count] of counts.sort((a,b)=>b[1]-a[1]))mix.append(barRow(title,count,s.total));
 $('ratingCount').textContent=s.rated+' 条评价';
 for(let n=5;n>=1;n--)stars.append(barRow(n+' 星',orders.filter(o=>o.rating===n).length,s.rated));
 stars.append(make('div','unrated','已完成未评价  ·  '+(s.done-s.rated)+' 单'))
}
window.addEventListener('pagehide',()=>lock(false));
window.addEventListener('pageshow',e=>{if(e.persisted)bootstrap()});
bootstrap();
