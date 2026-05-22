import { useState, useRef, useCallback, useEffect } from 'react';
import type { PageVerse } from '../api/quran';
import { RecitationTracker } from '../utils/verseMatcher';
import type { VerseMatch } from '../utils/verseMatcher';
import { getWhisperLocalClient } from '../api/whisperLocal';
import type { WhisperLocalStatus } from '../api/whisperLocal';

export type RecitationStatus = 'idle' | 'listening' | 'processing' | 'error' | 'unsupported' | 'loading-model';

interface UseRecitationModeOptions {
  verses: PageVerse[];
  /** Called when a verse match is detected */
  onVerseMatch: (verseKey: string) => void;
  /** Called when the user reaches the end of the page */
  onPageEnd?: () => void;
  /** Minimum confidence threshold (0-1). Default: 0.70 */
  threshold?: number;
}

interface RecitationModeState {
  status: RecitationStatus;
  /** Currently matched verse info */
  currentMatch: VerseMatch | null;
  /** Last Arabic transcript result */
  lastTranscript: string;
  /** Live transcript text being recognized */
  interimText: string;
  /** Local Whisper model status */
  localWhisperStatus: WhisperLocalStatus;
  /** Local Whisper loading message */
  localWhisperMessage: string;
  /** Debug log messages */
  logs: string[];
  /** Start recitation mode */
  start: () => void;
  /** Stop recitation mode */
  stop: () => void;
}

// VAD constants tuned for Quranic recitation
const VAD_SILENCE_MS = 1200;           // longer pause tolerance (reciters pause between words/phrases)
const VAD_MIN_SPEECH_MS = 500;         // minimum speech duration to process (avoid short noise bursts)
const VAD_MAX_SPEECH_S = 30;           // Quran verses can be long
const VAD_SPEECH_CONFIRM_FRAMES = 3;   // require N consecutive voiced frames to confirm speech start
const VAD_SILENCE_CONFIRM_FRAMES = 8;  // require N consecutive silent frames before ending
const VAD_PRE_ROLL_FRAMES = 5;         // keep N frames before detected speech start (captures onset)
const VAD_ADAPTIVE_WINDOW = 30;        // frames to average for adaptive noise floor
const GLOBAL_SILENCE_TIMEOUT_MS = 5000; // stop transcribing if no audio for 5 seconds

/**
 * Compute RMS energy of audio samples.
 */
function computeRMS(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  return Math.sqrt(sum / samples.length);
}

/**
 * Compute zero-crossing rate — helps distinguish voiced speech from noise.
 * Speech has lower ZCR than white noise.
 */
function computeZCR(samples: Float32Array): number {
  let crossings = 0;
  for (let i = 1; i < samples.length; i++) {
    if ((samples[i] >= 0 && samples[i - 1] < 0) || (samples[i] < 0 && samples[i - 1] >= 0)) {
      crossings++;
    }
  }
  return crossings / samples.length;
}


