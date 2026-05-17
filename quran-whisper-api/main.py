"""
Quran Whisper API — High-accuracy Arabic Quran speech-to-text with verse matching.

Uses tarteel-ai/whisper-base-ar-quran (WER 5.75%) fine-tuned for Quran recitation.
"""

import io
import os
import tempfile
import time
import uuid
from collections import deque
from contextlib import asynccontextmanager

import librosa
import numpy as np
import soundfile as sf
import torch
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, StreamingResponse
from pydantic import BaseModel
from transformers import WhisperForConditionalGeneration, WhisperProcessor, pipeline as hf_pipeline

from quran_corpus import QuranCorpus, VerseMatch

# ── Configuration ────────────────────────────────────────────────────────────

MODEL_ID = os.environ.get("MODEL_ID", "tarteel-ai/whisper-base-ar-quran")
MAX_AUDIO_SECONDS = int(os.environ.get("MAX_AUDIO_SECONDS", "30"))
CORS_ORIGINS = os.environ.get(
    "CORS_ORIGINS", "http://localhost:5173,http://localhost:5174"
).split(",")

# ── Globals ──────────────────────────────────────────────────────────────────

processor: WhisperProcessor | None = None
model: WhisperForConditionalGeneration | None = None
pipe = None  # transformers pipeline
corpus = QuranCorpus()
device = "cuda" if torch.cuda.is_available() else "cpu"


# ── Startup / Shutdown ───────────────────────────────────────────────────────

@asynccontextmanager
async def lifespan(_app: FastAPI):
    global processor, model, pipe
    print(f"Loading model {MODEL_ID} on {device}...")
    pipe = hf_pipeline(
        "automatic-speech-recognition",
        model=MODEL_ID,
        device=device,
    )
    processor = pipe.tokenizer  # for compatibility
    model = pipe.model
    print("Model loaded.")

    print("Loading Quran corpus...")
    corpus.load()
    print(f"Corpus loaded: {len(corpus.verses)} verses")

    yield

    # Cleanup
    del pipe, model, processor
    if torch.cuda.is_available():
        torch.cuda.empty_cache()


