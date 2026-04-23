import { useEffect, useRef, useState, useCallback } from 'react';

export type SpeechStatus = 'idle' | 'listening' | 'error' | 'unsupported';

interface UseSpeechRecognitionOptions {
  onWord: (word: string) => void;
}

// SpeechRecognition is not in the standard TS DOM lib under some configurations
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SpeechRecognitionCtor = new () => any;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function useSpeechRecognition({ onWord }: UseSpeechRecognitionOptions) {
  const SpeechRecognitionAPI = getSpeechRecognitionCtor();
  const [status, setStatus] = useState<SpeechStatus>(
    SpeechRecognitionAPI ? 'idle' : 'unsupported'
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);
  const onWordRef = useRef(onWord);
  const lastProcessedRef = useRef('');

  useEffect(() => {
    onWordRef.current = onWord;
  }, [onWord]);

  const start = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setStatus('unsupported');
      return;
    }
    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }

    const rec = new Ctor();
    rec.lang = 'ar-SA';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onstart = () => setStatus('listening');
    rec.onerror = () => setStatus('error');
    rec.onend = () => {
      setStatus('idle');
      lastProcessedRef.current = '';
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (event: any) => {
      // Collect full transcript from all results so far
      let fullTranscript = '';
      for (let i = 0; i < event.results.length; i++) {
        fullTranscript += event.results[i][0].transcript;
      }

      // Find new words since last processed transcript
      const newText = fullTranscript.slice(lastProcessedRef.current.length).trim();
      if (!newText) return;

      const words = newText.split(/\s+/).filter(Boolean);
      words.forEach((w: string) => onWordRef.current(w));

      // Update last processed to final results only
      let finalTranscript = '';
      for (let i = 0; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        }
      }
      lastProcessedRef.current = finalTranscript;
    };

    recognitionRef.current = rec;
    rec.start();
  }, []);

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    lastProcessedRef.current = '';
    setStatus('idle');
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  return { status, start, stop };
}
