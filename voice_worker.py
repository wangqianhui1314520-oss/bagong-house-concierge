"""Local, serial voice RPC. Audio enters and leaves only through the JSON pipes."""
import base64
import binascii
import importlib.util
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import types
import wave
from functools import cache

sys.dont_write_bytecode = True
HOME = Path(os.environ.get("BAGONG_JARVIS_HOME") or r"D:\Jarvis")
MODELS = HOME / "models"
SR = 16000
MAX_BYTES = 20 * SR * 2
MAX_TEXT = 350


def jarvis_tts():
    # Import only the speech code. Its default .models import would read the
    # personal assistant's preferences; supply our own explicit model instead.
    package = types.ModuleType("_bagong_jarvis")
    package.models = types.SimpleNamespace()
    sys.modules[package.__name__] = package
    spec = importlib.util.spec_from_file_location("_bagong_jarvis.tts", HOME / "jarvis/tts.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


# Windows OneCore exposes Kangkang (a native Mandarin male voice) even when
# desktop SAPI lists only Huihui. Text is stdin data, never script or SSML.
ONECORE = r"""
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]
$zh = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.Language -eq 'zh-CN' }
$voice = $zh | Where-Object { $_.Gender -eq 'Male' } | Select-Object -First 1
if (!$voice) { $voice = $zh | Select-Object -First 1 }
if (!$voice) { throw 'No zh-CN voice' }
$s = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::new()
$s.Voice = $voice
$s.Options.AudioPitch = 0.91
$s.Options.SpeakingRate = 1.03
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
$op = $s.SynthesizeTextToStreamAsync([Console]::In.ReadToEnd())
$m = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1
$task = $m.MakeGenericMethod([Windows.Media.SpeechSynthesis.SpeechSynthesisStream]).Invoke($null, @($op))
$audio = $task.GetAwaiter().GetResult()
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::WriteLine($voice.DisplayName)
[System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($audio).CopyTo([Console]::OpenStandardOutput())
"""


SYSTEM_EN = r"""
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voice = $s.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like 'en-*' } | Select-Object -First 1
if (!$voice) { throw 'No English voice' }
$s.SelectVoice($voice.VoiceInfo.Name)
$stream = New-Object System.IO.MemoryStream
$s.SetOutputToWaveStream($stream)
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
$s.Speak([Console]::In.ReadToEnd())
$s.SetOutputToNull()
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::WriteLine($voice.VoiceInfo.Name)
$stream.WriteTo([Console]::OpenStandardOutput())
$s.Dispose()
"""


class VoiceError(Exception):
    """Only messages from this exception may be returned to callers."""


@cache
def recognizer():
    import sherpa_onnx as sherpa

    d = MODELS / "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09"
    model, tokens, silero = d / "model.int8.onnx", d / "tokens.txt", MODELS / "silero_vad.onnx"
    if not all(path.is_file() for path in (model, tokens, silero)):
        raise VoiceError("Missing SenseVoice or Silero model")
    cfg = sherpa.VadModelConfig()
    cfg.sample_rate = SR
    cfg.silero_vad.model = str(silero)
    cfg.silero_vad.window_size = 512
    cfg.silero_vad.threshold = 0.45
    cfg.silero_vad.min_speech_duration = 0.15
    cfg.silero_vad.min_silence_duration = 0.55
    cfg.silero_vad.max_speech_duration = 22
    vad = sherpa.VoiceActivityDetector(cfg, buffer_size_in_seconds=25)
    asr = sherpa.OfflineRecognizer.from_sense_voice(
        model=str(model), tokens=str(tokens), num_threads=2, language="auto", use_itn=True
    )
    return vad, asr


def transcribe(samples):
    import numpy as np

    vad, asr = recognizer()
    # One window per call is important: Silero's segment starts are measured
    # from the end of each input block. Keep 150 ms for soft consonants.
    margin = SR * 150 // 1000
    x = np.pad(samples, (margin, SR * 3 // 4))
    speech = []
    try:
        for i in range(0, len(x) - 511, 512):
            vad.accept_waveform(x[i:i + 512])
        vad.flush()
        while not vad.empty():
            segment = vad.front
            start, end = segment.start, segment.start + len(segment.samples)
            # An abrupt burst of steady fan noise can trigger Silero. Require
            # a little energy variation across 20 ms frames inside the segment.
            frames = x[start:start + (end - start) // 320 * 320].reshape(-1, 320)
            energy = np.mean(frames ** 2, axis=1)
            energy = energy[energy > 0]
            if energy.size and np.percentile(energy, 90) > 1.5 * np.percentile(energy, 10):
                speech.append(x[max(start - margin, 0):end + margin])
            vad.pop()
    finally:
        vad.reset()
    if not speech:
        return ""
    stream = asr.create_stream()
    stream.accept_waveform(SR, np.concatenate(speech))
    asr.decode_stream(stream)
    text = re.sub(r"<\|[^|]*\|>", "", stream.result.text).strip()
    if text.isupper():
        text = re.sub(r"\bi\b", "I", text.capitalize())
    return text


@cache
def speaker():
    model = MODELS / "jarvis/jarvis-high.onnx"
    if os.environ.get('BAGONG_EN_VOICE')=='system':
        return jarvis_tts(), None
    if not model.is_file() or not model.with_suffix(".onnx.json").is_file():
        raise VoiceError("Missing Jarvis voice model")
    tts = jarvis_tts()
    return tts, tts.PiperSpeaker(model)


def synthesize(lang, text):
    import numpy as np
    from scipy.signal import resample_poly

    tts, piper = speaker()
    rate = tts.SR_OUT
    if lang == "zh" or piper is None:
        shell = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
        script = ONECORE if lang == "zh" else SYSTEM_EN
        proc = subprocess.run(
            [str(shell), "-NoProfile", "-NonInteractive", "-Command", script],
            input=text.encode(), capture_output=True, check=True, timeout=15,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
        name, wav = proc.stdout.split(b"\n", 1)
        voice = name.decode().strip()
        with wave.open(io.BytesIO(wav)) as w:
            if w.getnchannels() != 1 or w.getsampwidth() != 2:
                raise VoiceError("Unsupported OneCore audio format")
            raw = np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(np.float32) / 32768
            # Upsample before the original Jarvis filter (8.5 kHz low-pass).
            samples = tts.metallic(resample_poly(raw, rate, w.getframerate()), rate)
    else:
        voice = "Piper jarvis-high"
        chunks = list(piper.synth(text))
        if not chunks:
            raise VoiceError("No English speech to synthesize")
        samples = np.concatenate(chunks)
    if not samples.size or not np.isfinite(samples).all() or np.max(np.abs(samples)) < 0.001:
        raise VoiceError("Empty speech")
    return voice, samples, rate


@cache
def probe():
    # Cache only readiness metadata, never audio or guest input.
    from scipy.signal import resample_poly

    zh, sample, rate = synthesize("zh", "欢迎光临。")
    if not transcribe(resample_poly(sample, SR, rate)):
        raise VoiceError("Speech recognition self-test failed")
    en, _, _ = synthesize("en", "Good morning.")
    return {"asr": "SenseVoice + Silero VAD", "zh": zh + " + Jarvis metallic",
            "en": en + " + Jarvis metallic"}


def dispatch(request):
    if not isinstance(request, dict):
        raise VoiceError("Invalid request")
    op = request.get("op")
    if op == "probe":
        return probe()
    if op == "asr":
        import numpy as np

        audio = request.get("audio")
        if not isinstance(audio, str) or len(audio) > 4 * ((MAX_BYTES + 2) // 3):
            raise VoiceError("Invalid audio length")
        try:
            raw = base64.b64decode(audio, validate=True)
        except (binascii.Error, ValueError):
            raise VoiceError("Invalid base64 audio") from None
        if not raw or len(raw) > MAX_BYTES or len(raw) % 2:
            raise VoiceError("Invalid PCM length")
        samples = np.frombuffer(raw, "<i2").astype(np.float32) / 32768
        return {"text": transcribe(samples)}
    if op == "tts":
        import numpy as np

        text, lang = request.get("text"), request.get("lang")
        if lang not in ("zh", "en") or not isinstance(text, str) or not 1 <= len(text.strip()) <= MAX_TEXT:
            raise VoiceError("Invalid speech request")
        _, samples, rate = synthesize(lang, text.strip())
        wav = io.BytesIO()
        with wave.open(wav, "wb") as w:
            w.setparams((1, 2, rate, 0, "NONE", "not compressed"))
            w.writeframes((np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes())
        return {"audio": base64.b64encode(wav.getvalue()).decode("ascii")}
    raise VoiceError("Unknown operation")


def serve():
    # Keep third-party console output out of the serialized RPC stream.
    with os.fdopen(os.dup(sys.stdout.fileno()), "wb") as pipe, open(os.devnull, "wb") as null:
        os.dup2(null.fileno(), sys.stdout.fileno())
        for line in sys.stdin.buffer:
            try:
                reply = {"ok": True, **dispatch(json.loads(line))}
            except VoiceError as exc:
                reply = {"ok": False, "error": str(exc)}
            except (json.JSONDecodeError, UnicodeError, RecursionError):
                reply = {"ok": False, "error": "Invalid JSON"}
            except Exception:
                reply = {"ok": False, "error": "Local voice engine unavailable"}
            pipe.write(json.dumps(reply, ensure_ascii=False, separators=(",", ":")).encode() + b"\n")
            pipe.flush()
            del reply, line


if __name__ == "__main__":
    serve()
