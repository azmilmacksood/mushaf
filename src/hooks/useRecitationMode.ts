import { useState, useRef, useCallback, useEffect } from 'react';
import type { PageVerse } from '../api/quran';
import { RecitationTracker } from '../utils/verseMatcher';
import type { VerseMatch } from '../utils/verseMatcher';
import {
  AudioChunkRecorder,
  whisperTranscribeAndMatch,
  checkWhisperHealth,
} from '../api/whisperClient';
import { getWhisperLocalClient } from '../api/whisperLocal';
import type { WhisperLocalStatus } from '../api/whisperLocal';

export type RecitationStatus = 'idle' | 'listening' | 'processing' | 'error' | 'unsupported' | 'loading-model';
export type RecitationEngine = 'browser' | 'whisper' | 'local-whisper';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SpeechRecognitionCtor = new () => any;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

interface UseRecitationModeOptions {
  verses: PageVerse[];
  /** Called when a verse match is detected */
  onVerseMatch: (verseKey: string) => void;
  /** Called when the user reaches the end of the page */
  onPageEnd?: () => void;
  /** Minimum confidence threshold (0-1). Default: 0.55 */
  threshold?: number;
  /** Which STT engine to use. Default: 'browser' */
  engine?: RecitationEngine;
  /** Whisper API URL. Default: 'http://localhost:8000' */
  whisperApiUrl?: string;
  /** Seconds of audio per Whisper chunk. Default: 4 */
  whisperChunkSeconds?: number;
}

interface RecitationModeState {
  status: RecitationStatus;
  /** Currently matched verse info */
  currentMatch: VerseMatch | null;
  /** Live transcript text being recognized */
  interimText: string;
  /** Which engine is active */
  engine: RecitationEngine;
  /** Whether the Whisper backend is available */
  whisperAvailable: boolean;
  /** Local Whisper model status */
  localWhisperStatus: WhisperLocalStatus;
  /** Local Whisper loading message */
  localWhisperMessage: string;
  /** Start recitation mode */
  start: () => void;
  /** Stop recitation mode */
  stop: () => void;
  /** Switch engine */
  setEngine: (engine: RecitationEngine) => void;
}

