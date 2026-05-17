import { useState, useRef, useCallback, useEffect } from 'react';
import type { PageVerse } from '../api/quran';
import { RecitationTracker } from '../utils/verseMatcher';
import type { VerseMatch } from '../utils/verseMatcher';

export type RecitationStatus = 'idle' | 'listening' | 'error' | 'unsupported';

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
}

interface RecitationModeState {
  status: RecitationStatus;
  /** Currently matched verse info */
  currentMatch: VerseMatch | null;
  /** Live transcript text being recognized */
  interimText: string;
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
}: UseRecitationModeOptions): RecitationModeState {
  const [status, setStatus] = useState<RecitationStatus>(() => {
    return getSpeechRecognitionCtor() ? 'idle' : 'unsupported';
  });
  const [currentMatch, setCurrentMatch] = useState<VerseMatch | null>(null);
  const [interimText, setInterimText] = useState('');

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);
  const trackerRef = useRef(new RecitationTracker(verses, threshold));
  const onVerseMatchRef = useRef(onVerseMatch);
  const onPageEndRef = useRef(onPageEnd);
  const isActiveRef = useRef(false);

  useEffect(() => { onVerseMatchRef.current = onVerseMatch; }, [onVerseMatch]);
  useEffect(() => { onPageEndRef.current = onPageEnd; }, [onPageEnd]);

  // Update tracker when verses change
  useEffect(() => {
    trackerRef.current.setVerses(verses);
  }, [verses]);

  const stop = useCallback(() => {
    isActiveRef.current = false;
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch { /* ignore */ }
      recognitionRef.current = null;
    }
    setStatus('idle');
    setInterimText('');
    setCurrentMatch(null);
    trackerRef.current.reset();
  }, []);

  const start = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setStatus('unsupported');
      return;
    }

    // Stop any existing session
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
      // 'no-speech' and 'aborted' are non-fatal
      if (event.error === 'no-speech' || event.error === 'aborted') {
        return;
      }
      setStatus('error');
    };

    rec.onend = () => {
      // Auto-restart if still active (speech recognition stops after pauses)
      if (isActiveRef.current) {
        try {
          rec.start();
        } catch {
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

      // Only process final results for matching accuracy
      const latestResult = event.results[event.results.length - 1];
      if (latestResult.isFinal) {
        const finalText = latestResult[0].transcript;
        const match = trackerRef.current.processTranscript(finalText);

        if (match) {
          setCurrentMatch(match);
          onVerseMatchRef.current(match.verseKey);

          // Check if we've reached the last verse on the page
          if (match.verseIndex >= verses.length - 1 && onPageEndRef.current) {
            onPageEndRef.current();
          }
        }
      }
    };

    recognitionRef.current = rec;
    rec.start();
  }, [verses.length]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      isActiveRef.current = false;
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch { /* ignore */ }
      }
    };
  }, []);

  return {
    status,
    currentMatch,
    interimText,
    start,
    stop,
  };
}
