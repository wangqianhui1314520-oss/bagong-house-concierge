'use strict';

// Pre-fetch each complete phrase as Kimi speaks. Synthesis can run ahead of
// playback, but a single playback chain preserves the original phrase order.
function narration(context, onPlay, installed, meter){
 const controller=new AbortController(), signal=controller.signal;
 let downloads=Promise.resolve(), playing=Promise.resolve(), pending='', failed=false;
 let current=null, finishAudio=null, native=null, prefix='', lang='';
 async function prepare(text,language){
  if(signal.aborted)return;
  try{
   if(!installed)throw Error('No worker');
   const res=await fetch('/tts',{method:'POST',headers:{'Content-Type':'application/json'},
    signal,body:JSON.stringify({text,lang:language})});
   if(!res.ok)throw Error('tts');
   return await context.decodeAudioData(await res.arrayBuffer())
  }catch{
   // Only local system voices may be used as a fallback.
   if(signal.aborted)return;
   const voice=window.speechSynthesis?.getVoices().find(v=>v.localService&&v.lang.startsWith(language));
   return voice?{voice,text}:null
  }
 }
 function play(data){
  if(signal.aborted)return;
  if(!data){failed=true;return}
  onPlay(!!data.voice);
  return new Promise(resolve=>{
   finishAudio=()=>{current=null;native=null;finishAudio=null;resolve()};
   try{
    if(data.voice){
     native=new SpeechSynthesisUtterance(data.text);native.voice=data.voice;native.lang=data.voice.lang;
     native.pitch=.85;native.rate=1.05;native.onend=finishAudio;native.onerror=()=>{failed=true;finishAudio?.()};
     speechSynthesis.speak(native)
    }else{
     current=context.createBufferSource();current.buffer=data;
     if(meter){
      const source=current,analyzer=context.createAnalyser();
      analyzer.fftSize=512;
      const samples=new Float32Array(analyzer.fftSize);
      current.connect(analyzer).connect(context.destination);
      function measure(){
       if(current!==source||signal.aborted){analyzer.disconnect();if(!signal.aborted)meter(0);return}
       analyzer.getFloatTimeDomainData(samples);
       let total=0;
       for(const v of samples)total+=v*v;
       meter(Math.min(1,Math.sqrt(total/samples.length)*7));
       requestAnimationFrame(measure)
      }
      measure()
     }else current.connect(context.destination);
     current.onended=finishAudio;current.start()
    }
   }catch{failed=true;finishAudio?.()}
  })
 }
 function enqueue(text){
  if(!text.trim()||signal.aborted)return;
  const phrase=text.trim(),language=lang;
  const audio=downloads=downloads.then(()=>prepare(phrase,language));
  playing=playing.then(async()=>play(await audio))
 }
 function drain(final){
  while(pending){
   const boundary=/[。！？；\n]|[?!;](?=\s|$)|(?<!\b[ap])(?<!\b[ap]\.m)\.(?=\s|$)/i.exec(pending);
   let end=boundary?boundary.index+1:0;
   if(!end&&pending.length>300){
    end=pending.lastIndexOf(' ',300);
    if(end<100)end=300
   }
   if(!end&&!final)break;
   end=Math.min(320,end||pending.length);
   enqueue(pending.slice(0,end));pending=pending.slice(end)
  }
 }
 return {
  delta(piece,language){lang=language;prefix+=piece;pending+=piece;drain(false)},
  matches(answer){return answer.startsWith(prefix.trimEnd())},
  async finish(answer,language){
   lang=language;pending+=answer.slice(prefix.trimEnd().length);drain(true);
   await playing;return !failed&&!signal.aborted
  },
  cancel(){
   controller.abort();
   if(current){current.onended=null;current.stop();current.disconnect()}
   if(native){native.onend=native.onerror=null;speechSynthesis.cancel()}
   finishAudio?.()
  }
 }
}