export function useRecitationMode({
  verses,
  onVerseMatch,
  onPageEnd,
  threshold = 0.55,
  engine: initialEngine = 'browser',
  whisperApiUrl = 'http://localhost:8000',
  whisperChunkSeconds = 6,
}: UseRecitationModeOptions): RecitationModeState {
  const [engine, setEngine] = useState<RecitationEngine>(initialEngine);
  const [whisperAvailable, setWhisperAvailable] = useState(false);
  const whisperBusyRef = useRef(false);
  const [status, setStatus] = useState<RecitationStatus>(() => {
    if (initialEngine === 'browser') {
      return getSpeechRecognitionCtor() ? 'idle' : 'unsupported';
    }
    return 'idle';
  });
  const [currentMatch, setCurrentMatch] = useState<VerseMatch | null>(null);
  const [interimText, setInterimText] = useState('');
  const [localWhisperStatus, setLocalWhisperStatus] = useState<WhisperLocalStatus>('idle');
  const [localWhisperMessage, setLocalWhisperMessage] = useState('');

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);
  const trackerRef = useRef(new RecitationTracker(verses, threshold));
  const onVerseMatchRef = useRef(onVerseMatch);
  const onPageEndRef = useRef(onPageEnd);
  const isActiveRef = useRef(false);

  // Whisper-specific refs
  const recorderRef = useRef<AudioChunkRecorder | null>(null);
  const whisperIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Local Whisper refs
  const localStreamRef = useRef<MediaStream | null>(null);
  const localProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const localContextRef = useRef<AudioContext | null>(null);
  const localBufferRef = useRef<Float32Array[]>([]);
  const localIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const localBusyRef = useRef(false);

  useEffect(() => { onVerseMatchRef.current = onVerseMatch; }, [onVerseMatch]);
  useEffect(() => { onPageEndRef.current = onPageEnd; }, [onPageEnd]);

  // Update tracker when verses change
  useEffect(() => {
    trackerRef.current.setVerses(verses);
  }, [verses]);

  // Check Whisper backend availability on mount
  useEffect(() => {
    checkWhisperHealth(whisperApiUrl).then(setWhisperAvailable);
  }, [whisperApiUrl]);

  // ── Stop (works for both engines) ──

  const stop = useCallback(() => {
    isActiveRef.current = false;

    // Stop browser speech recognition
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch { /* ignore */ }
      recognitionRef.current = null;
    }

    // Stop Whisper recording
    if (whisperIntervalRef.current) {
      clearInterval(whisperIntervalRef.current);
      whisperIntervalRef.current = null;
    }
    if (recorderRef.current?.isRecording) {
      recorderRef.current.stop();
      recorderRef.current = null;
    }

    // Stop local Whisper recording
    if (localIntervalRef.current) {
      clearInterval(localIntervalRef.current);
      localIntervalRef.current = null;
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
    localBufferRef.current = [];
    localBusyRef.current = false;

    setStatus('idle');
    setInterimText('');
    setCurrentMatch(null);
    trackerRef.current.reset();
  }, []);

  // ── Process a Whisper match result ──

  const processWhisperMatch = useCallback((verseKey: string, confidence: number, verseIndex: number) => {
    const match: VerseMatch = { verseKey, confidence: confidence / 100, verseIndex };
    setCurrentMatch(match);
    onVerseMatchRef.current(verseKey);

    if (verseIndex >= verses.length - 1 && onPageEndRef.current) {
      onPageEndRef.current();
    }
  }, [verses.length]);

  // ── Start with Whisper engine ──

  const startWhisper = useCallback(async () => {
    try {
      console.log('[Whisper] Starting recorder...');
      const recorder = new AudioChunkRecorder();
      await recorder.start();
      recorderRef.current = recorder;
      isActiveRef.current = true;
      setStatus('listening');
      setInterimText('');
      trackerRef.current.reset();
      console.log('[Whisper] Recorder started, scheduling chunks every', whisperChunkSeconds, 's');

      // Send audio chunks periodically for transcription
      whisperIntervalRef.current = setInterval(async () => {
        if (!isActiveRef.current || !recorderRef.current?.isRecording) {
          console.log('[Whisper] Skipping: active=', isActiveRef.current, 'recording=', recorderRef.current?.isRecording);
          return;
        }

        // Prevent overlapping requests (CPU inference is slow)
        if (whisperBusyRef.current) {
          console.log('[Whisper] Skipping: previous request still processing');
          return;
        }

        const blob = await recorderRef.current.takeChunk();
        console.log('[Whisper] Chunk blob size:', blob.size);
        if (blob.size < 1000) return; // too small

        whisperBusyRef.current = true;
        setStatus('processing');
        try {
          console.log('[Whisper] Sending to API...', whisperApiUrl);
          const result = await whisperTranscribeAndMatch(blob, {
            apiUrl: whisperApiUrl,
            verseKeys: verses.map(v => v.verseKey),
            topK: 3,
          });

          if (!isActiveRef.current) return;

          console.log('[Whisper] Result:', result.transcript, 'matches:', result.matches.length);
          setInterimText(result.transcript);
          setStatus('listening');

          if (result.matches.length > 0) {
            const best = result.matches[0];
            const idx = verses.findIndex(v => v.verseKey === best.verse_key);
            if (idx >= 0) {
              processWhisperMatch(best.verse_key, best.confidence, idx);
            }
          }
        } catch (err) {
          console.error('[Whisper] API error:', err);
          if (isActiveRef.current) setStatus('listening');
        } finally {
          whisperBusyRef.current = false;
        }
      }, whisperChunkSeconds * 1000);
    } catch (err) {
      console.error('[Whisper] Start error:', err);
      setStatus('error');
    }
  }, [whisperApiUrl, whisperChunkSeconds, verses, processWhisperMatch]);

  // ── Start with Local Whisper (in-browser) engine ──

  const startLocalWhisper = useCallback(async () => {
    try {
      const client = getWhisperLocalClient();

      // Load model if needed
      if (!client.isReady) {
        setStatus('loading-model');
        const unsubscribe = client.onStatus((_s, msg) => {
          setLocalWhisperMessage(msg);
        });
        try {
          await client.load();
        } finally {
          unsubscribe();
        }
      }

      setLocalWhisperStatus(client.currentStatus);

      // Capture raw PCM audio via AudioContext + ScriptProcessor
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      localStreamRef.current = stream;

      // Use default sample rate (browsers often ignore 16kHz request)
      const audioCtx = new AudioContext();
      localContextRef.current = audioCtx;
      const actualSampleRate = audioCtx.sampleRate;
      console.log('[LocalWhisper] AudioContext sample rate:', actualSampleRate);

      const source = audioCtx.createMediaStreamSource(stream);

      // ScriptProcessorNode captures raw Float32 PCM
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      localProcessorRef.current = processor;

      processor.onaudioprocess = (e) => {
        if (!isActiveRef.current) return;
        const input = e.inputBuffer.getChannelData(0);
        localBufferRef.current.push(new Float32Array(input));
      };

      source.connect(processor);
      processor.connect(audioCtx.destination);

      isActiveRef.current = true;
      setStatus('listening');
      setInterimText('');
      trackerRef.current.reset();

      // Process accumulated audio every few seconds
      const chunkSeconds = whisperChunkSeconds;
      let chunkCount = 0;
      localIntervalRef.current = setInterval(async () => {
        if (!isActiveRef.current) return;
        if (localBusyRef.current) {
          console.log('[LocalWhisper] Skipping: previous inference still running');
          return;
        }

        const chunks = localBufferRef.current;
        localBufferRef.current = [];
        if (chunks.length === 0) return;

        // Concatenate all chunks into a single Float32Array
        const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
        const audio = new Float32Array(totalLen);
        let offset = 0;
        for (const chunk of chunks) {
          audio.set(chunk, offset);
          offset += chunk.length;
        }

        const durationSec = totalLen / actualSampleRate;
        console.log(`[LocalWhisper] Chunk #${++chunkCount}: ${totalLen} samples, ${durationSec.toFixed(1)}s at ${actualSampleRate}Hz`);

        // Skip if audio is too short (less than 0.5s at actual sample rate)
        if (durationSec < 0.5) return;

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
          console.log(`[LocalWhisper] Resampled ${actualSampleRate}→16000Hz: ${newLen} samples`);
        }

        localBusyRef.current = true;
        setStatus('processing');
        setInterimText(`Processing ${durationSec.toFixed(1)}s audio…`);

        try {
          const result = await client.transcribe(processedAudio, processSampleRate);
          if (!isActiveRef.current) return;

          console.log(`[LocalWhisper] Result (${result.inferenceMs}ms):`, result.transcript);
          setInterimText(result.transcript || '(no speech detected)');
          setStatus('listening');

          // Match transcript against verses using the tracker
          if (result.transcript) {
            const match = trackerRef.current.processTranscript(result.transcript);
            if (match) {
              setCurrentMatch(match);
              onVerseMatchRef.current(match.verseKey);
              if (match.verseIndex >= verses.length - 1 && onPageEndRef.current) {
                onPageEndRef.current();
              }
            }
          }
        } catch (err) {
          console.error('[LocalWhisper] Inference error:', err);
          setInterimText(`Error: ${err instanceof Error ? err.message : String(err)}`);
          if (isActiveRef.current) setStatus('listening');
        } finally {
          localBusyRef.current = false;
        }
      }, chunkSeconds * 1000);
    } catch (err) {
      console.error('[LocalWhisper] Start error:', err);
      setStatus('error');
    }
  }, [whisperChunkSeconds, verses]);

  // ── Start with Browser engine ──

  const startBrowser = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setStatus('unsupported');
      return;
    }

    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch { /* ignore */ }
    }

    const rec = new Ctor();
    rec.lang = 'ar-SA';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      isActiveRef.current = true;
      setStatus('listening');
      setInterimText('');
      trackerRef.current.reset();
    };

    rec.onerror = (event: { error: string }) => {
      if (event.error === 'no-speech' || event.error === 'aborted') return;
      setStatus('error');
    };

    rec.onend = () => {
      if (isActiveRef.current) {
        try { rec.start(); } catch {
          isActiveRef.current = false;
          setStatus('idle');
        }
      } else {
        setStatus('idle');
      }
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (event: any) => {
      if (!isActiveRef.current) return;

      let transcript = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }

      setInterimText(transcript);

      const latestResult = event.results[event.results.length - 1];
      if (latestResult.isFinal) {
        const finalText = latestResult[0].transcript;
        const match = trackerRef.current.processTranscript(finalText);

        if (match) {
          setCurrentMatch(match);
          onVerseMatchRef.current(match.verseKey);

          if (match.verseIndex >= verses.length - 1 && onPageEndRef.current) {
            onPageEndRef.current();
          }
        }
      }
    };

    recognitionRef.current = rec;
    rec.start();
  }, [verses.length]);

  // ── Unified start ──

  const start = useCallback(() => {
    if (engine === 'whisper') {
      startWhisper();
    } else if (engine === 'local-whisper') {
      startLocalWhisper();
    } else {
      startBrowser();
    }
  }, [engine, startWhisper, startLocalWhisper, startBrowser]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      isActiveRef.current = false;
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch { /* ignore */ }
      }
      if (whisperIntervalRef.current) clearInterval(whisperIntervalRef.current);
      if (recorderRef.current?.isRecording) recorderRef.current.stop();
      if (localIntervalRef.current) clearInterval(localIntervalRef.current);
      if (localProcessorRef.current) localProcessorRef.current.disconnect();
      if (localContextRef.current) localContextRef.current.close();
      if (localStreamRef.current) localStreamRef.current.getTracks().forEach(t => t.stop());
    };
  }, []);

  return {
    status,
    currentMatch,
    interimText,
    engine,
    whisperAvailable,
    localWhisperStatus,
    localWhisperMessage,
    start,
    stop,
    setEngine,
  };
}
