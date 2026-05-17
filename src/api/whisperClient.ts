/**
 * Client for the Quran Whisper API backend.
 * Records audio from the microphone and sends it to the server
 * for high-accuracy Quran Arabic STT + verse matching.
 */

const DEFAULT_API_URL = 'http://localhost:8000';

export interface WhisperTranscribeResult {
  transcript: string;
  duration_seconds: number;
}

export interface WhisperVerseMatch {
  verse_key: string;
  chapter: number;
  verse: number;
  text_uthmani: string;
  confidence: number;
}

export interface WhisperMatchResult {
  transcript: string;
  duration_seconds: number;
  matches: WhisperVerseMatch[];
}

/**
 * Check if the Whisper API backend is available.
 */
export async function checkWhisperHealth(
  apiUrl = DEFAULT_API_URL,
): Promise<boolean> {
  try {
    const res = await fetch(`${apiUrl}/api/health`, { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Transcribe audio and match against Quran verses using the Whisper backend.
 */
export async function whisperTranscribeAndMatch(
  audioBlob: Blob,
  options: {
    apiUrl?: string;
    chapter?: number;
    verseKeys?: string[];
    topK?: number;
  } = {},
): Promise<WhisperMatchResult> {
  const { apiUrl = DEFAULT_API_URL, chapter, verseKeys, topK = 5 } = options;

  const formData = new FormData();
  formData.append('audio', audioBlob, 'recitation.webm');
  if (chapter != null) formData.append('chapter', String(chapter));
  if (verseKeys?.length) formData.append('verse_keys', verseKeys.join(','));
  formData.append('top_k', String(topK));

  const res = await fetch(`${apiUrl}/api/transcribe-and-match`, {
    method: 'POST',
    body: formData,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Whisper API error ${res.status}: ${text}`);
  }

  return res.json();
}

/**
 * Audio recorder that captures microphone input and provides chunks for the Whisper API.
 * Uses MediaRecorder API to capture audio in WebM/Opus format.
 */
export class AudioChunkRecorder {
  private mediaRecorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private chunks: Blob[] = [];
  private _isRecording = false;

  get isRecording(): boolean {
    return this._isRecording;
  }

  /** Start recording from the microphone */
  async start(): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        sampleRate: 16000,
        echoCancellation: true,
        noiseSuppression: true,
      },
    });

    // Prefer webm/opus, fall back to whatever is available
    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';

    this.mediaRecorder = new MediaRecorder(this.stream, mimeType ? { mimeType } : {});
    this.chunks = [];

    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };

    this.mediaRecorder.start(1000); // collect data every second
    this._isRecording = true;
  }

  /** Stop recording and return the full audio blob */
  stop(): Promise<Blob> {
    return new Promise((resolve) => {
      if (!this.mediaRecorder || this.mediaRecorder.state === 'inactive') {
        resolve(new Blob(this.chunks));
        this.cleanup();
        return;
      }

      this.mediaRecorder.onstop = () => {
        const blob = new Blob(this.chunks, { type: this.mediaRecorder?.mimeType || 'audio/webm' });
        this.cleanup();
        resolve(blob);
      };

      this.mediaRecorder.stop();
      this._isRecording = false;
    });
  }

  /** Get the current recording as a blob without stopping */
  getCurrentBlob(): Blob {
    return new Blob(this.chunks, { type: this.mediaRecorder?.mimeType || 'audio/webm' });
  }

  /** Take the current chunks and reset the buffer (for periodic sending) */
  takeChunk(): Blob {
    const blob = new Blob(this.chunks, { type: this.mediaRecorder?.mimeType || 'audio/webm' });
    this.chunks = [];
    return blob;
  }

  private cleanup(): void {
    this._isRecording = false;
    if (this.stream) {
      this.stream.getTracks().forEach(t => t.stop());
      this.stream = null;
    }
    this.mediaRecorder = null;
  }
}
