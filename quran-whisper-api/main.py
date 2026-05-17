"""
Quran Whisper API — High-accuracy Arabic Quran speech-to-text with verse matching.

Uses tarteel-ai/whisper-base-ar-quran (WER 5.75%) fine-tuned for Quran recitation.
"""

import io
import os
import tempfile
from contextlib import asynccontextmanager

import librosa
import numpy as np
import soundfile as sf
import torch
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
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

    # tarteel-ai model is already fine-tuned for Quran Arabic,
    # no need to force language — it only outputs Arabic
    result = pipe({"raw": audio, "sampling_rate": 16000})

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
async def transcribe(audio: UploadFile = File(...)):
    """Transcribe an audio file to Arabic text."""
    if not audio.filename:
        raise HTTPException(400, "No file provided")

    file_bytes = await audio.read()
    if not file_bytes:
        raise HTTPException(400, "Empty audio file")

    try:
        audio_array = load_audio(file_bytes, audio.filename)
    except Exception as e:
        import traceback; traceback.print_exc()
        raise HTTPException(400, f"Could not process audio: {e}")

    duration = len(audio_array) / 16000
    try:
        transcript = transcribe_audio(audio_array)
    except Exception as e:
        import traceback; traceback.print_exc()
        raise HTTPException(500, f"Transcription failed: {e}")

    return TranscribeResponse(
        transcript=transcript,
        language="ar",
        duration_seconds=round(duration, 2),
    )


@app.post("/api/transcribe-and-match", response_model=TranscribeAndMatchResponse)
async def transcribe_and_match(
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

    try:
        audio_array = load_audio(file_bytes, audio.filename)
    except Exception as e:
        import traceback; traceback.print_exc()
        raise HTTPException(400, f"Could not process audio: {e}")

    duration = len(audio_array) / 16000
    try:
        transcript = transcribe_audio(audio_array)
    except Exception as e:
        import traceback; traceback.print_exc()
        raise HTTPException(500, f"Transcription failed: {e}")

    # Parse verse keys if provided
    page_keys = verse_keys.split(",") if verse_keys else None

    matches = corpus.match(
        transcript=transcript,
        chapter=chapter,
        page_verse_keys=page_keys,
        top_k=top_k,
    )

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
