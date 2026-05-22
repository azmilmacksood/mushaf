import * as SpeechSDK from 'microsoft-cognitiveservices-speech-sdk';

const SPEECH_KEY = import.meta.env.VITE_AZURE_SPEECH_KEY as string;
const SPEECH_REGION = import.meta.env.VITE_AZURE_SPEECH_REGION as string;

export interface AzureSpeechCallbacks {
  onRecognizing?: (text: string) => void;  // interim results
  onRecognized?: (text: string) => void;   // final results
  onError?: (error: string) => void;
  onStarted?: () => void;
  onStopped?: () => void;
}

export class AzureSpeechClient {
  private recognizer: SpeechSDK.SpeechRecognizer | null = null;
  private callbacks: AzureSpeechCallbacks = {};

  get isConfigured(): boolean {
    return Boolean(SPEECH_KEY && SPEECH_REGION);
  }

  start(callbacks: AzureSpeechCallbacks): void {
    if (!this.isConfigured) {
      callbacks.onError?.('Azure Speech not configured (missing key/region)');
      return;
    }

    this.callbacks = callbacks;

    const speechConfig = SpeechSDK.SpeechConfig.fromSubscription(SPEECH_KEY, SPEECH_REGION);
    speechConfig.speechRecognitionLanguage = 'ar-SA';
    // Enable word-level timestamps for precise matching
    speechConfig.requestWordLevelTimestamps();
    // Use detailed output for confidence scores
    speechConfig.outputFormat = SpeechSDK.OutputFormat.Detailed;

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
      } else if (e.result.reason === SpeechSDK.ResultReason.NoMatch) {
        // No speech recognized in this segment — ignore
      }
    };

    this.recognizer.canceled = (_s, e) => {
      if (e.reason === SpeechSDK.CancellationReason.Error) {
        this.callbacks.onError?.(`${e.errorCode}: ${e.errorDetails}`);
      }
      this.stop();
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
