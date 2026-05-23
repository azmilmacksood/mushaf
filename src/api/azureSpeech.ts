import * as SpeechSDK from 'microsoft-cognitiveservices-speech-sdk';

/** Word-level timing info from Azure detailed results */
export interface RecognizedWord {
  word: string;
  offset: number;    // ticks (100ns units)
  duration: number;  // ticks
}

/** Per-word pronunciation assessment result */
export interface PronunciationWordResult {
  word: string;
  accuracyScore: number;
  errorType: 'None' | 'Omission' | 'Insertion' | 'Mispronunciation';
  /** Duration in 100ns ticks — 0 means the word was NOT spoken in the audio */
  duration: number;
}

export interface SpeechResult {
  text: string;
  isFinal: boolean;
  words: RecognizedWord[];
  sequenceNumber: number;
  /** Pronunciation assessment per-word results (only in pronunciation assessment mode) */
  pronunciationWords?: PronunciationWordResult[];
}

export interface AzureSpeechCallbacks {
  onResult?: (result: SpeechResult) => void;
  onError?: (error: string) => void;
  onStarted?: () => void;
  onStopped?: () => void;
}

export interface AzureSpeechOptions {
  /** Expected words on the page — added as phrase hints to boost recognition */
  expectedPhrases?: string[];
  /** Reference text for pronunciation assessment (enables pronunciation assessment mode) */
  referenceText?: string;
}

/**
 * Fetch a short-lived auth token from our serverless API.
 * Uses relative path on Azure Static Web Apps, absolute URL elsewhere (local dev, Capacitor).
 */
