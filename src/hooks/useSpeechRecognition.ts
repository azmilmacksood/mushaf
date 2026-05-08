import { useEffect, useRef, useState, useCallback } from 'react';

export type SpeechStatus = 'idle' | 'listening' | 'error' | 'unsupported';

// SpeechRecognition is not in the standard TS DOM lib under some configurations
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SpeechRecognitionCtor = new () => any;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

interface UseSpeechRecognitionOptions {
  /** Called with the final transcript after the user pauses speaking */
  onResult: (transcript: string) => void;
  /** Silence duration (ms) before auto-stopping. Default: 1500 */
  pauseTimeout?: number;
}

export function useSpeechRecognition({ onResult, pauseTimeout = 1500 }: UseSpeechRecognitionOptions) {
  const SpeechRecognitionAPI = getSpeechRecognitionCtor();
  const [status, setStatus] = useState<SpeechStatus>(
    SpeechRecognitionAPI ? 'idle' : 'unsupported'
  );
  const [interimText, setInterimText] = useState('');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);
  const onResultRef = useRef(onResult);
  const pauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finalTranscriptRef = useRef('');

  useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  const clearPauseTimer = useCallback(() => {
    if (pauseTimerRef.current) {
      clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    clearPauseTimer();
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setStatus('idle');
    setInterimText('');
    finalTranscriptRef.current = '';
  }, [clearPauseTimer]);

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
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      setStatus('listening');
      setInterimText('');
      finalTranscriptRef.current = '';
    };

    rec.onerror = () => {
      clearPauseTimer();
      setStatus('error');
      setInterimText('');
    };

    rec.onend = () => {
      clearPauseTimer();
      const transcript = finalTranscriptRef.current.trim();
      if (transcript) {
        onResultRef.current(transcript);
      }
      finalTranscriptRef.current = '';
      setStatus('idle');
      setInterimText('');
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (event: any) => {
      let final = '';
      let interim = '';
      for (let i = 0; i < event.results.length; i++) {
        const text = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          final += text;
        } else {
          interim += text;
        }
      }

      finalTranscriptRef.current = final;
      setInterimText(final + interim);

      // Reset pause timer on every new result — auto-stop after silence
      clearPauseTimer();
      pauseTimerRef.current = setTimeout(() => {
        recognitionRef.current?.stop();
      }, pauseTimeout);
    };

    recognitionRef.current = rec;
    rec.start();
  }, [clearPauseTimer, pauseTimeout]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearPauseTimer();
      recognitionRef.current?.stop();
    };
  }, [clearPauseTimer]);

  return { status, interimText, start, stop };
}
