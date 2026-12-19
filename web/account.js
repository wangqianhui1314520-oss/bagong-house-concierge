'use strict';

// Guest identity and requests are independent of both desk chat and AI prompts.
function makeGuest(){
 const modal=$('guestDialog'),body=$('guestBody'),error=$('guestError');
 let user=null,view='',writing=false,revision=0,toastTimer;
 let orders=[],synced=false,offline=false,reading=false,checking=false;
 const ratings=new Map();
 const updates=window.BroadcastChannel?new BroadcastChannel('bagong-guest'):null;
 const api=(route,data)=>request(route,data,route==='session'?undefined:user?.id,AbortSignal.timeout?.(15000));
 const kinds={
  towel:['加送毛巾','Extra towels',/毛巾|浴巾|\btowels?\b/i],
  water:['加送饮用水','Bottled water',/瓶.{0,3}水|饮用水|矿泉水|纯净水|送水|喝水|\b(?:bottles? of |bottled |drinking |mineral )water\b|\bwater bottles?\b|(?:bring|send|get|more|some|extra|need) (?:me |us |some |more )*water\b/i],
  pillow:['加送枕头','Extra pillows',/枕头|枕芯|加枕|\bpillows?\b/i],
  cleaning:['客房清洁','Housekeeping',/打扫|清扫|清洁房|客房清洁|整理房|换床单|做卫生|\b(?:housekeeping|clean(?:ing)? (?:my |the )?room|room cleaning|clean(?:ing)? service)\b/i],
  repair:['设施报修','Maintenance',/维修|报修|修理|坏了|故障|漏水|没有?热水|热水不|不制冷|不工作|\b(?:repair|maintenance|broken|fix|not working|leaking|no hot water|hot water (?:isn|doesn|won|not|is cold))\b/i],
  late_checkout:['延迟退房','Late checkout',/延[时长迟后].{0,4}退房|晚[一点些]*退房|推迟退房|\blate(?:r)? check[ -]?out\b|\bcheck[ -]?out late(?:r)?\b/i]
 };
 const serviceName=k=>L(...kinds[k]);
 const multiple=k=>['towel','water','pillow'].includes(k);
 const steps={
  pending:['待接单','Pending'],accepted:['已接单','Accepted'],working:['处理中','In progress'],done:['已完成','Completed'],cancelled:['已取消','Cancelled']
 };
 const statusName=s=>L(...steps[s]);
 const active=o=>o.status!=='done'&&o.status!=='cancelled';
 const languageNow=()=>en?'en':'zh';
 const usernameHint=()=>L('2–24 位，如「小舟」，限中文、英文字母、数字、_ 或 -；须含中文或字母，勿连续输入 6 位数字。','Use 2–24 letters, Chinese characters, digits, _ or -. Include a letter or Chinese character. No 6 consecutive digits.');
 const passwordHint=()=>L('密码需为 8–128 位。','Use 8–128 characters for your password.');
 Object.assign(paths,{
  person:'M17 8a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM3 21v-1a7 6 0 0 1 7-6h4a7 6 0 0 1 7 6v1',
  favorite:'M6 3h12a1 1 0 0 1 1 1v17l-7-5-7 5V4a1 1 0 0 1 1-1Z',
  orders:'M8 5H5v16h14V5h-3M9 3h6v4H9zM9 12h6M9 16h4',
  key:'M13 6a5 5 0 1 1 5 8l-4-1-8 8H3v-4l8-8ZM17 7l.1.1',
  back:'M20 12H4l7 7M4 12l7-7',
  plus:'M12 5v14M5 12h14',minus:'M5 12h14',tick:'M4 12l5 5L20 6',
  towel:'M2 6h3m14 0h3M8 3h8q3 0 3 3v15H5V6q0-3 3-3ZM5 16h14M5 18.5h14M9 3v10M15 3v10',
  water:'M9 2h6v4H9zM10 6Q10 8 7 10v10q0 2 2 2h6q2 0 2-2V10q-3-2-3-4M7 12h10M7 18h10',
  pillow:'M4 5Q2 5 3 8a12 12 0 0 1 0 8q-1 3 2 3a26 26 0 0 1 14 0q3 0 2-3a12 12 0 0 1 0-8q1-3-2-3A29 29 0 0 1 4 5ZM7 9l-3-3m13 9 3 3M7 15l-3 3m13-9 3-3',
  cleaning:'M12 3v9M7 14q0-2 2-2h6q2 0 2 2l2 7H5ZM9 21l1-4m5 4-1-4M4 4v5M2 6.5h4M19 3v6M16 6h6',
  repair:'M14 5a6 6 0 0 1 6-2l-4 4 2 2 4-4a6 6 0 0 1-8 7l-8 9q-4 1-3-3l9-9a6 6 0 0 1 2-4Z',
  late_checkout:'M21 12a9 9 0 1 1-9-9M12 7v5l4 2M19 2v6M16 5h6',
  rating:'M12 2l3 6.4 7 1-5 5 1.1 7-6.1-3.3-6.2 3.3 1.2-7-5-5 7-1Z',
  logout:'M10 3H4v18h6M8 12h13l-5-5m5 5-5 5'
 });
 function action(id,text,fn,cls=''){
  const b=btn(text,fn,cls);
  if(id)b.id=id;
  return b
 }
 function homeButton(id,k,text,count=0){
  const b=$(id);
  b.replaceChildren(icon(k),el('span','',text));
  if(count)b.append(el('span','badge',String(count)))
 }
 function labels(){
  const account=$('account');
  const title=user?L('个人中心','My account'):L('登录 / 注册','Sign in / Join');
  account.replaceChildren(icon('person'),el('span','fullLabel',title),el('span','shortLabel',user?L('我的','Me'):L('登录','Sign in')));
  label(account,user?title+' · '+user.username:title);
  label($('shortcuts'),L('住客服务','Guest services'));
  homeButton('services','bell',L('客房服务','Services'));
  homeButton('orders','orders',L('我的工单','Requests'),orders.filter(active).length);
  homeButton('favorites','favorite',L('我的收藏','Saved'));
  $('guestClose').replaceChildren(icon('close'));label($('guestClose'),L('关闭','Close'))
 }
 function toast(message=''){
  clearTimeout(toastTimer);
  $('guestToast').textContent=message;
  if(message)toastTimer=setTimeout(()=>toast(),3100)
 }
 function notice(msg){
  if(!modal.open){toast(msg);return}
  error.textContent=msg;
  error.scrollIntoView({block:'nearest'})
 }
 function message(code){
  return ({
   invalid_username:usernameHint(),
   weak_password:passwordHint(),
   taken:L('这个昵称已被使用，请换一个。','This username is taken. Try another.'),
   credentials:L('昵称或密码不正确，请重试。','Incorrect username or password. Try again.'),
   slow_down:L('操作过于频繁，请稍后再试。','Too many attempts. Please wait a moment.'),
   unauthorized:L('登录已失效，请重新登录。','Your session has ended. Sign in again.'),
   invalid:L('请检查填写内容后重试。','Please check your entries and try again.'),
   empty:L('请先输入内容再发送。','Please type something before sending.'),
   too_long:L('内容太长了，请缩短到 300 字以内再试。','That message is too long. Please keep it within 300 characters.'),
   conflict:L('工单状态已变化，请查看最新进度。','Request updated. Check its latest status.')
  })[code]||L('连接中断，请检查网络后重试。','Connection interrupted. Check your network and try again.')
 }
 function close(){
  if(writing)return;
  view='';body.replaceChildren();error.textContent='';modal.close()
 }
 function open(name,title){
  voice.leave();toast();view=name;
  $('guestTitle').textContent=title;
  body.replaceChildren();error.textContent='';
  if(!modal.open)modal.showModal();
  $('guestTitle').focus({preventScroll:true});modal.scrollTop=0
 }
 function back(text,fn){
  const b=btn(text,fn,'guestBack');b.prepend(icon('back'));body.append(b)
 }
 function clearAccount(){
  revision++;user=null;orders=[];synced=offline=false;ratings.clear();
  close();clearGuestSession()
 }
 function expired(){
  clearAccount();auth('login');notice(message('unauthorized'))
 }
 // Every write invalidates older reads. The server also verifies X-Account
 // against the session cookie, including when a different tab just signed in.
 async function write(route,data,done){
  if(writing)return;
  writing=true;revision++;error.textContent='';
  modal.inert=true;
  let result,failed;
  try{result=await api(route,data)}
  catch(e){failed=e}
  finally{writing=false;modal.inert=false;revision++}
  if(!failed){
   if(route.startsWith('auth/')||route==='profile')updates?.postMessage('sync');
   done(result);return
  }
  if(failed.message==='unauthorized'){expired();return}
  if(failed.message==='conflict'){showOrders();refreshOrders()}
  notice(message(failed.message))
 }
 async function sync(force=false){
  if(writing||checking||(!force&&document.hidden))return;
  const prior=revision;checking=true;
  try{
   const {user:next}=await api('session');
   if(prior!==revision)return;
   if(user&&next?.id!==user.id){
    clearAccount();
    if(!next){auth('login');notice(message('unauthorized'));return}
   }
   if(!next)return;
   const fresh=!user,changedLang=next.lang!==languageNow();
   const changedSaved=JSON.stringify(next.favorites)!==JSON.stringify(user?.favorites);
   if(fresh&&['login','register'].includes(view))close();
   user=next;
   if(changedLang)language(next.lang);
   else{labels();refreshFavorites()}
   if((changedLang||changedSaved)&&view==='favorites')showFavorites();
   if((changedLang||changedSaved)&&view==='profile')profile();
   if(changedLang&&view==='orders')showOrders();
   if(fresh)refreshOrders()
  }catch{/* Anonymous questions remain available without the account service. */}
  finally{checking=false}
 }
 async function refreshOrders(){
  if(!user||writing||reading||document.hidden)return;
  const prior=revision;reading=true;
  try{
   const result=await api('orders');
   if(prior!==revision)return;
   const changed=!synced||offline||JSON.stringify(orders)!==JSON.stringify(result.orders);
   orders=result.orders;synced=true;offline=false;
   if(changed){labels();if(view==='orders')drawOrders()}
  }catch(e){
   if(prior!==revision)return;
   if(e.message==='unauthorized'){expired();return}
   if(!offline){offline=true;if(view==='orders')drawOrders()}
  }finally{reading=false}
 }
 function setLang(value){
  if(value===languageNow())return;
  if(!user){language(value);return}
  write('profile',{lang:value},data=>{
   user=data.user;language(value);
   if(view==='profile')profile()
  })
 }
 function field(form,id,title,type='password',autocomplete='current-password'){
  const node=el('label','guestField',title),field=el('input');
  field.id=field.name=id;field.type=type;field.required=true;
  field.maxLength=type==='password'?128:24;
  field.autocomplete=autocomplete;field.spellcheck=false;field.autocapitalize='none';
  node.append(field);form.append(node);return field
 }
 function auth(mode='login',after=null,reason=''){
  const join=mode==='register',change=mode==='password';
  open(mode,change?L('修改密码','Change password'):L('住客中心','Guest account'));
  if(change)back(L('个人中心','My account'),profile);
  else{
   const switcher=el('div','switcher');
   for(const item of ['login','register']){
    const tab=action(item+'Tab',item==='login'?L('登录','Sign in'):L('注册','Register'),()=>auth(item,after,reason));
    tab.setAttribute('aria-pressed',item===mode);switcher.append(tab)
   }
   body.append(switcher);
   body.append(el('p','guestHint',reason||L('登录后可提交客房服务、查看工单和收藏问答。','Sign in to request services, check progress and save questions.')))
  }
  const form=el('form','guestForm');form.id='authForm';body.append(form);
  let username;
  if(!change){
   username=field(form,'username',L('住客昵称','Username'),'text','username');
   username.placeholder=L('使用化名，请勿填写个人信息','Choose a nickname, not your real name');
   if(join)form.append(el('p','guestHint',usernameHint()))
  }
  const password=field(form,'password',change?L('当前密码','Current password'):L('密码','Password'),'password',join?'new-password':'current-password');
  const next=change?field(form,'newPassword',L('新密码','New password'),'password','new-password'):password;
  let again;
  if(join||change){
   next.placeholder=passwordHint();
   again=field(form,'passwordAgain',L('确认密码','Confirm password'),'password','new-password')
  }
  const submit=action('authSubmit',change?L('保存新密码','Update password'):join?L('注册并登录','Create account'):L('登录','Sign in'),null,'solid');
  submit.type='submit';form.append(submit);
  if(!change)body.append(btn(L('暂不登录，继续问答','Continue as a guest'),close,'textButton'));
  form.onsubmit=e=>{
   e.preventDefault();
   const name=username?.value.normalize('NFKC').trim();
   if(username&&(!/^[A-Za-z0-9_\-\u4e00-\u9fff]{2,24}$/.test(name)||/^sk-/i.test(name)||!/[A-Za-z\u4e00-\u9fff]/.test(name)||/\d{6}/.test(name))){
    username.focus();notice(usernameHint());return
   }
   if(again&&Array.from(next.value).length<8){next.focus();notice(passwordHint());return}
   if(again&&next.value!==again.value){again.focus();notice(L('两次输入的密码不一致。','Passwords do not match.'));return}
   const payload=change?{password:password.value,newPassword:next.value}:{username:name,password:password.value};
   if(join)payload.lang=languageNow();
   write('auth/'+mode,payload,data=>{
    form.reset();user=data.user;close();
    if(!user){auth();notice(L('请使用新密码重新登录。','Please sign in with your new password.'));return}
    if(user.lang!==languageNow())language(user.lang);
    else{labels();refreshFavorites()}
    if(change){profile();notice(L('新密码已保存。','Password updated.'));return}
    if(after)after();
    else toast(join?L('已创建住客账号，欢迎入住。','Account created. Welcome!'):L('登录成功，欢迎回来。','Signed in. Welcome back!'));
    refreshOrders()
   })
  }
 }
 function menu(id,key,text,fn,hint=''){
  const b=action(id,text,fn,'guestMenu');
  b.prepend(icon(key));b.append(el('span','',hint),icon('next'));body.append(b)
 }
 function profile(){
  open('profile',L('个人中心','My account'));
  const name=el('div','guestName',user.username);
  name.prepend(icon('person'));body.append(name);
  menu('profileOrders','orders',L('我的工单','My requests'),showOrders,String(orders.length));
  menu('profileFavorites','favorite',L('收藏的问答','Saved questions'),showFavorites,String(user.favorites.length));
  menu('changePassword','key',L('修改密码','Change password'),()=>auth('password'));
  const row=el('div','guestMenu',L('语言偏好','Language')),lang=el('div','switcher');
  row.prepend(icon('globe'));
  for(const k of ['zh','en']){
   const b=action('prefer-'+k,k==='en'?'English':'中文',()=>setLang(k));
   b.setAttribute('aria-pressed',k===languageNow());lang.append(b)
  }
  row.append(lang);body.append(row);
  const look=el('div','guestMenu',L('外观','Appearance')),theme=el('div','switcher');
  look.prepend(icon(window.themeNow()==='dark'?'moon':'sun'));
  for(const k of ['light','dark']){
   const b=action('prefer-'+k,k==='dark'?L('深色','Dark'):L('浅色','Light'),()=>window.setTheme(k));
   b.setAttribute('aria-pressed',k===window.themeNow());theme.append(b)
  }
  look.append(theme);body.append(look);
  const out=action('logout',L('退出登录','Sign out'),()=>{
   write('auth/logout',{},()=>{
    clearAccount();toast(L('已退出登录，本机对话已清除。','Signed out. This conversation was cleared.'))
   })
  },'outline');
  out.prepend(icon('logout'));body.append(out)
 }
 document.addEventListener('themechange',()=>{
  for(const k of ['light','dark']){const b=$('prefer-'+k);if(b)b.setAttribute('aria-pressed',k===window.themeNow())}
 });
 function mark(b,t){
  const saved=!!user?.favorites.includes(t.id);
  b.setAttribute('aria-pressed',saved);
  label(b,(saved?L('取消收藏','Unsave'):L('收藏','Save'))+' · '+(en?t.en:t.zh))
 }
 function refreshFavorites(){
  for(const b of document.querySelectorAll('[data-favorite]')){
   const t=topics.find(t=>t.id===b.dataset.favorite);if(t)mark(b,t)
  }
 }
 function favorite(t){
  function toggle(){
   write('profile',{favorite:t.id},data=>{
    user=data.user;refreshFavorites();
    if(view==='favorites')drawFavorites();
    else toast(user.favorites.includes(t.id)?L('已加入我的收藏','Question saved.'):L('已取消收藏','Removed from saved questions.'))
   })
  }
  const b=btn('',()=>{
   if(user)toggle();
   else auth('login',()=>{if(!user.favorites.includes(t.id))toggle();else showFavorites()},L('登录后将这条问答加入收藏。','Sign in to save this question.'))
  },'bookmark');
  b.dataset.favorite=t.id;b.append(icon('favorite'));mark(b,t);return b
 }
 function showFavorites(){
  if(!user){auth('login',showFavorites,L('登录后查看您收藏的问答。','Sign in to see saved questions.'));return}
  open('favorites',L('我的收藏','Saved questions'));drawFavorites()
 }
 function drawFavorites(){
  body.replaceChildren();
  const list=el('div','questions'),saved=user.favorites.map(id=>topics.find(t=>t.id===id)).filter(Boolean);
  if(!saved.length){
   body.append(el('p','guestEmpty',L('点击问题旁的书签，就能在这里找到它。','Tap the bookmark beside a question to save it here.')),btn(L('返回问答','Back to guide'),close,'outline'));return
  }
  for(const t of saved){
   const row=el('div','questionRow'),askSaved=btn(en?t.en:t.zh,()=>{close();topic(t.id)},'askTopic');
   askSaved.disabled=busy||!!ticket;askSaved.append(icon('next'));
   row.append(askSaved,favorite(t));list.append(row)
  }
  body.append(list);
  if(busy||ticket)body.append(el('p','guestHint',L('当前对话结束后即可提问。','Finish the current chat before asking another question.')))
 }
 function suggestedQty(kind,text){
  if(!multiple(kind))return 1;
  // Only infer explicit item counts, never room-like numbers or time of day.
  const zh=/([1-5一两二三四五])\s*(?:条|块|个|瓶|份)?\s*(?:干净的?|新的?|大|小)?(?:浴巾|毛巾|矿泉水|饮用水|纯净水|水|枕头)/g;
  for(const m of text.matchAll(zh)){
   if(m.index&&/[0-9一二三四五六七八九十百]/.test(text[m.index-1]))continue;
   if(kinds[kind][2].test(m[0]))return Number(m[1])||'一二三四五'.indexOf(m[1].replace('两','二'))+1
  }
  const eng=/\b(one|two|three|four|five|[1-5])\s+(?:extra |fresh |clean )?(?:bath )?(?:towels?|pillows?|(?:bottles? of |bottled )?water)\b/gi;
  for(const m of text.matchAll(eng)){
   if(kinds[kind][2].test(m[0]))return Number(m[1])||['one','two','three','four','five'].indexOf(m[1].toLowerCase())+1
  }
  return 1
 }
 function offer(parent,text){
  if(!text)return false;
  // Match only guest words, never AI output, and never dispatch an order here.
  const kind=['repair','late_checkout','towel','water','pillow','cleaning'].find(k=>kinds[k][2].test(text));
  if(!kind)return false;
  const qty=suggestedQty(kind,text);
  const b=btn(serviceName(kind)+(qty>1?' × '+qty:''),()=>review(kind,qty),'serviceOffer');
  b.dataset.service=kind;b.prepend(icon(kind));b.append(el('span','',L('查看服务','Review')),icon('next'));
  parent.append(b);return true
 }
 function catalog(){
  open('services',L('客房服务','Room services'));
  body.append(el('p','guestHint',L('选择一项服务，确认提交后由前台接收。','Select a service to review before sending it to the desk.')));
  const list=el('div','serviceList');
  for(const k of Object.keys(kinds)){
   const b=btn(serviceName(k),()=>review(k),'serviceItem');
   b.dataset.kind=k;b.prepend(icon(k));list.append(b)
  }
  body.append(list);
  const requests=btn(L('我的工单','My requests'),showOrders,'outline');
  requests.prepend(icon('orders'));body.append(requests)
 }
 function makeNonce(){
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')
 }
 function review(kind,qty=1){
  open('review',L('确认服务','Review request'));
  back(L('全部服务','All services'),catalog);
  const summary=el('div','orderSummary',serviceName(kind));summary.prepend(icon(kind));body.append(summary);
  // Keep this key on retry after a dropped response; changing quantity is a new draft.
  let nonce=makeNonce();
  if(multiple(kind)){
   const row=el('div','qtyRow',L('数量','Quantity')),picker=el('div','stepper'),value=el('output');
   value.id='quantity';
   const minus=action('decrease','',()=>update(qty-1)),plus=action('increase','',()=>update(qty+1));
   minus.append(icon('minus'));plus.append(icon('plus'));label(minus,L('减少','Decrease'));label(plus,L('增加','Increase'));
   function update(count){
    qty=count;nonce=makeNonce();value.textContent=String(qty);
    minus.disabled=qty<=1;plus.disabled=qty>=5
   }
   picker.append(minus,value,plus);row.append(picker);body.append(row);update(qty)
  }
  const detail=kind==='late_checkout'?L('延迟退房须前台另行确认，提交申请不代表获批。','Late checkout requires separate approval from the desk.'):L('仅向演示前台发送服务项目和数量，不含对话内容。','The demo desk receives the service and quantity, not your chat.');
  body.append(el('p','guestHint',detail));
  body.append(action('placeOrder',user?L('确认提交','Send request'):L('登录后继续','Sign in to continue'),()=>{
   if(!user){auth('login',()=>review(kind,qty),L('登录后返回确认页，服务尚未提交。','Sign in to review. Nothing has been sent yet.'));return}
   write('orders/new',{kind,qty,nonce},({order})=>{
    replaceOrder(order);
    showOrders();
    $('orderNotice').textContent=L('已提交 · ','Sent · ')+order.number
   })
  },'solid'))
 }
 function replaceOrder(order){
  orders=[order,...orders.filter(o=>o.id!==order.id)];
  labels()
 }
 function when(stamp,date=true){
  return new Date(stamp*1000).toLocaleString(en?'en-GB':'zh-CN',{
   ...(date?{month:'short',day:'numeric'}:{}),hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  })
 }
 function orderItem(o){
  return serviceName(o.kind)+(multiple(o.kind)?' × '+o.qty:'')
 }
 function cancelOrder(o){
  open('cancel',L('取消工单？','Cancel request?'));
  body.append(el('div','orderSummary',orderItem(o)),el('p','guestHint',o.number+L(' · 取消后如仍需服务，请重新提交。',' · You can make a new request later.')));
  body.append(action('confirmCancel',L('确认取消','Confirm cancellation'),()=>{
   write('orders/cancel',{id:o.id},({order})=>{replaceOrder(order);showOrders()})
  },'solid danger'),btn(L('保留工单','Keep request'),showOrders,'textButton'))
 }
 function stars(o,card){
  const row=el('div','ratingRow'),group=el('div','ratingGroup');
  const title=el('span','',o.rating?L('我的评价','Your rating'):L('服务评价','Rate service'));
  let submit;
  function choose(n){
   ratings.set(o.id,n);
   for(const b of group.children){
    b.classList.toggle('filled',Number(b.dataset.rating)<=n);
    b.setAttribute('aria-pressed',Number(b.dataset.rating)===n)
   }
   submit.disabled=false
  }
  for(let i=1;i<=5;i++){
   const b=o.rating?el('span',i<=o.rating?'filled':''):btn('',()=>choose(i));
   b.append(icon('rating'));group.append(b);
   if(!o.rating){b.dataset.rating=i;label(b,i+L(' 星',i===1?' star':' stars'))}
  }
  row.append(title,group);
  if(o.rating)label(group,o.rating+L(' 星',' stars'));
  else{
   submit=action('submitRating-'+o.id,L('提交评价','Submit'),()=>{
    const rating=ratings.get(o.id);
    if(!rating)return;
    write('orders/rate',{id:o.id,rating},({order})=>{
     ratings.delete(o.id);replaceOrder(order);drawOrders();
     $('orderNotice').textContent=L('感谢您的评价。','Thank you for your feedback.')
    })
   },'compact');
   submit.dataset.submitRating=o.id;
   submit.disabled=true;row.append(submit);
   if(ratings.has(o.id))choose(ratings.get(o.id))
  }
  card.append(row)
 }
 function orderCard(o){
  const card=el('article','orderCard'),line=el('div','orderLine'),meta=el('div','orderMeta',o.number+'  ·  '+when(o.created));
  card.dataset.order=o.id;card.dataset.status=o.status;
  line.append(el('h3','',orderItem(o)),el('span','statusPill',statusName(o.status)));
  card.append(line,meta);
  const timeline=el('ol','progressList');
  const stages=o.status==='cancelled'?['pending','cancelled']:['pending','accepted','working','done'];
  for(const s of stages){
   const event=o.events.find(v=>v.status===s),label=s==='pending'?L('已提交','Sent'):statusName(s);
   const step=el('li',event?'reached':'',label);
   if(event)step.append(el('small','',when(event.time,false)));
   if(s===o.status)step.setAttribute('aria-current','step');
   timeline.append(step)
  }
  card.append(timeline);
  if(o.status==='pending'){
   const cancel=btn(L('取消工单','Cancel request'),()=>cancelOrder(o),'cancelOrder');
   cancel.dataset.cancel=o.id;card.append(cancel)
  }
  if(o.status==='done')stars(o,card);
  return card
 }
 function showOrders(){
  if(!user){auth('login',showOrders,L('登录后查看工单进度和服务记录。','Sign in to track requests and see your service history.'));return}
  open('orders',L('我的工单','My requests'));
  const notice=el('p');notice.id='orderNotice';notice.setAttribute('role','status');
  const list=el('div');list.id='orderList';
  body.append(notice,list);
  drawOrders();refreshOrders()
 }
 function drawOrders(){
  const list=$('orderList'),row=el('div','ordersTop'),refresh=action('refreshOrders','',refreshOrders,'iconbutton');
  refresh.append(icon('reset'));label(refresh,L('刷新工单','Refresh requests'));
  const status=offline?L('刷新失败，请重试。','Refresh failed. Retry.'):!synced?L('正在获取进度…','Checking progress…'):L('进度自动更新','Updates automatically');
  row.append(el('span','',status),refresh,btn(L('申请服务','New request'),catalog,'compact'));
  list.replaceChildren(row);
  if(!orders.length&&synced&&!offline)list.append(el('p','guestEmpty',L('暂无工单。需要毛巾或饮用水？点击「申请服务」。','No requests yet. Need towels or water? Choose “New request”.')));
  const sorted=[...orders].sort((a,b)=>Number(active(b))-Number(active(a))||b.created-a.created||b.id-a.id);
  for(const o of sorted)list.append(orderCard(o))
 }
 function init(){
  $('guestClose').onclick=close;
  modal.oncancel=e=>{e.preventDefault();close()};
  $('account').onclick=()=>user?profile():auth();
  $('services').onclick=catalog;
  $('orders').onclick=showOrders;
  $('favorites').onclick=showFavorites;
  if(updates)updates.onmessage=()=>sync(true);
  sync();
  setInterval(refreshOrders,4500);
  setInterval(sync,30000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){sync();refreshOrders()}});
  window.addEventListener('pageshow',e=>{if(e.persisted)sync()})
 }
 return {init,labels,offer,favorite,setLang}
}
