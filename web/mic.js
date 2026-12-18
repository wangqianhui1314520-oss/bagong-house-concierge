'use strict';

(() => {
  const RATE = 16000, WAIT = 9, LIMIT = 18, PAUSE = 0.9;
  const abort = () => new DOMException('Recording cancelled', 'AbortError');
  function release(stream) {
    for (const track of stream.getTracks()) {
      track.onended = null;
      track.stop();
    }
  }

  // Test for periodic voicing over lags of ~90–420 Hz. RMS alone can
  // trigger on fan noise or AGC-amplified hiss, even in a silent room.
  function pitched(frame) {
    for (let lag = 38; lag <= 176; lag += 2) {
      let correlation = 0, power = 0;
      for (let i = lag; i < frame.length; i += 2) {
        const x = frame[i], y = frame[i - lag];
        correlation += x * y;
        power += x * x + y * y;
      }
      if (2 * correlation > 0.48 * power) return true;
    }
    return false;
  }

  // One utterance. Keep a short lead-in for soft initial consonants, not
  // the entire wait for the guest. No WAV header: /asr expects s16le.
  function utterance() {
    const pcm = new DataView(new ArrayBuffer(LIMIT * RATE * 2));
    let count = 0, first = -1, last = 0, streak = 0, noise = 0.003;
    function push(frame) {
      let energy = 0;
      for (let i = 0; i < frame.length; i++) {
        const x = frame[i];
        energy += x * x;
        pcm.setInt16(2 * count++, Math.max(-32768, Math.min(32767, Math.round(x * 32768))), true);
      }
      const rms = Math.sqrt(energy / frame.length);
      // Require 80 ms to start, then admit softer 40 ms syllables. Update
      // the noise floor between words without chasing the speaker's level.
      const ongoing = first >= 0;
      const threshold = ongoing ? Math.max(0.003, noise * 1.25) : Math.max(0.006, noise * 1.9);
      if (rms > threshold && pitched(frame)) {
        streak++;
      } else {
        streak = 0;
        if (!ongoing || rms < noise * 1.5) noise += 0.06 * (Math.min(0.025, rms) - noise);
      }
      const speaking = streak >= (ongoing ? 2 : 4);
      if (speaking) {
        if (first < 0) first = Math.max(0, count - RATE * 0.4);
        last = count;
      }
      const level = Math.min(1, Math.sqrt(Math.max(0, rms - noise) * 10));
      const done = first < 0 ? count >= WAIT * RATE : count - last >= PAUSE * RATE;
      return {level, speaking, done: done || count >= LIMIT * RATE};
    }
    return {
      push,
      result: () => first < 0 ? null : pcm.buffer.slice(first * 2, Math.min(count, last + RATE * 0.6) * 2)
    };
  }

  window.createBagongMic = function () {
    let active = null, closed = false;
    function listen(onLevel) {
      if (closed) return Promise.reject(abort());
      if (active) return Promise.reject(new DOMException('Already recording', 'InvalidStateError'));

      return new Promise((resolve, reject) => {
        let ctx, stream, source, filter, recorder, audio, waitTimer, limitTimer;
        const cancel = () => finish(abort());
        const visibility = () => { if (document.hidden) cancel(); };
        const failed = () => finish(new DOMException('Audio input lost', 'NotReadableError'));

        function finish(error) {
          if (active !== finish) return;
          active = null;
          clearTimeout(waitTimer);
          clearTimeout(limitTimer);
          window.removeEventListener('pagehide', cancel);
          document.removeEventListener('visibilitychange', visibility);
          if (stream) release(stream);
          if (recorder) {
            recorder.port.onmessage = null;
            recorder.port.close();
            recorder.onprocessorerror = null;
            recorder.disconnect();
          }
          source?.disconnect();
          filter?.disconnect();
          ctx?.close().catch(() => {});
          if (error) return reject(error);
          const result = audio?.result();
          if (result) resolve(result);
          else reject(new DOMException('No speech detected', 'NoSpeechError'));
        }

        async function start() {
          if (document.hidden) throw abort();
          if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext || !window.AudioWorkletNode)
            throw new DOMException('Microphone or Web Audio unavailable', 'NotSupportedError');
          window.addEventListener('pagehide', cancel);
          document.addEventListener('visibilitychange', visibility);
          // Let Web Audio use its native band-limited resampler at the input
          // instead of skipping samples from a 44.1/48 kHz device.
          ctx = new AudioContext({sampleRate: RATE});
          if (!ctx.audioWorklet || ctx.sampleRate !== RATE)
            throw new DOMException('16 kHz recording unavailable', 'NotSupportedError');
          await Promise.all([
            ctx.resume(),
            ctx.audioWorklet.addModule('/recorder.js'),
            navigator.mediaDevices.getUserMedia({audio: {
              channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true
            }}).then(input => {
              // Permission can resolve long after stop()/close() or a new listen().
              if (active !== finish) return release(input);
              stream = input;
              for (const track of stream.getAudioTracks()) track.onended = failed;
              waitTimer = setTimeout(() => finish(), WAIT * 1000);
              limitTimer = setTimeout(() => finish(), LIMIT * 1000);
            })
          ]);
          if (active !== finish) return;
          audio = utterance();
          source = ctx.createMediaStreamSource(stream);
          filter = ctx.createBiquadFilter();
          filter.type = 'highpass';
          filter.frequency.value = 90;
          recorder = new AudioWorkletNode(ctx, 'bagong-recorder', {
            channelCount: 1, channelCountMode: 'explicit', numberOfOutputs: 0
          });
          recorder.onprocessorerror = failed;
          recorder.port.onmessage = ({data}) => {
            if (active !== finish) return;
            try {
              const {level, speaking, done} = audio.push(data);
              if (speaking) {
                // Wall-clock fallback if a muted device stops delivering frames.
                clearTimeout(waitTimer);
                waitTimer = setTimeout(() => finish(), PAUSE * 1000 + 100);
              }
              onLevel?.(level, speaking);
              if (done) finish();
            } catch (error) { finish(error); }
          };
          source.connect(filter).connect(recorder);
        }

        active = finish;
        start().catch(finish);
      });
    }
    return {
      listen,
      stop() { active?.(); },
      close() { closed = true; active?.(abort()); }
    };
  };
})();
