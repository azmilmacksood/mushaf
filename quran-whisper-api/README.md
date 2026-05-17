# Quran Whisper API

FastAPI backend for high-accuracy Quran verse detection using the Tarteel AI Whisper model.

## Features

- **Arabic Quran STT** — Uses `tarteel-ai/whisper-base-ar-quran` (WER 5.75%) fine-tuned for Quran recitation
- **Verse matching** — Fuzzy matching of transcribed text against Quran corpus with Arabic normalization
- **Streaming support** — Accepts audio chunks for near-real-time transcription
- **CORS enabled** — Ready to connect from the Quran app frontend

## Setup

```bash
cd quran-whisper-api
pip install -r requirements.txt
python -m uvicorn main:app --reload --port 8000
```

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/transcribe` | Transcribe audio file → Arabic text |
| `POST` | `/api/transcribe-and-match` | Transcribe + match against Quran verses |
| `GET`  | `/api/health` | Health check |

## Model

Uses HuggingFace `tarteel-ai/whisper-base-ar-quran` — a Whisper-base model fine-tuned on Quran recitations with a Word Error Rate of 5.75%. The model is downloaded automatically on first request.

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `MODEL_ID` | `tarteel-ai/whisper-base-ar-quran` | HuggingFace model ID |
| `QURAN_JSON_PATH` | `quran_corpus.json` | Path to Quran text corpus |
| `MAX_AUDIO_SECONDS` | `30` | Maximum audio duration accepted |
| `CORS_ORIGINS` | `http://localhost:5173,http://localhost:5174` | Allowed CORS origins |
