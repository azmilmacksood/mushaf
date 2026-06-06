package com.alqari.quran;

import android.media.AudioManager;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import com.getcapacitor.BridgeActivity;
import java.util.ArrayList;

public class MainActivity extends BridgeActivity {
    private int originalMusicVolume = -1;
    private int originalNotificationVolume = -1;
    private SpeechRecognizer continuousRecognizer;
    private boolean continuousActive = false;
    private String continuousLanguage = "ar-SA";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        getBridge().getWebView().addJavascriptInterface(new Object() {
            @android.webkit.JavascriptInterface
            public void muteSpeechBeep() {
                AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
                if (am != null) {
                    originalMusicVolume = am.getStreamVolume(AudioManager.STREAM_MUSIC);
                    originalNotificationVolume = am.getStreamVolume(AudioManager.STREAM_NOTIFICATION);
                    am.setStreamVolume(AudioManager.STREAM_MUSIC, 0, 0);
                    am.setStreamVolume(AudioManager.STREAM_NOTIFICATION, 0, 0);
                }
            }

            @android.webkit.JavascriptInterface
            public void unmuteSpeechBeep() {
                AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
                if (am != null) {
                    if (originalMusicVolume >= 0) {
                        am.setStreamVolume(AudioManager.STREAM_MUSIC, originalMusicVolume, 0);
                    }
                    if (originalNotificationVolume >= 0) {
                        am.setStreamVolume(AudioManager.STREAM_NOTIFICATION, originalNotificationVolume, 0);
                    }
                }
            }

            @android.webkit.JavascriptInterface
            public void startContinuousRecognition(String language) {
                continuousLanguage = language;
                continuousActive = true;
                runOnUiThread(() -> startListeningSession());
            }

            @android.webkit.JavascriptInterface
            public void stopContinuousRecognition() {
                continuousActive = false;
                runOnUiThread(() -> {
                    if (continuousRecognizer != null) {
                        continuousRecognizer.cancel();
                        continuousRecognizer.destroy();
                        continuousRecognizer = null;
                    }
                });
            }
        }, "AndroidAudio");
    }

    private void startListeningSession() {
        if (!continuousActive) return;

        if (continuousRecognizer == null) {
            continuousRecognizer = SpeechRecognizer.createSpeechRecognizer(this);
        }

        continuousRecognizer.setRecognitionListener(new RecognitionListener() {
            @Override
            public void onReadyForSpeech(Bundle params) {
                emitToJs("onState", "'started'");
            }

            @Override
            public void onBeginningOfSpeech() {}

            @Override
            public void onRmsChanged(float rmsdB) {}

            @Override
            public void onBufferReceived(byte[] buffer) {}

            @Override
            public void onEndOfSpeech() {
                emitToJs("onState", "'stopped'");
            }

            @Override
            public void onError(int error) {
                emitToJs("onError", String.valueOf(error));
                // Auto-restart after error (except fatal ones)
                if (continuousActive && error != SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) {
                    getBridge().getWebView().postDelayed(() -> startListeningSession(), 300);
                }
            }

            @Override
            public void onResults(Bundle results) {
                ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (matches != null && !matches.isEmpty()) {
                    emitToJs("onResult", "'" + escapeJs(matches.get(0)) + "', true");
                }
                // Auto-restart for continuous listening
                if (continuousActive) {
                    getBridge().getWebView().postDelayed(() -> startListeningSession(), 100);
                }
            }

            @Override
            public void onPartialResults(Bundle partialResults) {
                ArrayList<String> matches = partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (matches != null && !matches.isEmpty()) {
                    emitToJs("onResult", "'" + escapeJs(matches.get(0)) + "', false");
                }
            }

            @Override
            public void onEvent(int eventType, Bundle params) {}
        });

        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, continuousLanguage);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        intent.putExtra("android.speech.extra.DICTATION_MODE", true);
        intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());

        continuousRecognizer.startListening(intent);
    }

    private void emitToJs(String callback, String args) {
        String js = "if(window.__speechCallback) window.__speechCallback('" + callback + "', " + args + ");";
        runOnUiThread(() -> getBridge().getWebView().evaluateJavascript(js, null));
    }

    private String escapeJs(String s) {
        return s.replace("\\", "\\\\").replace("'", "\\'").replace("\n", "\\n");
    }
}
