/**
 * Client for in-browser Whisper inference via Web Worker.
 * Manages the worker lifecycle, model loading, and audio transcription.
 */

export type WhisperLocalStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface WhisperLocalResult {
  transcript: string;
  inferenceMs: number;
}

type StatusCallback = (status: WhisperLocalStatus, message: string, progress?: number) => void;

export class WhisperLocalClient {
  private worker: Worker | null = null;
  private status: WhisperLocalStatus = 'idle';
  private statusCallbacks: Set<StatusCallback> = new Set();
  private pendingRequests = new Map<string, {
    resolve: (result: WhisperLocalResult) => void;
    reject: (err: Error) => void;
  }>();
  private requestCounter = 0;

  get currentStatus(): WhisperLocalStatus {
    return this.status;
  }

  get isReady(): boolean {
    return this.status === 'ready';
  }

  onStatus(cb: StatusCallback): () => void {
    this.statusCallbacks.add(cb);
    return () => this.statusCallbacks.delete(cb);
  }

  private notifyStatus(status: WhisperLocalStatus, message: string, progress?: number) {
    this.status = status;
    this.statusCallbacks.forEach(cb => cb(status, message, progress));
  }

  /** Initialize the worker and start loading the model */
  async load(): Promise<void> {
    if (this.worker) return;
    if (this.status === 'loading') return;

    this.notifyStatus('loading', 'Starting worker…');

    return new Promise<void>((resolve, reject) => {
      this.worker = new Worker(
        new URL('../workers/whisperWorker.ts', import.meta.url),
        { type: 'module' }
      );

      let resolved = false;

      this.worker.onmessage = (e: MessageEvent) => {
        const msg = e.data;

        if (msg.type === 'status') {
          this.notifyStatus(msg.status, msg.message, msg.progress);
          if (msg.status === 'ready' && !resolved) {
            resolved = true;
            resolve();
          } else if (msg.status === 'error' && !resolved) {
            resolved = true;
            reject(new Error(msg.message));
          }
        } else if (msg.type === 'result') {
          const pending = this.pendingRequests.get(msg.id);
          if (pending) {
            this.pendingRequests.delete(msg.id);
            if (msg.error) {
              pending.reject(new Error(msg.error));
            } else {
              pending.resolve({
                transcript: msg.transcript,
                inferenceMs: msg.inferenceMs,
              });
            }
          }
        }
      };

      this.worker.onerror = (err) => {
        this.notifyStatus('error', err.message);
        if (!resolved) {
          resolved = true;
          reject(new Error(err.message));
        }
      };

      this.worker.postMessage({ type: 'load' });
    });
  }

  /**
   * Transcribe a Float32Array of audio samples.
   * Audio should be mono, 16kHz.
   */
  transcribe(audio: Float32Array, sampleRate = 16000): Promise<WhisperLocalResult> {
    if (!this.worker || this.status !== 'ready') {
      return Promise.reject(new Error('Whisper model not loaded'));
    }

    const id = `req-${++this.requestCounter}`;

    return new Promise((resolve, reject) => {
      this.pendingRequests.set(id, { resolve, reject });
      this.worker!.postMessage(
        { type: 'transcribe', audio, sampleRate, id },
        [audio.buffer] // transfer the buffer for zero-copy
      );
    });
  }

  /** Terminate the worker and release resources */
  dispose() {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.pendingRequests.forEach(p => p.reject(new Error('Worker disposed')));
    this.pendingRequests.clear();
    this.notifyStatus('idle', 'Disposed');
  }
}

// Singleton instance
let _instance: WhisperLocalClient | null = null;

export function getWhisperLocalClient(): WhisperLocalClient {
  if (!_instance) {
    _instance = new WhisperLocalClient();
  }
  return _instance;
}