app = FastAPI(
    title="Quran Whisper API",
    description="High-accuracy Quran Arabic STT with verse matching",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Request Tracking ─────────────────────────────────────────────────────────

class RequestLog:
    """In-memory ring buffer of recent API requests for the dashboard."""
    def __init__(self, maxlen: int = 100):
        self.entries: deque[dict] = deque(maxlen=maxlen)
        self.active: dict[str, dict] = {}  # id -> entry
        self.stats = {"total": 0, "success": 0, "error": 0, "total_audio_s": 0.0, "total_inference_ms": 0}
        self._sse_clients: list = []

    def start(self, endpoint: str, audio_size: int, client_ip: str) -> str:
        rid = uuid.uuid4().hex[:8]
        entry = {
            "id": rid, "endpoint": endpoint, "status": "processing",
            "audio_bytes": audio_size, "client_ip": client_ip,
            "started_at": time.time(), "transcript": None,
            "matches": None, "duration_s": None, "inference_ms": None, "error": None,
        }
        self.active[rid] = entry
        self._broadcast(entry)
        return rid

    def complete(self, rid: str, transcript: str, matches: list | None, duration_s: float, inference_ms: int):
        entry = self.active.pop(rid, None)
        if not entry:
            return
        entry.update(status="done", transcript=transcript, matches=matches,
                     duration_s=round(duration_s, 2), inference_ms=inference_ms)
        self.entries.append(entry)
        self.stats["total"] += 1
        self.stats["success"] += 1
        self.stats["total_audio_s"] += duration_s
        self.stats["total_inference_ms"] += inference_ms
        self._broadcast(entry)

    def fail(self, rid: str, error: str):
        entry = self.active.pop(rid, None)
        if not entry:
            return
        entry.update(status="error", error=error,
                     inference_ms=int((time.time() - entry["started_at"]) * 1000))
        self.entries.append(entry)
        self.stats["total"] += 1
        self.stats["error"] += 1
        self._broadcast(entry)

    def subscribe(self):
        import asyncio
        q: asyncio.Queue = asyncio.Queue()
        self._sse_clients.append(q)
        return q

    def unsubscribe(self, q):
        try:
            self._sse_clients.remove(q)
        except ValueError:
            pass

    def _broadcast(self, entry: dict):
        import json
        data = json.dumps(entry, default=str)
        dead = []
        for q in self._sse_clients:
            try:
                q.put_nowait(data)
            except Exception:
                dead.append(q)
        for q in dead:
            self._sse_clients.remove(q)

    def snapshot(self) -> dict:
        return {
            "stats": self.stats.copy(),
            "active": list(self.active.values()),
            "recent": list(self.entries)[-20:],
        }

request_log = RequestLog()


# ── Response Models ──────────────────────────────────────────────────────────

class TranscribeResponse(BaseModel):
    transcript: str
    language: str
    duration_seconds: float


class VerseMatchResponse(BaseModel):
    verse_key: str
    chapter: int
    verse: int
    text_uthmani: str
    confidence: float


class TranscribeAndMatchResponse(BaseModel):
    transcript: str
    duration_seconds: float
    matches: list[VerseMatchResponse]


# ── Dashboard & SSE ──────────────────────────────────────────────────────────

DASHBOARD_HTML = """<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Quran Whisper API — Dashboard</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:system-ui,-apple-system,sans-serif;background:#0f172a;color:#e2e8f0;min-height:100vh}
.container{max-width:960px;margin:0 auto;padding:24px 16px}
h1{font-size:1.4rem;font-weight:600;margin-bottom:4px;color:#38bdf8}
.subtitle{font-size:.8rem;color:#64748b;margin-bottom:20px}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin-bottom:24px}
.stat{background:#1e293b;border-radius:12px;padding:16px;text-align:center;border:1px solid #334155}
.stat .val{font-size:1.8rem;font-weight:700;color:#38bdf8}
.stat .label{font-size:.7rem;text-transform:uppercase;letter-spacing:.05em;color:#94a3b8;margin-top:2px}
.stat.err .val{color:#f87171}
.section-title{font-size:.85rem;font-weight:600;color:#94a3b8;text-transform:uppercase;letter-spacing:.08em;margin:20px 0 8px}
.req-list{display:flex;flex-direction:column;gap:8px}
.req{background:#1e293b;border-radius:10px;padding:12px 16px;border:1px solid #334155;transition:border-color .3s}
.req.processing{border-color:#f59e0b;animation:pulse 1.5s ease-in-out infinite}
.req.done{border-color:#22c55e}.req.error{border-color:#f87171}
@keyframes pulse{0%,100%{opacity:1}50%{opacity:.7}}
.req-header{display:flex;align-items:center;gap:8px;font-size:.8rem;margin-bottom:4px}
.badge{font-size:.65rem;font-weight:600;padding:2px 8px;border-radius:999px;text-transform:uppercase}
.badge.processing{background:#f59e0b22;color:#fbbf24}.badge.done{background:#22c55e22;color:#4ade80}.badge.error{background:#f8717122;color:#fca5a5}
.req-meta{font-size:.7rem;color:#64748b;display:flex;gap:12px;flex-wrap:wrap}
.transcript{font-family:'Amiri','Noto Naskh Arabic',serif;direction:rtl;text-align:right;font-size:1rem;color:#fbbf24;margin-top:6px;line-height:1.8}
.matches{margin-top:4px;font-size:.75rem;color:#67e8f9}
.empty{text-align:center;padding:40px;color:#475569;font-size:.85rem}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px}
.dot.processing{background:#f59e0b}.dot.done{background:#22c55e}.dot.error{background:#f87171}
</style>
</head><body>
<div class="container">
  <h1>🕌 Quran Whisper API</h1>
  <p class="subtitle">Real-time transcription dashboard — <span id="model"></span> on <span id="device"></span></p>

  <div class="stats">
    <div class="stat"><div class="val" id="s-total">0</div><div class="label">Total Requests</div></div>
    <div class="stat"><div class="val" id="s-success">0</div><div class="label">Successful</div></div>
    <div class="stat err"><div class="val" id="s-errors">0</div><div class="label">Errors</div></div>
    <div class="stat"><div class="val" id="s-audio">0s</div><div class="label">Audio Processed</div></div>
    <div class="stat"><div class="val" id="s-active">0</div><div class="label">Active Now</div></div>
    <div class="stat"><div class="val" id="s-avg">—</div><div class="label">Avg Inference</div></div>
  </div>

  <div class="section-title">⏳ Active Requests</div>
  <div class="req-list" id="active-list"><div class="empty">No active requests</div></div>

  <div class="section-title">📋 Recent Requests</div>
  <div class="req-list" id="recent-list"><div class="empty">No requests yet</div></div>
</div>

<script>
const active = new Map();
const recent = [];

function fmt(ms) { return ms < 1000 ? ms + 'ms' : (ms/1000).toFixed(1) + 's'; }
function ago(ts) {
  const s = Math.floor((Date.now()/1000) - ts);
  return s < 60 ? s + 's ago' : Math.floor(s/60) + 'm ago';
}
function renderReq(e) {
  const cls = e.status;
  const transcript = e.transcript ? `<div class="transcript">${e.transcript}</div>` : '';
  const matchInfo = e.matches?.length ? `<div class="matches">🎯 ${e.matches.map(m => m.verse_key + ' (' + Math.round(m.confidence*100) + '%)').join(', ')}</div>` : '';
  const inf = e.inference_ms != null ? `<span>⚡ ${fmt(e.inference_ms)}</span>` : '';
  const dur = e.duration_s != null ? `<span>🎤 ${e.duration_s}s audio</span>` : '';
  const size = `<span>📦 ${(e.audio_bytes/1024).toFixed(1)}KB</span>`;
  const err = e.error ? `<div style="color:#fca5a5;font-size:.75rem;margin-top:4px">❌ ${e.error}</div>` : '';
  return `<div class="req ${cls}">
    <div class="req-header"><span class="dot ${cls}"></span><span class="badge ${cls}">${cls}</span>
      <span style="color:#94a3b8">${e.endpoint}</span>
      <span style="margin-left:auto;color:#475569;font-size:.65rem">${ago(e.started_at)}</span></div>
    <div class="req-meta">${size}${dur}${inf}<span>🌐 ${e.client_ip}</span></div>
    ${transcript}${matchInfo}${err}
  </div>`;
}

function updateStats() {
  fetch('/api/dashboard/snapshot').then(r => r.json()).then(d => {
    document.getElementById('s-total').textContent = d.stats.total;
    document.getElementById('s-success').textContent = d.stats.success;
    document.getElementById('s-errors').textContent = d.stats.error;
    document.getElementById('s-audio').textContent = Math.round(d.stats.total_audio_s) + 's';
    document.getElementById('s-active').textContent = d.active.length;
    const avg = d.stats.total > 0 ? Math.round(d.stats.total_inference_ms / d.stats.total) : null;
    document.getElementById('s-avg').textContent = avg ? fmt(avg) : '—';

    // Seed active & recent
    const al = document.getElementById('active-list');
    al.innerHTML = d.active.length ? d.active.map(renderReq).join('') : '<div class="empty">No active requests</div>';
    const rl = document.getElementById('recent-list');
    rl.innerHTML = d.recent.length ? d.recent.reverse().map(renderReq).join('') : '<div class="empty">No requests yet</div>';

    d.active.forEach(e => active.set(e.id, e));
    d.recent.forEach(e => recent.push(e));
  });
}

function startSSE() {
  const es = new EventSource('/api/dashboard/stream');
  es.onmessage = (ev) => {
    const e = JSON.parse(ev.data);
    if (e.status === 'processing') {
      active.set(e.id, e);
    } else {
      active.delete(e.id);
      recent.unshift(e);
      if (recent.length > 20) recent.pop();
    }
    // Re-render
    const al = document.getElementById('active-list');
    const activeArr = Array.from(active.values());
    al.innerHTML = activeArr.length ? activeArr.map(renderReq).join('') : '<div class="empty">No active requests</div>';
    const rl = document.getElementById('recent-list');
    rl.innerHTML = recent.length ? recent.map(renderReq).join('') : '<div class="empty">No requests yet</div>';
    updateStats();
  };
  es.onerror = () => { setTimeout(startSSE, 3000); es.close(); };
}

// Init
fetch('/api/health').then(r=>r.json()).then(d=>{
  document.getElementById('model').textContent = d.model;
  document.getElementById('device').textContent = d.device.toUpperCase();
});
updateStats();
startSSE();
setInterval(() => {
  // Refresh "ago" timestamps
  const al = document.getElementById('active-list');
  const activeArr = Array.from(active.values());
  if (activeArr.length) al.innerHTML = activeArr.map(renderReq).join('');
}, 5000);
</script>
</body></html>"""


@app.get("/", response_class=HTMLResponse)
async def dashboard():
    return DASHBOARD_HTML


@app.get("/api/dashboard/snapshot")
async def dashboard_snapshot():
    return request_log.snapshot()


@app.get("/api/dashboard/stream")
async def dashboard_stream():
    import asyncio
    q = request_log.subscribe()

    async def event_generator():
        try:
            while True:
                try:
                    data = await asyncio.wait_for(q.get(), timeout=30)
                    yield f"data: {data}\n\n"
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        except asyncio.CancelledError:
            pass
        finally:
            request_log.unsubscribe(q)

    return StreamingResponse(event_generator(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# ── Audio Processing ─────────────────────────────────────────────────────────

def _get_ffmpeg_path() -> str:
    """Get ffmpeg binary path, preferring imageio-ffmpeg bundled binary."""
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        return "ffmpeg"  # hope it's on PATH


def load_audio(file_bytes: bytes, filename: str) -> np.ndarray:
    """Load audio bytes into a 16kHz mono float32 numpy array."""
    import subprocess
    suffix = os.path.splitext(filename)[1] if filename else ".webm"
    if not suffix or suffix == ".":
        suffix = ".webm"

    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp.write(file_bytes)
        tmp_path = tmp.name

    wav_path = tmp_path + ".wav"
    try:
        # Convert any format to 16kHz mono WAV using ffmpeg
        ffmpeg = _get_ffmpeg_path()
        result = subprocess.run(
            [ffmpeg, "-y", "-i", tmp_path, "-ar", "16000", "-ac", "1", "-f", "wav", wav_path],
            capture_output=True, timeout=30,
        )
        if result.returncode == 0 and os.path.exists(wav_path):
            audio, _ = sf.read(wav_path, dtype="float32")
        else:
            stderr = result.stderr.decode(errors="replace") if result.stderr else ""
            print(f"[load_audio] ffmpeg failed (rc={result.returncode}): {stderr[:200]}")
            # Fallback: try soundfile directly (WAV, FLAC)
            try:
                audio, sr = sf.read(tmp_path, dtype="float32")
                if audio.ndim > 1:
                    audio = audio.mean(axis=1)
                if sr != 16000:
                    audio = librosa.resample(audio, orig_sr=sr, target_sr=16000)
            except Exception:
                audio, _ = librosa.load(tmp_path, sr=16000, mono=True)
    finally:
        for p in (tmp_path, wav_path):
            try:
                os.unlink(p)
            except OSError:
                pass

    # Enforce max duration
    max_samples = MAX_AUDIO_SECONDS * 16000
    if len(audio) > max_samples:
        audio = audio[:max_samples]

    return audio


def transcribe_audio(audio: np.ndarray) -> str:
    """Run Whisper inference on audio array, return Arabic transcript."""
    assert pipe is not None

    # tarteel-ai model is already fine-tuned for Quran Arabic
    result = pipe(
        {"raw": audio, "sampling_rate": 16000},
        chunk_length_s=30,  # cap to 30s segments
    )

    transcript = result["text"].strip()
    return transcript


# ── Endpoints ────────────────────────────────────────────────────────────────

@app.get("/api/health")
async def health():
    return {
        "status": "ok",
        "model": MODEL_ID,
        "device": device,
        "corpus_size": len(corpus.verses),
    }


@app.post("/api/transcribe", response_model=TranscribeResponse)
async def transcribe(request: Request, audio: UploadFile = File(...)):
    """Transcribe an audio file to Arabic text."""
    if not audio.filename:
        raise HTTPException(400, "No file provided")

    file_bytes = await audio.read()
    if not file_bytes:
        raise HTTPException(400, "Empty audio file")

    rid = request_log.start("/api/transcribe", len(file_bytes), request.client.host if request.client else "unknown")
    t0 = time.time()

    try:
        audio_array = load_audio(file_bytes, audio.filename)
    except Exception as e:
        import traceback; traceback.print_exc()
        request_log.fail(rid, f"Audio load: {e}")
        raise HTTPException(400, f"Could not process audio: {e}")

    duration = len(audio_array) / 16000
    try:
        transcript = transcribe_audio(audio_array)
    except Exception as e:
        import traceback; traceback.print_exc()
        request_log.fail(rid, f"Inference: {e}")
        raise HTTPException(500, f"Transcription failed: {e}")

    inference_ms = int((time.time() - t0) * 1000)
    request_log.complete(rid, transcript, None, duration, inference_ms)

    return TranscribeResponse(
        transcript=transcript,
        language="ar",
        duration_seconds=round(duration, 2),
    )


@app.post("/api/transcribe-and-match", response_model=TranscribeAndMatchResponse)
async def transcribe_and_match(
    request: Request,
    audio: UploadFile = File(...),
    chapter: int | None = Form(None),
    verse_keys: str | None = Form(None),
    top_k: int = Form(5),
):
    """
    Transcribe audio and match against Quran verses.

    Args:
        audio: Audio file (WAV, MP3, WebM, etc.)
        chapter: Optional chapter number to narrow search
        verse_keys: Optional comma-separated verse keys (e.g. "2:1,2:2,2:3")
        top_k: Number of top matches to return (default: 5)
    """
    if not audio.filename:
        raise HTTPException(400, "No file provided")

    file_bytes = await audio.read()
    if not file_bytes:
        raise HTTPException(400, "Empty audio file")

    rid = request_log.start("/api/transcribe-and-match", len(file_bytes), request.client.host if request.client else "unknown")
    t0 = time.time()

    try:
        audio_array = load_audio(file_bytes, audio.filename)
    except Exception as e:
        import traceback; traceback.print_exc()
        request_log.fail(rid, f"Audio load: {e}")
        raise HTTPException(400, f"Could not process audio: {e}")

    duration = len(audio_array) / 16000
    try:
        transcript = transcribe_audio(audio_array)
    except Exception as e:
        import traceback; traceback.print_exc()
        request_log.fail(rid, f"Inference: {e}")
        raise HTTPException(500, f"Transcription failed: {e}")

    # Parse verse keys if provided
    page_keys = verse_keys.split(",") if verse_keys else None

    matches = corpus.match(
        transcript=transcript,
        chapter=chapter,
        page_verse_keys=page_keys,
        top_k=top_k,
    )

    match_dicts = [
        {"verse_key": m.verse_key, "confidence": m.confidence}
        for m in matches
    ]
    inference_ms = int((time.time() - t0) * 1000)
    request_log.complete(rid, transcript, match_dicts, duration, inference_ms)

    return TranscribeAndMatchResponse(
        transcript=transcript,
        duration_seconds=round(duration, 2),
        matches=[
            VerseMatchResponse(
                verse_key=m.verse_key,
                chapter=m.chapter,
                verse=m.verse,
                text_uthmani=m.text_uthmani,
                confidence=m.confidence,
            )
            for m in matches
        ],
    )
