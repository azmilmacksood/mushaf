/**
 * Web Worker for running Whisper inference in-browser via @huggingface/transformers.
 * Runs the whisper-base model (quantized) using ONNX (WebGPU → WASM fallback).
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

const MODEL_ID = 'onnx-community/whisper-base';

type WorkerMessage =
  | { type: 'load' }
  | { type: 'transcribe'; audio: Float32Array; sampleRate: number; id: string };

async function loadModel() {
  if (pipe) return;
  if (loading) return;
  loading = true;

  self.postMessage({ type: 'status', status: 'loading', message: 'Downloading Whisper model (~74MB)…' });

  try {
    pipe = await pipeline('automatic-speech-recognition', MODEL_ID, {
      dtype: 'q8',
      device: 'webgpu',
      progress_callback: (progress: { status: string; progress?: number; file?: string }) => {
        if (progress.status === 'progress' && progress.progress != null) {
          self.postMessage({
            type: 'status',
            status: 'loading',
            message: `Downloading: ${Math.round(progress.progress)}%`,
            progress: progress.progress,
          });
        }
      },
    });
    self.postMessage({ type: 'status', status: 'ready', message: 'Model loaded' });
  } catch {
    // WebGPU not available — fallback to WASM
    try {
      self.postMessage({ type: 'status', status: 'loading', message: 'WebGPU unavailable, using WASM…' });
      pipe = await pipeline('automatic-speech-recognition', MODEL_ID, {
        dtype: 'q8',
        device: 'wasm',
        progress_callback: (progress: { status: string; progress?: number }) => {
          if (progress.status === 'progress' && progress.progress != null) {
            self.postMessage({
              type: 'status',
              status: 'loading',
              message: `Downloading: ${Math.round(progress.progress)}%`,
              progress: progress.progress,
            });
          }
        },
      });
      self.postMessage({ type: 'status', status: 'ready', message: 'Model loaded (WASM)' });
    } catch (wasmErr) {
      self.postMessage({
        type: 'status',
        status: 'error',
        message: `Failed to load model: ${wasmErr instanceof Error ? wasmErr.message : String(wasmErr)}`,
      });
    }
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
    const start = performance.now();
    const result = await pipe(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      { raw: audio, sampling_rate: sampleRate } as any,
      { language: 'ar', task: 'transcribe' },
    );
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

self.onmessage = (e: MessageEvent<WorkerMessage>) => {
  const msg = e.data;
  if (msg.type === 'load') {
    loadModel();
  } else if (msg.type === 'transcribe') {
    transcribe(msg.audio, msg.sampleRate, msg.id);
  }
};
