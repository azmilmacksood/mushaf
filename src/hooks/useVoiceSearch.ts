/**
 * Hook for voice-based verse search.
 * Uses the same Whisper model and VAD as recitation mode
 * to transcribe a spoken verse and search for it.
 */
import { useState, useRef, useCallback } from 'react';
import { getWhisperLocalClient } from '../api/whisperLocal';

// VAD constants (same as recitation mode)
const VAD_SILENCE_MS = 1500;            // Slightly longer for search (user may pause to think)
const VAD_MIN_SPEECH_MS = 500;
const VAD_MAX_SPEECH_S = 15;            // Search queries shouldn't be super long
const VAD_SPEECH_CONFIRM_FRAMES = 3;
const VAD_SILENCE_CONFIRM_FRAMES = 8;
const VAD_PRE_ROLL_FRAMES = 5;
const VAD_ADAPTIVE_WINDOW = 30;

function computeRMS(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}

function computeZCR(samples: Float32Array): number {
  let crossings = 0;
  for (let i = 1; i < samples.length; i++) {
    if ((samples[i] >= 0 && samples[i - 1] < 0) || (samples[i] < 0 && samples[i - 1] >= 0))
      crossings++;
  }
  return crossings / samples.length;
}

export type VoiceSearchStatus = 'idle' | 'loading-model' | 'listening' | 'processing' | 'error';

interface VoiceSearchState {
  status: VoiceSearchStatus;
  /** Start listening for voice input */
  start: () => void;
  /** Cancel/stop listening */
  stop: () => void;
  /** Error message if status === 'error' */
  errorMessage: string;
}

export function useVoiceSearch(onResult: (transcript: string) => void): VoiceSearchState {
  const [status, setStatus] = useState<VoiceSearchStatus>('idle');
  const [errorMessage, setErrorMessage] = useState('');

  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const isActiveRef = useRef(false);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;

  const cleanup = useCallback(() => {
    isActiveRef.current = false;
    if (processorRef.current) { processorRef.current.disconnect(); processorRef.current = null; }
    if (contextRef.current) { contextRef.current.close(); contextRef.current = null; }
    if (streamRef.current) { streamRef.current.getTracks().forEach(t => t.stop()); streamRef.current = null; }
  }, []);

  const stop = useCallback(() => {
    cleanup();
    setStatus('idle');
  }, [cleanup]);

  const start = useCallback(async () => {
    try {
      setErrorMessage('');
      const client = getWhisperLocalClient();

      // Load model if needed
      if (!client.isReady) {
        setStatus('loading-model');
        try {
          await client.load();
        } catch (err) {
          setStatus('error');
          setErrorMessage(`Model load failed: ${err instanceof Error ? err.message : String(err)}`);
          return;
        }
      }

      if (!client.isReady) {
        setStatus('error');
        setErrorMessage('Whisper model failed to load');
        return;
      }

      // Get microphone
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      streamRef.current = stream;

      const audioCtx = new AudioContext();
      contextRef.current = audioCtx;
      const actualSampleRate = audioCtx.sampleRate;

      const source = audioCtx.createMediaStreamSource(stream);
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      // VAD state
      let isSpeaking = false;
      let speechStartMs = 0;
      let lastVoiceMs = 0;
      let utteranceChunks: Float32Array[] = [];
      let noiseFloorRMS = 0.01;
      const recentRMS: number[] = [];
      let voicedFrameCount = 0;
      let silentFrameCount = 0;
      const preRollBuffer: Float32Array[] = [];
      let hasProcessed = false; // Only process the first utterance for search

      const sendUtterance = async () => {
        if (hasProcessed) return;
        if (utteranceChunks.length === 0) return;
        hasProcessed = true;

        const chunks = utteranceChunks;
        utteranceChunks = [];

        const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
        const audio = new Float32Array(totalLen);
        let offset = 0;
        for (const chunk of chunks) { audio.set(chunk, offset); offset += chunk.length; }

        const durationSec = totalLen / actualSampleRate;
        if (durationSec < VAD_MIN_SPEECH_MS / 1000) {
          // Too short — keep listening
          hasProcessed = false;
          return;
        }

        // Stop listening — we have our utterance
        cleanup();
        setStatus('processing');

        // Resample to 16kHz
        let processedAudio = audio;
        if (actualSampleRate !== 16000) {
          const ratio = 16000 / actualSampleRate;
          const newLen = Math.round(audio.length * ratio);
          const resampled = new Float32Array(newLen);
          for (let i = 0; i < newLen; i++) {
            const srcIdx = i / ratio;
            const lo = Math.floor(srcIdx);
            const hi = Math.min(lo + 1, audio.length - 1);
            const frac = srcIdx - lo;
            resampled[i] = audio[lo] * (1 - frac) + audio[hi] * frac;
          }
          processedAudio = resampled;
        }

        try {
          const result = await client.transcribe(processedAudio, 16000);
          if (result.transcript) {
            onResultRef.current(result.transcript);
          } else {
            setErrorMessage('No speech detected');
          }
          setStatus('idle');
        } catch (err) {
          setStatus('error');
          setErrorMessage(`Transcription failed: ${err instanceof Error ? err.message : String(err)}`);
        }
      };

      processor.onaudioprocess = (e) => {
        if (!isActiveRef.current) return;
        const input = e.inputBuffer.getChannelData(0);
        const frame = new Float32Array(input);
        const rms = computeRMS(frame);
        const zcr = computeZCR(frame);
        const now = performance.now();
        const frameDurationMs = (4096 / actualSampleRate) * 1000;

        // Adaptive noise floor
        recentRMS.push(rms);
        if (recentRMS.length > VAD_ADAPTIVE_WINDOW) recentRMS.shift();
        if (!isSpeaking && recentRMS.length >= 10) {
          const sorted = [...recentRMS].sort((a, b) => a - b);
          noiseFloorRMS = sorted[Math.floor(sorted.length * 0.25)] || 0.005;
        }

        const energyThreshold = Math.max(0.008, noiseFloorRMS * 3);
        const isVoicedFrame = rms > energyThreshold && zcr < 0.3;

        if (isVoicedFrame) {
          voicedFrameCount++;
          silentFrameCount = 0;
          lastVoiceMs = now;

          if (!isSpeaking && voicedFrameCount >= VAD_SPEECH_CONFIRM_FRAMES) {
            isSpeaking = true;
            speechStartMs = now - (voicedFrameCount * frameDurationMs);
            utteranceChunks = [...preRollBuffer, frame];
          } else if (isSpeaking) {
            utteranceChunks.push(frame);
          }
        } else {
          voicedFrameCount = 0;
          if (isSpeaking) {
            silentFrameCount++;
            utteranceChunks.push(frame);

            const silenceMs = now - lastVoiceMs;
            const speechDurationS = (now - speechStartMs) / 1000;

            if ((silentFrameCount >= VAD_SILENCE_CONFIRM_FRAMES && silenceMs >= VAD_SILENCE_MS) || speechDurationS >= VAD_MAX_SPEECH_S) {
              isSpeaking = false;
              silentFrameCount = 0;
              sendUtterance();
            }
          }
        }

        // Pre-roll buffer
        if (!isSpeaking) {
          preRollBuffer.push(frame);
          while (preRollBuffer.length > VAD_PRE_ROLL_FRAMES) preRollBuffer.shift();
        }
      };

      source.connect(processor);
      processor.connect(audioCtx.destination);
      isActiveRef.current = true;
      setStatus('listening');
    } catch (err) {
      setStatus('error');
      setErrorMessage(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [cleanup]);

  return { status, start, stop, errorMessage };
}
