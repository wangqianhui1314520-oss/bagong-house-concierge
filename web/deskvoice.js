'use strict';
// 前台语音：
//  ① 接待中 —— 麦克风听写进回复框、朗读草稿、朗读住客消息；
//  ② 前台就绪 —— 直接和贾维斯对话（本机识别 → AI 回答 → 贾维斯音色播报，粒子球同步）。
// 识别（SenseVoice）与合成（Jarvis 音色）都在本机完成；内容仍过敏感词检查。
(() => {
  if (typeof createBagongMic !== 'function' || typeof narration !== 'function') return;

  const note = (t) => { $('draftnote').textContent = t; };
  const phase = (p) => { voicePhase = p; mode(); };
  const orbLevel = (v) => { const o = $('orb'); if (o) o.dataset.level = v.toFixed(2); };
  const authHeaders = () => ({ 'X-Account': String(session.user.id) });

  let audio = null;
  function unlock() {
    if (!audio || audio.state === 'closed') audio = new AudioContext();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
    window.speechSynthesis?.getVoices();
    return audio;
  }

  /* ---------- 朗读（接待中 + 就绪页共用） ---------- */
  const speakBtn = $('speak');
  let speaker = null;

  function stopSpeak() {
    if (!speaker) return;
    speaker.cancel();
    speaker = null;
    if (speakBtn) {
      speakBtn.setAttribute('aria-pressed', 'false');
      $('speakLabel').textContent = '朗读草稿';
    }
    orbLevel(0);
    phase('');
  }

  async function speak(text, lang) {
    const body = String(text || '').trim().slice(0, 350);
    if (!body) return false;
    stopSpeak();
    const sp = narration(unlock(), () => {}, true, orbLevel);
    speaker = sp;
    if (speakBtn) {
      speakBtn.setAttribute('aria-pressed', 'true');
      $('speakLabel').textContent = '停止朗读';
    }
    phase('speak');
    const ok = await sp.finish(body, lang === 'en' ? 'en' : 'zh');
    if (speaker === sp) {
      speaker = null;
      if (speakBtn) {
        speakBtn.setAttribute('aria-pressed', 'false');
        $('speakLabel').textContent = '朗读草稿';
      }
      orbLevel(0);
      phase('');
    }
    return ok;
  }

  async function read(text, lang) {
    const body = String(text || '').trim().slice(0, 350);
    if (!body) { note('没有可朗读的内容。'); return; }
    if (speaker) { stopSpeak(); return; }
    const ok = await speak(body, lang);
    if (!ok) toast('未能播报，请查看文字内容。');
  }

  /* ---------- 接待中：麦克风听写 ---------- */
  const micBtn = $('mic');
  let recorder = null, dictating = false;

  async function dictate() {
    if (!session || dictating) return;
    if (recorder) { recorder.stop(); return; }
    stopSpeak();
    dictating = true;
    micBtn.setAttribute('aria-pressed', 'true');
    $('micLabel').textContent = '正在聆听…';
    note('正在本机识别，说完停顿即自动停止。');
    phase('listen');
    try {
      recorder = createBagongMic();
      const pcm = await recorder.listen(orbLevel);
      recorder = null;
      $('micLabel').textContent = '识别中…';
      phase('asr');
      const res = await fetch('/asr', {
        method: 'POST', credentials: 'same-origin',
        headers: { ...authHeaders(), 'Content-Type': 'application/octet-stream' },
        body: pcm
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw Error(data.error || 'speech');
      const text = String(data.text || '').trim();
      if (!text) throw Error('silent');
      const room = 300 - entry.value.length - (entry.value ? 1 : 0);
      if (room <= 0) toast('输入框已满，请先精简内容。');
      else {
        entry.value += (entry.value ? '\n' : '') + text.slice(0, room);
        entry.dispatchEvent(new Event('input'));
        note('语音已转成文字，发送前请核对。');
      }
    } catch (e) {
      const code = e && e.message, name = e && e.name;
      note(code === 'blocked' ? '语音里有证件、号码等敏感内容，未填入。'
        : (code === 'silent' || name === 'NoSpeechError') ? '没听清，请再说一次。'
        : code === 'unauthorized' ? '登录已失效，请重新登录。'
        : (name === 'NotAllowedError' || name === 'SecurityError') ? '请允许此页面使用麦克风后再试。'
        : (name === 'NotFoundError' || name === 'NotReadableError') ? '没有找到可用的麦克风，请检查设备后重试。'
        : '本机语音服务未就绪，请稍后再试。');
    } finally {
      recorder = null;
      dictating = false;
      micBtn.setAttribute('aria-pressed', 'false');
      $('micLabel').textContent = '语音输入';
      orbLevel(0);
      phase('');
    }
  }

  /* ---------- 前台就绪：和贾维斯对话 ---------- */
  const idleMic = $('idleMic'), idleState = $('idleVoiceState');
  let idleRecorder = null, lastTopic = '', idleSeq = 0;

  function words(r) {
    const english = r.lang === 'en';
    if (r.answer && r.provider === 'kimi-k3.1-pro') return r.answer;
    const text = (r.cards || []).map(c => english ? c.answerEn : c.answerZh).join(' ');
    return text || (english ? 'I don’t have confirmed information about that.' : '这件事还没有确切资料。');
  }

  // A newer question (typed or spoken) supersedes the one still being answered or spoken.
  async function askJarvis(question, mine) {
    const q = String(question || '').trim().slice(0, 300);
    if (!q) { idleState.textContent = '请先说一句话，或在下面输入问题。'; return; }
    const my = mine || ++idleSeq;
    $('idleHeard').textContent = '我问：' + q;
    $('idleReply').textContent = '';
    $('idleAnswer').hidden = false;
    idleState.textContent = '正在查阅资料…';
    phase('ask');
    try {
      const res = await fetch('/ask', {
        method: 'POST', credentials: 'same-origin',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: q, previous: lastTopic, lang: /[\u4e00-\u9fff]/.test(q) ? 'zh' : 'en' })
      });
      const data = await res.json().catch(() => ({}));
      if (my !== idleSeq) return;
      if (!res.ok) throw Error(data.error || 'invalid');
      lastTopic = (data.cards && data.cards.length ? data.cards[data.cards.length - 1].id : '') || '';
      const answer = words(data);
      const who = data.provider === 'kimi-k3.1-pro' ? 'Kimi 回答' : '本地资料回答';
      $('idleReply').textContent = answer;
      idleState.textContent = who + ' · 正在播报';
      const ok = await speak(answer, data.lang === 'en' ? 'en' : 'zh');
      if (my !== idleSeq) return;
      idleState.textContent = ok ? who + ' · 播报结束' : who + ' · 未能播报，请看文字';
    } catch (e) {
      if (my !== idleSeq) return;
      const code = e && e.message;
      idleState.textContent = code === 'blocked' ? '问题里有证件、号码等敏感内容，未发送。'
        : code === 'unauthorized' ? '登录已失效，请重新登录。'
        : code === 'slow_down' ? '操作太频繁，请稍后再试。'
        : '暂时无法连接本机服务。';
    }
  }

  async function idleTalk() {
    if (!session) return;
    if (idleRecorder) { idleRecorder.stop(); return; }
    const my = ++idleSeq;   // 打断上一条回答，直接开始听
    stopSpeak();
    idleMic.setAttribute('aria-pressed', 'true');
    $('idleMicLabel').textContent = '正在聆听…';
    idleState.textContent = '正在本机识别，说完停顿即自动停止。';
    phase('listen');
    try {
      idleRecorder = createBagongMic();
      const pcm = await idleRecorder.listen(orbLevel);
      idleRecorder = null;
      if (my !== idleSeq) return;
      $('idleMicLabel').textContent = '识别中…';
      phase('asr');
      const res = await fetch('/asr', {
        method: 'POST', credentials: 'same-origin',
        headers: { ...authHeaders(), 'Content-Type': 'application/octet-stream' },
        body: pcm
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw Error(data.error || 'speech');
      const text = String(data.text || '').trim();
      if (!text) throw Error('silent');
      await askJarvis(text, my);
    } catch (e) {
      if (my === idleSeq) {
        const code = e && e.message, name = e && e.name;
        idleState.textContent = code === 'blocked' ? '语音里有证件、号码等敏感内容，未发送。'
          : (code === 'silent' || name === 'NoSpeechError') ? '没听清，请再说一次。'
          : code === 'unauthorized' ? '登录已失效，请重新登录。'
          : (name === 'NotAllowedError' || name === 'SecurityError') ? '请允许此页面使用麦克风后再试。'
          : (name === 'NotFoundError' || name === 'NotReadableError') ? '没有找到可用的麦克风，可在下方打字提问。'
          : '本机语音服务未就绪，请稍后再试。';
      }
    } finally {
      idleRecorder = null;
      idleMic.setAttribute('aria-pressed', 'false');
      $('idleMicLabel').textContent = '和贾维斯对话';
      orbLevel(0);
      if (my === idleSeq) phase('');
    }
  }

  micBtn.onclick = dictate;
  speakBtn.onclick = () => read(entry.value, cur && cur.language === 'EN' ? 'en' : 'zh');
  idleMic.onclick = idleTalk;
  $('idleAsk').onsubmit = (e) => {
    e.preventDefault();
    if (!session) return;
    const text = $('idleEntry').value.trim();
    if (!text) { idleState.textContent = '请先输入问题。'; return; }
    $('idleEntry').value = '';
    askJarvis(text);
  };

  window.deskVoice = { read, stop: stopSpeak, ask: askJarvis };
  window.addEventListener('pagehide', () => {
    if (recorder) recorder.close();
    if (idleRecorder) idleRecorder.close();
    stopSpeak();
  });
})();
