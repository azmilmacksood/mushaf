/**
 * Word-by-word recitation mode using Web Speech API for instant feedback.
 * Compares streaming speech recognition against expected Quran words,
 * highlighting each word as it's correctly recited.
 */

import { useState, useRef, useCallback, useEffect } from 'react';
import { normalizeArabic } from '../utils/arabicNormalization';
import { levenshteinSimilarity } from '../utils/verseMatcher';

export type WordState = 'upcoming' | 'current' | 'correct' | 'wrong';

export interface WordByWordState {
  /** Whether recitation mode is active */
  active: boolean;
  /** Map of "verseKey:position" → word state */
  wordStates: Map<string, WordState>;
  /** Current word cursor (verseKey:position) */
  currentWordKey: string | null;
  /** Status message */
  statusMessage: string;
  /** Debug logs */
  logs: string[];
  /** Start word-by-word recitation */
  start: () => void;
  /** Stop recitation */
  stop: () => void;
  /** Whether Web Speech API is supported */
  isSupported: boolean;
}

interface WordEntry {
  key: string;         // "verseKey:position"
  verseKey: string;
  position: number;
  textNormalized: string;
}

interface UseWordByWordOptions {
  /** Ordered list of words on the current page with their text */
  words: Array<{ verseKey: string; position: number; textUthmani: string }>;
  /** Called when all words on the page are completed */
  onPageComplete?: () => void;
  /** Minimum similarity to accept a word (0-1). Default: 0.6 */
  threshold?: number;
}

// Similarity threshold for single-word matching
const DEFAULT_THRESHOLD = 0.55;

/**
 * Get word key for state lookup
 */
export function getWordStateKey(verseKey: string, position: number): string {
  return `${verseKey}:${position}`;
}