function makeVoice(){
 const dialog=$('voice'),heard=$('heard'),reply=$('spokenReply'),action=$('speakNow');
 const bars=Array.from({length:23},()=>el('i'));
 $('level').append(...bars);
 let engineState={},session=null,seq=0,audio=null,read=null,phase='idle';
 const active=n=>dialog.open&&n===seq;
 const playError=()=>L('未能播报，请查看文字回复。','Audio unavailable. Read the answer on screen.');
 function unlock(){
  if(!audio||audio.state==='closed')audio=new AudioContext();
  if(audio.state==='suspended')audio.resume().catch(()=>{});
  window.speechSynthesis?.getVoices();
  return audio
 }
 function update(data){engineState=data||{}}
 function labels(){
  $('call').hidden=!!ticket;
  $('call').replaceChildren(icon('wave'),el('span','',L('语音对话','Voice')));
  label($('call'),L('开始语音对话','Start a voice chat'));
  $('voiceTitle').replaceChildren(icon('wave'),L('巴公房子 · 语音礼宾','Bagong House · Voice concierge'));
  $('hangup').replaceChildren(icon('close'));label($('hangup'),L('关闭语音','Close voice chat'));
  $('callDesk').replaceChildren(icon('bell'),L('转前台','Front desk'));
  $('endCall').textContent=L('结束语音','End chat');
  $('continueLabel').textContent=L('播完继续听','Keep listening');
  $('confirmLabel').textContent=L('发送前核对','Review first');
  $('submitVoice').replaceChildren(icon('send'));label($('submitVoice'),L('发送','Send'));
  label($('draft'),L('核对语音文字','Check transcript'));
  $('voiceHint').textContent=cloud?
   L('本机识别 · 文字发给 Kimi · 勿说隐私 · 住宿政策为示例','Local audio · Text to Kimi. Avoid private details. Sample policies.'):
   L('本机语音与问答 · 勿说隐私 · 住宿政策为示例','Local audio and answers · No personal details · Sample policies')
 }
 function stopReplay(){
  if(!read)return;
  read.speaker.cancel();
  read.button.replaceChildren(icon('sound'),L('朗读','Listen'));
  read=null;
 }
 async function replay(text,lang,button){
  const repeat=read?.button===button;
  stopReplay();if(repeat||dialog.open||busy)return;
  warn();
  const speaker=narration(unlock(),()=>{},engineState.state!=='unavailable');
  read={button,speaker};
  button.replaceChildren(icon('close'),L('停止','Stop'));
  const ok=await speaker.finish(text,lang);
  if(read?.speaker===speaker){if(!ok)warn(playError());stopReplay()}
 }
 function level(v){
  $('orb').dataset.level=v.toFixed(2);
  for(let i=0;i<bars.length;i++){
   const a=1-Math.abs(i-11)/13;
   bars[i].style.height=(3+22*v*a*(.7+.3*Math.sin(i*5+performance.now()/75)))+'px'
  }
 }
 function setPhase(tag,title){
  phase=dialog.dataset.phase=tag;
  $('phase').textContent=title;
  $('orb').dataset.mode=({listen:'active',thinking:'thinking',play:'speaking',wait:'waiting',check:'waiting'})[tag]||'idle';
  level(0);
  $('correct').hidden=tag!=='check';
  $('spoken').hidden=tag==='check';
  action.replaceChildren(icon(tag==='listen'?'send':'mic'),tag==='listen'?L('说完了','Send'):
   tag==='idle'||tag==='check'?L('再说一次','Speak'):L('打断重说','Interrupt'))
 }
 function caption(text){reply.textContent=text;$('spoken').scrollTop=$('spoken').scrollHeight}
 function clear(){
  seq++;
  session?.mic?.close();session?.controller.abort();session?.speaker?.cancel();
  session=null;$('draft').value='';
 }
 function leave(){
  stopReplay();
  if(!dialog.open)return;
  clear();$('voiceService').replaceChildren();dialog.close();cancelPending();
  heard.textContent=reply.textContent='';
  if(audio){audio.close().catch(()=>{});audio=null}
 }
 function idle(title,note){
  clear();setPhase('idle',title);
  if(note){heard.textContent='';caption(note)}
 }
 function fail(err,n){
  if(!active(n))return;
  const noInput=err.name==='NoSpeechError'||err.message==='silent';
  const denied=['NotAllowedError','SecurityError'].includes(err.name);
  const missing=err.name==='NotFoundError'||err.name==='NotReadableError';
  const detail=denied?L('请允许此页面使用麦克风，再点「再说一次」。','Allow microphone access, then try again.'):
   missing?L('请连接麦克风，并确认它没有被其他应用占用。','Connect an available microphone and try again.'):
   noInput?L('您可以再说一次，或结束语音后打字。','Try speaking again or type your question.'):
   err.message==='blocked'?L('请略去姓名、房号、证件或电话，再提问。','Leave out your name, room number, ID and phone number.'):
   L('本机语音服务未就绪。请稍后再试，或结束语音后打字。','Voice is unavailable. Try again later or type your question.');
  idle(denied?L('未获得麦克风权限','Microphone blocked'):noInput?L('没听清，已暂停','Listening paused'):
   err.message==='blocked'?L('隐私保护 · 未发送','Private details · Not sent'):L('语音已暂停','Voice paused'),detail)
 }
 async function submit(text,n){
  if(!active(n))return;
  text=text.trim();
  if(!text||isPrivate(text))return fail(Error(text?'blocked':'silent'),n);
  const command=text.toLowerCase().replace(/[，。？！,.!?]/g,'').trim();
  if(/^(?:请)?(?:结束语音|停止语音|退出语音|关闭语音|结束对话|挂断|stop listening|end (?:voice )?chat|goodbye)$/.test(command)){leave();return}
  const repeat=/^(?:请)?(?:再说一遍|再讲一遍|重复一遍|再听一次|repeat(?: that)?(?: please)?|say (?:it|that) again)$/.test(command);
  const previousReply=repeat?historyLog.at(-1)?.reply:null;
  if(repeat&&(!previousReply||previousReply.failed))return idle(L('暂无答复可重播','No answer yet'),L('请先问我一个问题。','Ask me a question first.'));
  heard.textContent=text;caption('');
  setPhase('thinking',cloud?L('Kimi 正在查阅资料','Kimi is checking the guide'):L('正在查阅资料','Checking the guide'));
  let spoken=false,preview=false;
  function newSpeaker(){
   return narration(unlock(),fallback=>{
    if(!active(n))return;
    spoken=true;
    setPhase('play',fallback?L('系统语音播报','System voice'):L('正在为您播报','Speaking'))
   },engineState.state!=='unavailable',v=>{if(active(n))level(v)})
  }
  session.speaker=newSpeaker();
  const r=previousReply||await ask(text,{
   preview(quick){
    if(!active(n))return;
    preview=true;
    caption((quick.lang==='en'?'Guide preview · ':'资料预览 · ')+words(quick))
   },
   delta(piece,lang){
   if(!active(n))return;
   if(preview){caption('');preview=false}
   if(!spoken&&reply.textContent==='')setPhase('thinking',L('正在回答','Answering'));
   caption(reply.textContent+piece);session.speaker.delta(piece,lang)
  }});
  if(!active(n))return;
  // A suggested service is never submitted by voice. Pause continuous
  // listening here so there is time to review it with the microphone off.
  const offered=guest.offer($('voiceService'),repeat?historyLog.at(-1)?.text:text);
  if(!r)return idle(L('请重试','Please try again'),$('warning').textContent||L('本次未发送','Not sent'));
  const answer=words(r);caption(answer);
  if(!session.speaker.matches(answer)){
   session.speaker.cancel();session.speaker=newSpeaker()
  }
  if(!spoken)setPhase('thinking',L('正在准备播报','Preparing audio'));
  const ok=await session.speaker.finish(answer,r.lang);
  if(!active(n))return;
  if(!ok)return idle(playError());
  if(offered)return idle(L('请确认服务需求','Review your request'));
  if(!$('continuous').checked)return idle(L('播报结束','Finished'));
  // Let speaker echo decay before re-opening a fresh microphone track.
  setTimeout(()=>{if(active(n))listen(true)},400)
 }
 async function listen(again=false){
  clear();$('voiceService').replaceChildren();cancelPending();
  const n=seq;
  session={mic:createBagongMic(),controller:new AbortController()};
  if(!again){
   heard.textContent='';
   caption(L('试着问：“早餐几点结束？退房后能寄存行李吗？”','Try “What time is breakfast? Can I store luggage after checkout?”'))
  }
  setPhase('wait',L('正在准备麦克风','Preparing microphone'));
  try{
   unlock();
   if(engineState.state!=='ready')await updateStatus();
   if(!active(n))return;
   if(engineState.state==='unavailable')throw Error('speech');
   let started=false;
   const pcm=await session.mic.listen((v,talking)=>{
    if(!active(n))return;
    if(phase==='wait')setPhase('listen',again?L('请继续说','Anything else?'):L('我在听，请讲','I’m listening'));
    if(talking&&!started){started=true;$('phase').textContent=L('正在聆听','Listening')}
    level(v)
   });
   if(!active(n))return;
   setPhase('thinking',L('正在本机识别','Transcribing locally'));
   const res=await fetch('/asr',{method:'POST',signal:session.controller.signal,headers:{'Content-Type':'application/octet-stream'},body:pcm});
   const obj=await res.json();
   if(!active(n))return;
   if(!res.ok)throw Error(obj.error);
   if($('confirm').checked){
    setPhase('check',L('核对后发送','Check before sending'));
    $('draft').value=obj.text;$('draft').focus();return
   }
   await submit(obj.text,n)
  }catch(e){fail(e,n)}
 }
 $('call').onclick=()=>{
  if(busy||ticket||dialog.open)return;
  stopReplay();warn();dialog.showModal();listen()
 };
 $('correct').onsubmit=e=>{e.preventDefault();const n=seq;if(phase==='check')submit($('draft').value,n).catch(err=>fail(err,n))};
 action.onclick=()=>{if(phase==='listen')session.mic.stop();else listen()};
 $('hangup').onclick=$('endCall').onclick=leave;
 $('callDesk').onclick=()=>handoff();
 dialog.oncancel=e=>{e.preventDefault();leave()};
 document.addEventListener('visibilitychange',()=>{if(document.hidden)leave()});
 window.addEventListener('pagehide',leave);
 return {labels,leave,stopReplay,replay,update}
}
