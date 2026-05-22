import * as SpeechSDK from 'microsoft-cognitiveservices-speech-sdk';

export interface AzureSpeechCallbacks {
  onRecognizing?: (text: string) => void;  // interim results
  onRecognized?: (text: string) => void;   // final results
  onError?: (error: string) => void;
  onStarted?: () => void;
  onStopped?: () => void;
}

/**
 * Fetch a short-lived auth token from our serverless API.
 * Uses relative path on Azure Static Web Apps, absolute URL elsewhere (local dev, Capacitor).
 */
async function fetchSpeechToken(): Promise<{ token: string; region: string }> {
  // On the deployed SWA, use relative path. Otherwise use the full URL.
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

  get isConfigured(): boolean {
    // Always configured — token endpoint is built into the app
    return true;
  }

  async start(callbacks: AzureSpeechCallbacks): Promise<void> {
    this.callbacks = callbacks;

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
    // Keep session alive but segment quickly for real-time matching
    // 1500ms allows for brief waqf pauses while still giving frequent finals
    speechConfig.setProperty(
      SpeechSDK.PropertyId.Speech_SegmentationSilenceTimeoutMs, '1500'
    );
    speechConfig.setProperty(
      SpeechSDK.PropertyId.SpeechServiceConnection_EndSilenceTimeoutMs, '5000'
    );

    const audioConfig = SpeechSDK.AudioConfig.fromDefaultMicrophoneInput();
    this.recognizer = new SpeechSDK.SpeechRecognizer(speechConfig, audioConfig);

    // Interim results (while speaking)
    this.recognizer.recognizing = (_s, e) => {
      if (e.result.reason === SpeechSDK.ResultReason.RecognizingSpeech) {
        this.callbacks.onRecognizing?.(e.result.text);
      }
    };

    // Final results (utterance complete)
    this.recognizer.recognized = (_s, e) => {
      if (e.result.reason === SpeechSDK.ResultReason.RecognizedSpeech) {
        this.callbacks.onRecognized?.(e.result.text);
      }
    };

    this.recognizer.canceled = (_s, e) => {
      if (e.reason === SpeechSDK.CancellationReason.Error) {
        this.callbacks.onError?.(`${e.errorCode}: ${e.errorDetails}`);
        this.stop();
      }
      // Don't stop on EndOfStream — continuous recognition handles pauses naturally
    };

    this.recognizer.sessionStarted = () => {
      this.callbacks.onStarted?.();
    };

    this.recognizer.sessionStopped = () => {
      this.callbacks.onStopped?.();
    };

    // Start continuous recognition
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