export function useWordByWordRecitation({
  words,
  onPageComplete,
  threshold = DEFAULT_THRESHOLD,
}: UseWordByWordOptions): WordByWordState {
  const [active, setActive] = useState(false);
  const [wordStates, setWordStates] = useState<Map<string, WordState>>(new Map());
  const [currentWordKey, setCurrentWordKey] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [logs, setLogs] = useState<string[]>([]);

  // Refs for stable access in callbacks
  const cursorRef = useRef(0);
  const wordEntriesRef = useRef<WordEntry[]>([]);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const activeRef = useRef(false);
  const lastProcessedRef = useRef('');
  const networkErrorCountRef = useRef(0);
  const addLog = useCallback((msg: string) => {
    const ts = new Date().toLocaleTimeString('en-GB', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const entry = `${ts} ${msg}`;
    console.log(`[Hifz] ${msg}`);
    setLogs(prev => [...prev.slice(-50), entry]);
  }, []);

  // Check support
  const isSupported = typeof window !== 'undefined' &&
    ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);

  // Build word entries when words change
  useEffect(() => {
    wordEntriesRef.current = words
      .filter(w => w.textUthmani && w.textUthmani.trim())
      .map(w => ({
        key: getWordStateKey(w.verseKey, w.position),
        verseKey: w.verseKey,
        position: w.position,
        textNormalized: normalizeArabic(w.textUthmani),
      }));
  }, [words]);

  const updateWordState = useCallback((key: string, state: WordState) => {
    setWordStates(prev => {
      const next = new Map(prev);
      next.set(key, state);
      return next;
    });
  }, []);

  const advanceCursor = useCallback(() => {
    const entries = wordEntriesRef.current;
    const nextIdx = cursorRef.current + 1;

    if (nextIdx >= entries.length) {
      // Page complete
      setStatusMessage('✓ Page complete!');
      onPageComplete?.();
      return;
    }

    cursorRef.current = nextIdx;
    const nextEntry = entries[nextIdx];
    setCurrentWordKey(nextEntry.key);
    updateWordState(nextEntry.key, 'current');
  }, [onPageComplete, updateWordState]);

  /**
   * Process speech result and try to match against expected words.
   * Handles both single-word and multi-word results from Web Speech API.
   */
  const processResult = useCallback((transcript: string, isFinal: boolean) => {
    const entries = wordEntriesRef.current;
    if (cursorRef.current >= entries.length) return;

    const normalized = normalizeArabic(transcript);
    if (!normalized || normalized === lastProcessedRef.current) return;

    addLog(`${isFinal ? '✓' : '…'} "${transcript}" → normalized: "${normalized}"`);

    // Split transcript into words
    const spokenWords = normalized.split(/\s+/).filter(w => w.length > 0);
    if (spokenWords.length === 0) return;

    let matched = false;
    let cursor = cursorRef.current;

    // Try to match each spoken word against expected words starting from cursor
    for (const spoken of spokenWords) {
      if (cursor >= entries.length) break;

      const expected = entries[cursor];
      const similarity = levenshteinSimilarity(spoken, expected.textNormalized);

      // Also try matching against a combined expected (some Mushaf words are short particles)
      let combinedSim = 0;
      if (cursor + 1 < entries.length) {
        const combined = expected.textNormalized + entries[cursor + 1].textNormalized;
        combinedSim = levenshteinSimilarity(spoken, combined);
      }

      addLog(`  "${spoken}" vs expected[${cursor}] "${expected.textNormalized}" → sim: ${(similarity * 100).toFixed(0)}%${combinedSim > 0 ? `, combined: ${(combinedSim * 100).toFixed(0)}%` : ''}`);

      if (similarity >= threshold) {
        // Single word match
        addLog(`  ✓ MATCH (${(similarity * 100).toFixed(0)}% ≥ ${(threshold * 100).toFixed(0)}%)`);
        updateWordState(expected.key, 'correct');
        cursor++;
        matched = true;

        if (cursor < entries.length) {
          setCurrentWordKey(entries[cursor].key);
          updateWordState(entries[cursor].key, 'current');
        }
      } else if (combinedSim >= threshold && cursor + 1 < entries.length) {
        // Spoken word matches two expected words combined (e.g., particle + noun)
        addLog(`  ✓ COMBINED MATCH (${(combinedSim * 100).toFixed(0)}%)`);
        updateWordState(expected.key, 'correct');
        updateWordState(entries[cursor + 1].key, 'correct');
        cursor += 2;
        matched = true;

        if (cursor < entries.length) {
          setCurrentWordKey(entries[cursor].key);
          updateWordState(entries[cursor].key, 'current');
        }
      } else if (isFinal && similarity < 0.3) {
        addLog(`  ✗ MISMATCH (${(similarity * 100).toFixed(0)}% < 30%) — flash red`);
        // Clear mismatch on final result — brief wrong flash
        updateWordState(expected.key, 'wrong');
        setTimeout(() => {
          updateWordState(expected.key, 'current');
        }, 800);
      }
    }

    if (matched) {
      cursorRef.current = cursor;
      lastProcessedRef.current = normalized;

      if (cursor >= entries.length) {
        addLog('🎉 Page complete!');
        setStatusMessage('✓ Page complete!');
        onPageComplete?.();
      }
    }
  }, [threshold, updateWordState, onPageComplete, addLog]);

  const stop = useCallback(() => {
    addLog('Stopped');
    activeRef.current = false;
    setActive(false);
    if (recognitionRef.current) {
      recognitionRef.current.abort();
      recognitionRef.current = null;
    }
    setStatusMessage('');
    setCurrentWordKey(null);
  }, [addLog]);

  const start = useCallback(() => {
    if (!isSupported) {
      setStatusMessage('Speech recognition not supported');
      addLog('ERROR: SpeechRecognition API not available');
      return;
    }

    const entries = wordEntriesRef.current;
    if (entries.length === 0) {
      setStatusMessage('No words loaded');
      addLog('ERROR: No words loaded for this page');
      return;
    }

    // Reset state
    setLogs([]);
    cursorRef.current = 0;
    lastProcessedRef.current = '';
    networkErrorCountRef.current = 0;
    const initialStates = new Map<string, WordState>();
    entries.forEach((e, i) => {
      initialStates.set(e.key, i === 0 ? 'current' : 'upcoming');
    });
    setWordStates(initialStates);
    setCurrentWordKey(entries[0].key);
    setStatusMessage('Listening…');

    addLog(`Starting — ${entries.length} words on page`);
    addLog(`First expected: "${entries[0].textNormalized}" (${entries[0].key})`);

    // Create speech recognition
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    recognition.lang = 'ar-SA';
    // iOS Safari has issues with continuous mode — use non-continuous and auto-restart
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    recognition.continuous = !isIOS;
    recognition.interimResults = true;
    recognition.maxAlternatives = 3;
    addLog(`Platform: ${isIOS ? 'iOS' : 'non-iOS'}, continuous: ${!isIOS}`);

    recognition.onstart = () => {
      addLog('🎤 Recognition started');
    };

    recognition.onspeechstart = () => {
      addLog('🗣️ Speech detected');
    };

    recognition.onspeechend = () => {
      addLog('🔇 Speech ended');
    };

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      if (!activeRef.current) return;

      // Process all new results
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result[0].transcript;
        const confidence = result[0].confidence;
        addLog(`Result[${i}] ${result.isFinal ? 'FINAL' : 'interim'} (conf: ${(confidence * 100).toFixed(0)}%): "${transcript}"`);
        processResult(transcript, result.isFinal);

        // Also check alternative results for better matching
        if (result.isFinal) {
          for (let alt = 1; alt < result.length; alt++) {
            addLog(`  Alt[${alt}]: "${result[alt].transcript}" (conf: ${(result[alt].confidence * 100).toFixed(0)}%)`);
            processResult(result[alt].transcript, true);
          }
        }
      }
    };

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      addLog(`❌ Error: ${event.error} — ${event.message || 'no details'}`);
      if (event.error === 'no-speech') {
        setStatusMessage('No speech detected — try again');
      } else if (event.error === 'not-allowed') {
        setStatusMessage('Microphone access denied');
        stop();
      } else if (event.error === 'aborted') {
        // Intentional stop — ignore
      } else if (event.error === 'network') {
        // Network error — speech service unreachable (common on iOS for Arabic)
        addLog('⚠️ Network error — speech service unreachable. Trying without continuous mode…');
        networkErrorCountRef.current++;
        if (networkErrorCountRef.current >= 3) {
          addLog('🛑 Too many network errors — speech recognition unavailable for Arabic on this device');
          setStatusMessage('Speech recognition unavailable for Arabic on this device');
          stop();
        }
      } else if (event.error === 'language-not-supported') {
        addLog('🛑 Arabic not supported on this device');
        setStatusMessage('Arabic speech recognition not supported');
        stop();
      } else {
        setStatusMessage(`Error: ${event.error}`);
      }
    };

    recognition.onend = () => {
      addLog('Recognition ended');
      // Auto-restart if still active (Web Speech API stops after silence)
      if (activeRef.current && networkErrorCountRef.current < 3) {
        addLog('Auto-restarting…');
        try {
          recognition.start();
        } catch {
          addLog('Failed to restart (already running?)');
        }
      }
    };

    recognitionRef.current = recognition;
    activeRef.current = true;
    setActive(true);

    try {
      recognition.start();
      addLog('recognition.start() called');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      addLog(`Failed to start: ${msg}`);
      setStatusMessage(`Failed to start: ${msg}`);
    }
  }, [isSupported, processResult, stop, addLog]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      activeRef.current = false;
      if (recognitionRef.current) {
        recognitionRef.current.abort();
        recognitionRef.current = null;
      }
    };
  }, []);

  // Reset when words change (page navigation)
  useEffect(() => {
    if (active) {
      // Restart with new words
      cursorRef.current = 0;
      lastProcessedRef.current = '';
      const entries = wordEntriesRef.current;
      const initialStates = new Map<string, WordState>();
      entries.forEach((e, i) => {
        initialStates.set(e.key, i === 0 ? 'current' : 'upcoming');
      });
      setWordStates(initialStates);
      setCurrentWordKey(entries[0]?.key ?? null);
    }
  }, [words, active]);

  return {
    active,
    wordStates,
    currentWordKey,
    statusMessage,
    start,
    stop,
    isSupported,
    logs,
  };
}
