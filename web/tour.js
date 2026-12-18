'use strict';
(() => {
 const chapters={
  history:['巴公兄弟与茶道','Tea merchants of Hankou'],
  architecture:['怎样分辨大小巴公','The two Bagong buildings'],
  brickwork:['五十六万块红砖','Restoring the red brick'],
  restoration:['一扇门，三段往事','Three doors become one'],
  tea_gallery:['回到万里茶道','Along the Tea Road']
 };
 let guide,items=[],chapter=0,ctx,player,seq=0,language=false;
 const t=(cn,eng)=>language?eng:cn;
 const stop=()=>{
  seq++;player?.cancel();player=null;
  if(ctx){ctx.close().catch(()=>{});ctx=null}
 };
 const end=()=>{stop();guide.close()};
 function draw(){
  const item=items[chapter],nextIndex=(chapter+1)%items.length;
  const top=el('div','tour-head'),quit=btn('',end,'tour-close');
  quit.append(icon('close'));label(quit,t('关闭导览','Close tour'));
  const lang=btn(t('English','中文'),()=>{stop();language=!language;draw()},'tour-lang');
  top.append(el('span','','HANKOU   /   AUDIO GUIDE'),lang,quit);
  const photo=el('div','tour-photo'),house=el('img');
  house.alt='';house.src='/house.svg';
  photo.append(house,el('span','',t('AI 辅助绘制','AI-assisted illustration')));
  const nav=el('div','tour-nav');
  for(const [i,c] of items.entries()){
   const b=btn('0'+(i+1),()=>move(i));
   b.setAttribute('aria-pressed',i===chapter);label(b,t(...chapters[c.id]));nav.append(b)
  }
  const right=el('section','tour-copy'),caption=el('div','tour-kicker',t('巴公房子 · 老楼语音导览','BAGONG HOUSE · STORIES'));
  const title=el('h2','',t(...chapters[item.id]));title.id='tour-title';
  const text=language?item.answerEn:item.answerZh;
  const question=language?item.en:item.zh;
  const answer=el('p','tour-note',text);answer.lang=language?'en':'zh-CN';
  const source=el('a','tour-source',(language?item.sourceEn:item.source)+' ↗');
  source.href=item.url;source.target='_blank';source.rel='noreferrer noopener';
  const controls=el('div','tour-controls');
  const prev=btn(t('上一段','Previous'),()=>move((chapter+items.length-1)%items.length));
  const play=btn('',toggle,'tour-play'),next=btn(t('下一段','Next'),()=>move(nextIndex));
  const notice=el('div','tour-notice');notice.setAttribute('role','status');
  const more=btn(t('向助手提问','Ask the guide'),()=>{end();ask(question)},'tour-ask');
  more.append(icon('arrow'));
  function displayPlay(){
   play.replaceChildren(icon(player?'close':'sound'),player?t('停止','Stop'):t('听讲解','Listen'))
  }
  async function toggle(){
   if(player){stop();displayPlay();return}
   notice.textContent=t('正在合成语音…','Preparing audio…');
   const token=++seq;
   let ok=false;
   try{
    ctx=new AudioContext();await ctx.resume();
    if(token!==seq)return;
    player=narration(ctx,()=>{if(token===seq)notice.textContent=t('正在播放','Playing')},true);
    displayPlay();
    const read=item.id==='brickwork'?question+' '+text:text;
    ok=await player.finish(read,language?'en':'zh')
   }catch{}
   if(token!==seq)return;
   stop();displayPlay();
   notice.textContent=ok?t('本段已播完','End of chapter'):t('语音暂时不可用，可阅读上方文字。','Audio unavailable. Read the text above.')
  }
  displayPlay();controls.append(prev,play,next);
  right.append(caption,title,nav,el('strong','tour-prompt',question),answer,source,controls,notice,more);
  const body=el('div','tour-body');body.append(photo,right);
  guide.replaceChildren(top,body);guide.lang=language?'en':'zh-CN';guide.scrollTop=0;
 }
 function move(i){stop();chapter=i;draw();guide.querySelector('.tour-play').focus({preventScroll:true})}
 window.openTour=async()=>{
  if(ticket||busy||guide?.open)return;
  voice.stopReplay();
  if(!guide){
   guide=el('dialog','tour-guide');guide.id='tour';
   guide.setAttribute('aria-labelledby','tour-title');
   guide.oncancel=e=>{e.preventDefault();end()};
   document.body.append(guide);
   document.addEventListener('visibilitychange',()=>{if(document.hidden&&guide.open)end()});
   window.addEventListener('pagehide',()=>{if(guide.open)end()})
  }
  language=en;chapter=0;
  try{
   if(!items.length)items=await request('tour');
   if(!items.length||busy||ticket||document.querySelector('dialog[open]'))return;
   draw();guide.showModal()
  }catch{warn(L('导览暂时无法载入，请稍后重试。','Please try the audio tour again later.'))}
 };
})();
