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
    console.log('[WhisperClient] load() called, status:', this.status, 'worker:', !!this.worker);
    if (this.status === 'ready' && this.worker) {
      console.log('[WhisperClient] Already ready, returning');
      return;
    }
    if (this.status === 'loading') {
      console.log('[WhisperClient] Already loading, waiting for existing load...');
      // Wait for existing load to finish
      return new Promise<void>((resolve, reject) => {
        const unsub = this.onStatus((s) => {
          if (s === 'ready') { unsub(); resolve(); }
          else if (s === 'error') { unsub(); reject(new Error('Model load failed')); }
        });
      });
    }

    // Dispose previous failed worker so we can retry
    if (this.worker) {
      console.log('[WhisperClient] Disposing previous failed worker');
      this.worker.terminate();
      this.worker = null;
    }

    this.notifyStatus('loading', 'Starting worker…');

    return new Promise<void>((resolve, reject) => {
      console.log('[WhisperClient] Creating new Worker...');
      this.worker = new Worker(
        new URL('../workers/whisperWorker.ts', import.meta.url),
        { type: 'module' }
      );
      console.log('[WhisperClient] Worker created');

      let resolved = false;

      this.worker.onmessage = (e: MessageEvent) => {
        const msg = e.data;
        console.log('[WhisperClient] Worker message:', JSON.stringify(msg).slice(0, 200));

        if (msg.type === 'status') {
          this.notifyStatus(msg.status, msg.message, msg.progress);
          if (msg.status === 'ready' && !resolved) {
            console.log('[WhisperClient] Model ready!');
            resolved = true;
            resolve();
          } else if (msg.status === 'error' && !resolved) {
            console.error('[WhisperClient] Model load error from worker:', msg.message);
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
        console.error('[WhisperClient] Worker onerror:', err.message, err);
        this.notifyStatus('error', `Worker error: ${err.message || 'Unknown error'}`);
        if (!resolved) {
          resolved = true;
          reject(new Error(`Worker error: ${err.message || 'Unknown error'}`));
        }
      };

      this.worker.onmessageerror = (err) => {
        console.error('[WhisperClient] Worker onmessageerror:', err);
        this.notifyStatus('error', 'Worker message deserialization failed');
        if (!resolved) {
          resolved = true;
          reject(new Error('Worker message deserialization failed'));
        }
      };

      console.log('[WhisperClient] Posting load message to worker');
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