export function useRecitationMode({
  verses,
  onVerseMatch,
  onPageEnd,
  threshold = 0.70,
}: UseRecitationModeOptions): RecitationModeState {
  const [status, setStatus] = useState<RecitationStatus>('idle');
  const [currentMatch, setCurrentMatch] = useState<VerseMatch | null>(null);
  const [interimText, setInterimText] = useState('');
  const [lastTranscript, setLastTranscript] = useState('');
  const [localWhisperStatus, setLocalWhisperStatus] = useState<WhisperLocalStatus>('idle');
  const [localWhisperMessage, setLocalWhisperMessage] = useState('');
  const [logs, setLogs] = useState<string[]>([]);
  const logBufferRef = useRef<string[]>([]);
  const logFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const addLog = useCallback((msg: string) => {
    const ts = new Date().toLocaleTimeString('en-GB', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    console.log(`[Recitation] ${msg}`);
    logBufferRef.current.push(`${ts} ${msg}`);
    // Batch flush logs at most every 200ms to avoid React render thrashing
    if (!logFlushTimerRef.current) {
      logFlushTimerRef.current = setTimeout(() => {
        logFlushTimerRef.current = null;
        const buffered = logBufferRef.current;
        logBufferRef.current = [];
        if (buffered.length > 0) {
          setLogs(prev => [...prev.slice(-(50 - buffered.length)), ...buffered]);
        }
      }, 200);
    }
  }, []);

  const trackerRef = useRef(new RecitationTracker(verses, 0.20));
  const onVerseMatchRef = useRef(onVerseMatch);
  const onPageEndRef = useRef(onPageEnd);
  const isActiveRef = useRef(false);

  // Local Whisper refs
  const localStreamRef = useRef<MediaStream | null>(null);
  const localProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const localContextRef = useRef<AudioContext | null>(null);
  const localBusyRef = useRef(false);
  const silenceTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { onVerseMatchRef.current = onVerseMatch; }, [onVerseMatch]);
  useEffect(() => { onPageEndRef.current = onPageEnd; }, [onPageEnd]);

  // Update tracker when verses change
  useEffect(() => {
    trackerRef.current.setVerses(verses);
  }, [verses]);

  const stop = useCallback(() => {
    isActiveRef.current = false;

    if (silenceTimeoutRef.current) {
      clearTimeout(silenceTimeoutRef.current);
      silenceTimeoutRef.current = null;
    }
    if (localProcessorRef.current) {
      localProcessorRef.current.disconnect();
      localProcessorRef.current = null;
    }
    if (localContextRef.current) {
      localContextRef.current.close();
      localContextRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(t => t.stop());
      localStreamRef.current = null;
    }
    localBusyRef.current = false;

    setStatus('idle');
    setInterimText('');
    setLastTranscript('');
    setCurrentMatch(null);
    trackerRef.current.reset();
    addLog('Stopped');
  }, [addLog]);

  const start = useCallback(async () => {
    try {
      addLog('start() called');
      setLogs([]);
      const client = getWhisperLocalClient();
      addLog(`Client status: ${client.currentStatus}, isReady: ${client.isReady}`);

      // Load model if needed
      if (!client.isReady) {
        addLog('Model not ready, loading...');
        setStatus('loading-model');
        const unsubscribe = client.onStatus((s, msg, progress) => {
          addLog(`Model: ${s} — ${msg}${progress != null ? ` (${Math.round(progress)}%)` : ''}`);
          setLocalWhisperStatus(s);
          setLocalWhisperMessage(msg);
        });
        try {
          await client.load();
          addLog(`Model loaded, status: ${client.currentStatus}`);
        } catch (loadErr) {
          addLog(`Model load FAILED: ${loadErr instanceof Error ? loadErr.message : String(loadErr)}`);
          setStatus('error');
          setInterimText(`Failed to load model: ${loadErr instanceof Error ? loadErr.message : String(loadErr)}`);
          setLocalWhisperMessage(
            `Failed to load model: ${loadErr instanceof Error ? loadErr.message : String(loadErr)}`
          );
          return;
        } finally {
          unsubscribe();
        }
      }

      if (!client.isReady) {
        addLog(`After load(), still not ready. Status: ${client.currentStatus}`);
        setStatus('error');
        setInterimText('Whisper model failed to load');
        setLocalWhisperMessage('Whisper model failed to load');
        return;
      }

      addLog('Model ready, requesting microphone...');
      setLocalWhisperStatus(client.currentStatus);

      // Capture raw PCM audio via AudioContext + ScriptProcessor
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      localStreamRef.current = stream;
      addLog('Microphone acquired');

      const audioCtx = new AudioContext();
      localContextRef.current = audioCtx;
      const actualSampleRate = audioCtx.sampleRate;
      addLog(`AudioContext sample rate: ${actualSampleRate}Hz`);

      const source = audioCtx.createMediaStreamSource(stream);
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      localProcessorRef.current = processor;

      // VAD state
      let isSpeaking = false;
      let speechStart = 0;
      let lastVoiceTime = 0;
      let utteranceChunks: Float32Array[] = [];
      let chunkCount = 0;

      // Adaptive noise floor
      let noiseFloorRMS = 0.01;
      const recentRMS: number[] = [];

      // Confirmation counters (prevent false triggers)
      let voicedFrameCount = 0;
      let silentFrameCount = 0;

      // Pre-roll ring buffer (captures audio before speech is confirmed)
      const preRollBuffer: Float32Array[] = [];

      const sendUtterance = async () => {
        if (utteranceChunks.length === 0) return;
        if (localBusyRef.current) {
          addLog('Queued: previous inference still running');
          return;
        }

        const chunks = utteranceChunks;
        utteranceChunks = [];

        const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
        const audio = new Float32Array(totalLen);
        let offset = 0;
        for (const chunk of chunks) {
          audio.set(chunk, offset);
          offset += chunk.length;
        }

        const durationSec = totalLen / actualSampleRate;
        const cn = ++chunkCount;

        if (durationSec < VAD_MIN_SPEECH_MS / 1000) {
          addLog(`Utterance #${cn}: ${durationSec.toFixed(2)}s — too short, skipping`);
          return;
        }

        addLog(`Utterance #${cn}: ${durationSec.toFixed(1)}s (${totalLen} samples)`);

        // Resample to 16kHz if needed
        let processedAudio = audio;
        let processSampleRate = actualSampleRate;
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
          processSampleRate = 16000;
        }

        localBusyRef.current = true;
        setStatus('processing');
        setInterimText(`Processing ${durationSec.toFixed(1)}s audio…`);

        try {
          const result = await client.transcribe(processedAudio, processSampleRate);
          if (!isActiveRef.current) return;

          addLog(`#${cn} result (${result.inferenceMs}ms): "${result.transcript || '(no speech)'}"`);
          setInterimText(result.transcript || '(no speech detected)');
          if (result.transcript) {
            setLastTranscript(result.transcript);
          }
          setStatus('listening');

          if (result.transcript) {
            const match = trackerRef.current.processTranscript(result.transcript);
            if (match) {
              addLog(`Verse match: ${match.verseKey} (${Math.round(match.confidence * 100)}%)`);
              setCurrentMatch(match);
              // Only navigate to the verse if confidence is above threshold
              if (match.confidence >= threshold) {
                addLog(`✓ Navigating to ${match.verseKey}`);
                onVerseMatchRef.current(match.verseKey);
                if (match.verseIndex >= verses.length - 1 && onPageEndRef.current) {
                  onPageEndRef.current();
                }
              } else {
                addLog(`✗ Below ${Math.round(threshold * 100)}% threshold, not navigating`);
              }
            } else {
              addLog(`No verse match found for transcript`);
            }
          }
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : String(err);
          addLog(`#${cn} ERROR: ${errMsg}`);
          setInterimText(`Error: ${errMsg}`);
          if (isActiveRef.current) setStatus('listening');
        } finally {
          localBusyRef.current = false;
        }
      };

      processor.onaudioprocess = (e) => {
        if (!isActiveRef.current) return;
        const input = e.inputBuffer.getChannelData(0);
        const frame = new Float32Array(input);
        const rms = computeRMS(frame);
        const zcr = computeZCR(frame);
        const now = performance.now();

        // Update adaptive noise floor (running average of quiet frames)
        recentRMS.push(rms);
        if (recentRMS.length > VAD_ADAPTIVE_WINDOW) recentRMS.shift();
        if (!isSpeaking && recentRMS.length >= 10) {
          // Use the 25th percentile as noise floor estimate
          const sorted = [...recentRMS].sort((a, b) => a - b);
          noiseFloorRMS = sorted[Math.floor(sorted.length * 0.25)] || 0.005;
        }

        // Dynamic threshold: 3x noise floor, minimum 0.008
        const energyThreshold = Math.max(0.008, noiseFloorRMS * 3);

        // Frame is "voiced" if:
        // 1. Energy is above adaptive threshold
        // 2. ZCR is below 0.3 (speech has lower ZCR than noise/clicks)
        const isVoicedFrame = rms > energyThreshold && zcr < 0.3;

        if (isVoicedFrame) {
          voicedFrameCount++;
          silentFrameCount = 0;
          lastVoiceTime = now;

          // Reset global silence timeout whenever voice is detected
          if (silenceTimeoutRef.current) {
            clearTimeout(silenceTimeoutRef.current);
          }
          silenceTimeoutRef.current = setTimeout(() => {
            if (isActiveRef.current) {
              addLog('⏱️ No audio for 5s — stopping');
              stop();
            }
          }, GLOBAL_SILENCE_TIMEOUT_MS);

          if (!isSpeaking && voicedFrameCount >= VAD_SPEECH_CONFIRM_FRAMES) {
            // Speech confirmed! Include pre-roll frames for clean onset
            isSpeaking = true;
            speechStart = now - (voicedFrameCount * (4096 / actualSampleRate) * 1000);
            utteranceChunks = [...preRollBuffer, frame];
            addLog(`🎙️ Speech start (RMS: ${rms.toFixed(4)}, floor: ${noiseFloorRMS.toFixed(4)}, ZCR: ${zcr.toFixed(2)})`);
          } else if (isSpeaking) {
            utteranceChunks.push(frame);
          }
        } else {
          voicedFrameCount = 0;

          if (isSpeaking) {
            silentFrameCount++;
            utteranceChunks.push(frame); // capture trailing silence

            const silenceMs = now - lastVoiceTime;
            const speechDurationS = (now - speechStart) / 1000;

            // End utterance after confirmed silence or max duration
            if (silentFrameCount >= VAD_SILENCE_CONFIRM_FRAMES && silenceMs >= VAD_SILENCE_MS || speechDurationS >= VAD_MAX_SPEECH_S) {
              isSpeaking = false;
              silentFrameCount = 0;
              const reason = speechDurationS >= VAD_MAX_SPEECH_S ? 'max duration' : 'silence';
              addLog(`🔇 Speech end (${reason}, ${speechDurationS.toFixed(1)}s)`);
              sendUtterance();
            }
          }
        }

        // Maintain pre-roll buffer (ring buffer of recent frames before speech)
        if (!isSpeaking) {
          preRollBuffer.push(frame);
          while (preRollBuffer.length > VAD_PRE_ROLL_FRAMES) {
            preRollBuffer.shift();
          }
        }
      };

      source.connect(processor);
      processor.connect(audioCtx.destination);

      isActiveRef.current = true;
      setStatus('listening');
      setInterimText('');
      trackerRef.current.reset();

      // Start global silence timeout
      silenceTimeoutRef.current = setTimeout(() => {
        if (isActiveRef.current) {
          addLog('⏱️ No audio for 5s — stopping');
          stop();
        }
      }, GLOBAL_SILENCE_TIMEOUT_MS);
      addLog(`Listening — adaptive VAD, silence: ${VAD_SILENCE_MS}ms, confirm: ${VAD_SPEECH_CONFIRM_FRAMES} frames`);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      addLog(`Start error: ${errMsg}`);
      setStatus('error');
      setInterimText(`Error: ${errMsg}`);
    }
  }, [verses, addLog, threshold, stop]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      isActiveRef.current = false;
      if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current);
      if (localProcessorRef.current) localProcessorRef.current.disconnect();
      if (localContextRef.current) localContextRef.current.close();
      if (localStreamRef.current) localStreamRef.current.getTracks().forEach(t => t.stop());
    };
  }, []);

  // Persist crash breadcrumb — if page is killed by OS, user sees last state on reload
  useEffect(() => {
    if (status === 'idle') return;
    try {
      sessionStorage.setItem('recitation_last_status', JSON.stringify({
        status,
        message: localWhisperMessage,
        logs: logs.slice(-10),
        timestamp: new Date().toISOString(),
      }));
    } catch { /* quota or private browsing */ }
  }, [status, localWhisperMessage, logs]);

  // Global error handler: catch unhandled rejections while recitation is active
  useEffect(() => {
    const onError = (e: ErrorEvent) => {
      if (!isActiveRef.current) return;
      const msg = `Global error: ${e.message} (${e.filename}:${e.lineno})`;
      console.error('[Recitation]', msg);
      addLog(msg);
      setStatus('error');
      setInterimText(msg);
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      if (!isActiveRef.current) return;
      const reason = e.reason instanceof Error ? e.reason.message : String(e.reason);
      const msg = `Unhandled rejection: ${reason}`;
      console.error('[Recitation]', msg);
      addLog(msg);
      setStatus('error');
      setInterimText(msg);
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, [addLog]);

  return {
    status,
    currentMatch,
    lastTranscript,
    interimText,
    localWhisperStatus,
    localWhisperMessage,
    logs,
    start,
    stop,
  };
}
