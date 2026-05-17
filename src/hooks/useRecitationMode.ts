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
  /** Minimum confidence threshold (0-1). Default: 0.55 */
  threshold?: number;
  /** Seconds of audio per Whisper chunk. Default: 6 */
  whisperChunkSeconds?: number;
}

interface RecitationModeState {
  status: RecitationStatus;
  /** Currently matched verse info */
  currentMatch: VerseMatch | null;
  /** Live transcript text being recognized */
  interimText: string;
  /** Local Whisper model status */
  localWhisperStatus: WhisperLocalStatus;
  /** Local Whisper loading message */
  localWhisperMessage: string;
  /** Start recitation mode */
  start: () => void;
  /** Stop recitation mode */
  stop: () => void;
}

export function useRecitationMode({
  verses,
  onVerseMatch,
  onPageEnd,
  threshold = 0.55,
  whisperChunkSeconds = 6,
}: UseRecitationModeOptions): RecitationModeState {
  const [status, setStatus] = useState<RecitationStatus>('idle');
  const [currentMatch, setCurrentMatch] = useState<VerseMatch | null>(null);
  const [interimText, setInterimText] = useState('');
  const [localWhisperStatus, setLocalWhisperStatus] = useState<WhisperLocalStatus>('idle');
  const [localWhisperMessage, setLocalWhisperMessage] = useState('');

  const trackerRef = useRef(new RecitationTracker(verses, threshold));
  const onVerseMatchRef = useRef(onVerseMatch);
  const onPageEndRef = useRef(onPageEnd);
  const isActiveRef = useRef(false);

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

  const stop = useCallback(() => {
    isActiveRef.current = false;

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

  const start = useCallback(async () => {
    try {
      const client = getWhisperLocalClient();

      // Load model if needed
      if (!client.isReady) {
        setStatus('loading-model');
        const unsubscribe = client.onStatus((s, msg) => {
          setLocalWhisperStatus(s);
          setLocalWhisperMessage(msg);
        });
        try {
          await client.load();
        } catch (loadErr) {
          console.error('[LocalWhisper] Model load failed:', loadErr);
          setStatus('error');
          setLocalWhisperMessage(
            `Failed to load model: ${loadErr instanceof Error ? loadErr.message : String(loadErr)}`
          );
          return;
        } finally {
          unsubscribe();
        }
      }

      if (!client.isReady) {
        setStatus('error');
        setLocalWhisperMessage('Whisper model failed to load');
        return;
      }

      setLocalWhisperStatus(client.currentStatus);

      // Capture raw PCM audio via AudioContext + ScriptProcessor
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      localStreamRef.current = stream;

      const audioCtx = new AudioContext();
      localContextRef.current = audioCtx;
      const actualSampleRate = audioCtx.sampleRate;
      console.log('[LocalWhisper] AudioContext sample rate:', actualSampleRate);

      const source = audioCtx.createMediaStreamSource(stream);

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

        const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
        const audio = new Float32Array(totalLen);
        let offset = 0;
        for (const chunk of chunks) {
          audio.set(chunk, offset);
          offset += chunk.length;
        }

        const durationSec = totalLen / actualSampleRate;
        console.log(`[LocalWhisper] Chunk #${++chunkCount}: ${totalLen} samples, ${durationSec.toFixed(1)}s at ${actualSampleRate}Hz`);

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

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      isActiveRef.current = false;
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
    localWhisperStatus,
    localWhisperMessage,
    start,
    stop,
  };
}