async function fetchSpeechToken(): Promise<{ token: string; region: string }> {
  const isOnSwa = window.location.hostname.includes('azurestaticapps.net') ||
    window.location.hostname.includes('mushafquran.com');
  const baseUrl = isOnSwa ? '' : 'https://orange-forest-06e91030f.7.azurestaticapps.net';
  const res = await fetch(`${baseUrl}/api/speech-token`);
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Token fetch failed (${res.status}): ${body}`);
  }
  return res.json();
}

export class AzureSpeechClient {
  private recognizer: SpeechSDK.SpeechRecognizer | null = null;
  private callbacks: AzureSpeechCallbacks = {};
  private sequenceCounter = 0;

  get isConfigured(): boolean {
    return true;
  }

  /** Update the PA reference text mid-session (for verse-by-verse mode) */
  updateReferenceText(referenceText: string): void {
    if (!this.recognizer) return;
    const pronConfig = new SpeechSDK.PronunciationAssessmentConfig(
      referenceText,
      SpeechSDK.PronunciationAssessmentGradingSystem.HundredMark,
      SpeechSDK.PronunciationAssessmentGranularity.Word,
      true
    );
    pronConfig.applyTo(this.recognizer);
  }

  /** Extract word-level data from detailed result JSON */
  private extractWords(result: SpeechSDK.SpeechRecognitionResult): RecognizedWord[] {
    try {
      const json = result.properties.getProperty(
        SpeechSDK.PropertyId.SpeechServiceResponse_JsonResult
      );
      if (!json) return [];
      const parsed = JSON.parse(json);
      const best = parsed?.NBest?.[0];
      if (!best?.Words) return [];
      return best.Words.map((w: { Word: string; Offset: number; Duration: number }) => ({
        word: w.Word,
        offset: w.Offset,
        duration: w.Duration,
      }));
    } catch {
      return [];
    }
  }

  /** Extract pronunciation assessment per-word results from JSON */
  private extractPronunciationWords(result: SpeechSDK.SpeechRecognitionResult): PronunciationWordResult[] {
    try {
      const json = result.properties.getProperty(
        SpeechSDK.PropertyId.SpeechServiceResponse_JsonResult
      );
      if (!json) return [];
      const parsed = JSON.parse(json);
      const best = parsed?.NBest?.[0];
      if (!best?.Words) return [];
      return best.Words.map((w: { Word: string; Duration?: number; AccuracyScore?: number; PronunciationAssessment?: { AccuracyScore: number; ErrorType: string } }) => ({
        word: w.Word,
        accuracyScore: w.PronunciationAssessment?.AccuracyScore ?? w.AccuracyScore ?? 0,
        errorType: (w.PronunciationAssessment?.ErrorType ?? 'None') as PronunciationWordResult['errorType'],
        duration: w.Duration ?? 0,
      }));
    } catch {
      return [];
    }
  }

  async start(callbacks: AzureSpeechCallbacks, options?: AzureSpeechOptions): Promise<void> {
    this.callbacks = callbacks;
    this.sequenceCounter = 0;

    let token: string;
    let region: string;
    try {
      const result = await fetchSpeechToken();
      token = result.token;
      region = result.region;
    } catch (err) {
      callbacks.onError?.(`Auth failed: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }

    const speechConfig = SpeechSDK.SpeechConfig.fromAuthorizationToken(token, region);
    speechConfig.speechRecognitionLanguage = 'ar-SA';
    speechConfig.requestWordLevelTimestamps();
    speechConfig.outputFormat = SpeechSDK.OutputFormat.Detailed;

    // 1500ms allows for brief waqf pauses while still giving frequent finals
    speechConfig.setProperty(
      SpeechSDK.PropertyId.Speech_SegmentationSilenceTimeoutMs, '1500'
    );
    speechConfig.setProperty(
      SpeechSDK.PropertyId.SpeechServiceConnection_EndSilenceTimeoutMs, '5000'
    );

    const audioConfig = SpeechSDK.AudioConfig.fromDefaultMicrophoneInput();
    this.recognizer = new SpeechSDK.SpeechRecognizer(speechConfig, audioConfig);

    // Enable Pronunciation Assessment if reference text is provided
    const usePronAssessment = !!options?.referenceText;
    if (usePronAssessment) {
      const pronConfig = new SpeechSDK.PronunciationAssessmentConfig(
        options!.referenceText!,
        SpeechSDK.PronunciationAssessmentGradingSystem.HundredMark,
        SpeechSDK.PronunciationAssessmentGranularity.Word,
        true // enableMiscue — detect omissions/insertions
      );
      pronConfig.applyTo(this.recognizer);
    }

    // Add expected phrases to boost recognition accuracy for Quran words
    if (options?.expectedPhrases && options.expectedPhrases.length > 0) {
      const phraseList = SpeechSDK.PhraseListGrammar.fromRecognizer(this.recognizer);
      for (const phrase of options.expectedPhrases) {
        phraseList.addPhrase(phrase);
      }
    }

    // Interim results (while speaking)
    this.recognizer.recognizing = (_s, e) => {
      if (e.result.reason === SpeechSDK.ResultReason.RecognizingSpeech) {
        this.callbacks.onResult?.({
          text: e.result.text,
          isFinal: false,
          words: [],
          sequenceNumber: ++this.sequenceCounter,
        });
      }
    };

    // Final results (utterance complete)
    this.recognizer.recognized = (_s, e) => {
      if (e.result.reason === SpeechSDK.ResultReason.RecognizedSpeech) {
        this.callbacks.onResult?.({
          text: e.result.text,
          isFinal: true,
          words: this.extractWords(e.result),
          pronunciationWords: usePronAssessment ? this.extractPronunciationWords(e.result) : undefined,
          sequenceNumber: ++this.sequenceCounter,
        });
      }
    };

    this.recognizer.canceled = (_s, e) => {
      if (e.reason === SpeechSDK.CancellationReason.Error) {
        this.callbacks.onError?.(`${e.errorCode}: ${e.errorDetails}`);
        this.stop();
      }
    };

    this.recognizer.sessionStarted = () => {
      this.callbacks.onStarted?.();
    };

    this.recognizer.sessionStopped = () => {
      this.callbacks.onStopped?.();
    };

    this.recognizer.startContinuousRecognitionAsync(
      () => { /* started successfully */ },
      (err) => { this.callbacks.onError?.(`Start failed: ${err}`); }
    );
  }

  stop(): void {
    if (this.recognizer) {
      this.recognizer.stopContinuousRecognitionAsync(
        () => {
          this.recognizer?.close();
          this.recognizer = null;
          this.callbacks.onStopped?.();
        },
        () => {
          this.recognizer?.close();
          this.recognizer = null;
        }
      );
    }
  }
}
