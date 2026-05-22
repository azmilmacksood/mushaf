/**
 * Web Worker for running Whisper inference in-browser via @huggingface/transformers.
 * Runs the Tarteel Quran-finetuned Whisper model using ONNX (WebGPU → WASM fallback).
 */

import {
  pipeline,
  env,
  type AutomaticSpeechRecognitionPipeline,
} from '@huggingface/transformers';

// Disable local model check — always fetch from HuggingFace Hub
env.allowLocalModels = false;

let pipe: AutomaticSpeechRecognitionPipeline | null = null;
let loading = false;

const MODEL_ID = 'eventhorizon0/tarteel-ai-onnx-whisper-base-ar-quran';

type WorkerMessage =
  | { type: 'load' }
  | { type: 'transcribe'; audio: Float32Array; sampleRate: number; id: string };

async function loadModel() {
  if (pipe) return;
  if (loading) return;
  loading = true;

  self.postMessage({ type: 'status', status: 'loading', message: 'Downloading Whisper model…' });

  const progressCallback = (progress: { status: string; progress?: number }) => {
    if (progress.status === 'progress' && progress.progress != null) {
      self.postMessage({
        type: 'status',
        status: 'loading',
        message: `Downloading: ${Math.round(progress.progress)}%`,
        progress: progress.progress,
      });
    }
  };

  try {
    // Check WebGPU availability before attempting it
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const gpu = (navigator as any).gpu;
    let hasWebGPU = false;
    if (gpu) {
      try {
        const adapter = await gpu.requestAdapter();
        hasWebGPU = !!adapter;
        console.log('[WhisperWorker] WebGPU adapter:', hasWebGPU ? 'available' : 'not available');
      } catch {
        console.log('[WhisperWorker] WebGPU requestAdapter failed');
      }
    } else {
      console.log('[WhisperWorker] navigator.gpu not available');
    }

    if (hasWebGPU) {
      console.log('[WhisperWorker] Loading with WebGPU (q8)...');
      self.postMessage({ type: 'status', status: 'loading', message: 'Loading model (WebGPU)…' });
      pipe = await pipeline('automatic-speech-recognition', MODEL_ID, {
        dtype: 'q8',
        device: 'webgpu',
        subfolder: 'onnx',
        progress_callback: progressCallback,
      });
      console.log('[WhisperWorker] Loaded with WebGPU');
      self.postMessage({ type: 'status', status: 'ready', message: 'Model loaded (WebGPU)' });
    } else {
      console.log('[WhisperWorker] Loading with WASM (fp32)...');
      self.postMessage({ type: 'status', status: 'loading', message: 'Loading model (WASM)…' });
      pipe = await pipeline('automatic-speech-recognition', MODEL_ID, {
        dtype: 'fp32',
        subfolder: 'onnx',
        progress_callback: progressCallback,
      });
      console.log('[WhisperWorker] Loaded with WASM');
      self.postMessage({ type: 'status', status: 'ready', message: 'Model loaded (WASM)' });
    }
  } catch (err) {
    console.error('[WhisperWorker] Load failed:', err);
    self.postMessage({
      type: 'status',
      status: 'error',
      message: `Failed to load model: ${err instanceof Error ? err.message : String(err)}`,
    });
  } finally {
    loading = false;
  }
}

async function transcribe(audio: Float32Array, sampleRate: number, id: string) {
  if (!pipe) {
    self.postMessage({ type: 'result', id, error: 'Model not loaded' });
    return;
  }

  try {
    // Audio arrives via postMessage transfer — ensure it's a proper Float32Array
    const audioData = audio instanceof Float32Array ? audio : new Float32Array(audio);
    console.log(`[WhisperWorker] Transcribing ${audioData.length} samples at ${sampleRate}Hz`);

    const start = performance.now();
    const result = await pipe(audioData, {
      sampling_rate: sampleRate,
    });
    const elapsed = Math.round(performance.now() - start);

    const text = Array.isArray(result) ? result.map(r => r.text).join(' ') : result.text;

    self.postMessage({
      type: 'result',
      id,
      transcript: text.trim(),
      inferenceMs: elapsed,
    });
  } catch (err) {
    self.postMessage({
      type: 'result',
      id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

// Global error handler to catch any unhandled errors in the worker
self.addEventListener('error', (e) => {
  console.error('[WhisperWorker] Unhandled error:', e.message, e.filename, e.lineno);
  self.postMessage({
    type: 'status',
    status: 'error',
    message: `Worker crash: ${e.message} (${e.filename}:${e.lineno})`,
  });
});

self.addEventListener('unhandledrejection', (e: PromiseRejectionEvent) => {
  console.error('[WhisperWorker] Unhandled rejection:', e.reason);
  self.postMessage({
    type: 'status',
    status: 'error',
    message: `Worker unhandled rejection: ${e.reason instanceof Error ? e.reason.message : String(e.reason)}`,
  });
});

self.onmessage = (e: MessageEvent<WorkerMessage>) => {
  const msg = e.data;
  if (msg.type === 'load') {
    loadModel();
  } else if (msg.type === 'transcribe') {
    transcribe(msg.audio, msg.sampleRate, msg.id);
  }
};
