/**
 * Device-native speech recognition using Web Speech API.
 * Uses Safari's on-device engine on iOS/Capacitor, Chrome's engine elsewhere.
 * Same interface as AzureSpeechClient for drop-in swapping.
 */

import type { SpeechResult } from './azureSpeech';

export interface DeviceSpeechCallbacks {
  onResult?: (result: SpeechResult) => void;
  onError?: (error: string) => void;
  onStarted?: () => void;
  onStopped?: () => void;
}

// Web Speech API types (not always in TS lib)
interface SpeechRecognitionEvent {
  results: SpeechRecognitionResultList;
  resultIndex: number;
}

interface SpeechRecognitionResultList {
  length: number;
  item(index: number): SpeechRecognitionResult;
  [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  item(index: number): SpeechRecognitionAlternative;
  [index: number]: SpeechRecognitionAlternative;
}

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

type SpeechRecognitionInstance = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string; message?: string }) => void) | null;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

function getSpeechRecognitionConstructor(): (new () => SpeechRecognitionInstance) | null {
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export class DeviceSpeechClient {
  private recognition: SpeechRecognitionInstance | null = null;
  private callbacks: DeviceSpeechCallbacks = {};
  private sequenceCounter = 0;
  private intentionallyStopped = false;

  get isSupported(): boolean {
    return getSpeechRecognitionConstructor() !== null;
  }

  get engineName(): string {
    const ua = navigator.userAgent;
    if (/Safari/.test(ua) && !/Chrome/.test(ua)) return 'Safari';
    if (/CriOS/.test(ua)) return 'Chrome (iOS)';
    if (/Chrome/.test(ua)) return 'Chrome';
    return 'Device';
  }

  start(callbacks: DeviceSpeechCallbacks, _options?: unknown): void {
    this.callbacks = callbacks;
    this.sequenceCounter = 0;
    this.intentionallyStopped = false;

    const SpeechRecognition = getSpeechRecognitionConstructor();
    if (!SpeechRecognition) {
      callbacks.onError?.('Web Speech API not supported in this browser');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'ar-SA';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      this.callbacks.onStarted?.();
    };

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      // Process all results from resultIndex onward
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result[0].transcript.trim();
        if (!transcript) continue;

        this.callbacks.onResult?.({
          text: transcript,
          isFinal: result.isFinal,
          words: [], // Web Speech API doesn't provide word-level timing
          sequenceNumber: ++this.sequenceCounter,
        });
      }
    };

    recognition.onerror = (event) => {
      // "no-speech" and "aborted" are not real errors
      if (event.error === 'no-speech' || event.error === 'aborted') return;
      // On real errors, stop trying to restart
      this.intentionallyStopped = true;
      this.callbacks.onError?.(`${event.error}${event.message ? ': ' + event.message : ''}`);
    };

    recognition.onend = () => {
      if (!this.intentionallyStopped) {
        // Web Speech API auto-stops after silence — restart for continuous experience
        try {
          recognition.start();
        } catch {
          this.callbacks.onStopped?.();
        }
      } else {
        this.callbacks.onStopped?.();
      }
    };

    this.recognition = recognition;

    try {
      recognition.start();
    } catch (err) {
      callbacks.onError?.(`Start failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  stop(): void {
    this.intentionallyStopped = true;
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // Already stopped
      }
      this.recognition = null;
    }
  }
}
