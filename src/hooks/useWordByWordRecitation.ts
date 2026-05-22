/**
 * Word-by-word recitation mode using Azure Speech Services for real-time feedback.
 * Compares streaming speech recognition against expected Quran words,
 * highlighting each word as it's correctly recited.
 */

import { useState, useRef, useCallback, useEffect } from 'react';
import { normalizeArabic } from '../utils/arabicNormalization';
import { levenshteinSimilarity } from '../utils/verseMatcher';
import { AzureSpeechClient } from '../api/azureSpeech';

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
  /** Whether Azure Speech is configured */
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
  /** Minimum similarity to accept a word (0-1). Default: 0.55 */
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
  const clientRef = useRef<AzureSpeechClient | null>(null);
  const activeRef = useRef(false);
  const lastProcessedRef = useRef('');
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const addLog = useCallback((msg: string) => {
    const ts = new Date().toLocaleTimeString('en-GB', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const entry = `${ts} ${msg}`;
    console.log(`[Hifz] ${msg}`);
    setLogs(prev => [...prev.slice(-50), entry]);
  }, []);

  // Check support (Azure key configured)
  const isSupported = Boolean(
    import.meta.env.VITE_AZURE_SPEECH_KEY && import.meta.env.VITE_AZURE_SPEECH_REGION
  );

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

  /**
   * Process speech result and try to match against expected words.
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

    for (const spoken of spokenWords) {
      if (cursor >= entries.length) break;

      const expected = entries[cursor];
      const similarity = levenshteinSimilarity(spoken, expected.textNormalized);

      // Try combined match (particle + next word)
      let combinedSim = 0;
      if (cursor + 1 < entries.length) {
        const combined = expected.textNormalized + entries[cursor + 1].textNormalized;
        combinedSim = levenshteinSimilarity(spoken, combined);
      }

      addLog(`  "${spoken}" vs expected[${cursor}] "${expected.textNormalized}" → sim: ${(similarity * 100).toFixed(0)}%${combinedSim > 0 ? `, combined: ${(combinedSim * 100).toFixed(0)}%` : ''}`);

      if (similarity >= threshold) {
        addLog(`  ✓ MATCH (${(similarity * 100).toFixed(0)}% ≥ ${(threshold * 100).toFixed(0)}%)`);
        updateWordState(expected.key, 'correct');
        cursor++;
        matched = true;

        if (cursor < entries.length) {
          setCurrentWordKey(entries[cursor].key);
          updateWordState(entries[cursor].key, 'current');
        }
      } else if (combinedSim >= threshold && cursor + 1 < entries.length) {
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

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    addLog('Stopped');
    clearSilenceTimer();
    activeRef.current = false;
    setActive(false);
    if (clientRef.current) {
      clientRef.current.stop();
      clientRef.current = null;
    }
    setStatusMessage('');
    setCurrentWordKey(null);
  }, [addLog, clearSilenceTimer]);

  const resetSilenceTimer = useCallback(() => {
    clearSilenceTimer();
    silenceTimerRef.current = setTimeout(() => {
      if (activeRef.current) {
        addLog('⏱ No speech detected for 10s — auto-stopping');
        stop();
      }
    }, 10000);
  }, [clearSilenceTimer, addLog, stop]);

  const start = useCallback(() => {
    if (!isSupported) {
      setStatusMessage('Azure Speech not configured');
      addLog('ERROR: Missing VITE_AZURE_SPEECH_KEY or VITE_AZURE_SPEECH_REGION');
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
    const initialStates = new Map<string, WordState>();
    entries.forEach((e, i) => {
      initialStates.set(e.key, i === 0 ? 'current' : 'upcoming');
    });
    setWordStates(initialStates);
    setCurrentWordKey(entries[0].key);
    setStatusMessage('Connecting…');

    addLog(`Starting — ${entries.length} words on page`);
    addLog(`First expected: "${entries[0].textNormalized}" (${entries[0].key})`);
    addLog(`Region: ${import.meta.env.VITE_AZURE_SPEECH_REGION}`);

    const client = new AzureSpeechClient();
    clientRef.current = client;
    activeRef.current = true;
    setActive(true);

    client.start({
      onStarted: () => {
        addLog('🎤 Azure Speech session started');
        setStatusMessage('Listening…');
        resetSilenceTimer();
      },
      onRecognizing: (text) => {
        if (!activeRef.current) return;
        resetSilenceTimer();
        addLog(`… interim: "${text}"`);
        processResult(text, false);
      },
      onRecognized: (text) => {
        if (!activeRef.current) return;
        resetSilenceTimer();
        addLog(`✓ final: "${text}"`);
        processResult(text, true);
      },
      onError: (error) => {
        addLog(`❌ Error: ${error}`);
        setStatusMessage(`Error: ${error}`);
      },
      onStopped: () => {
        addLog('Session stopped');
        clearSilenceTimer();
        if (activeRef.current) {
          // Unexpected stop — update UI
          setStatusMessage('Disconnected');
          activeRef.current = false;
          setActive(false);
        }
      },
    });
  }, [isSupported, processResult, stop, addLog, resetSilenceTimer, clearSilenceTimer]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      activeRef.current = false;
      clearSilenceTimer();
      if (clientRef.current) {
        clientRef.current.stop();
        clientRef.current = null;
      }
    };
  }, [clearSilenceTimer]);

  // Track words identity to detect actual page changes (not just re-renders)
  const wordsIdentityRef = useRef('');

  // Reset when words actually change (page navigation)
  useEffect(() => {
    const identity = words.length > 0
      ? `${words[0].verseKey}:${words[0].position}|${words.length}`
      : '';
    if (identity === wordsIdentityRef.current) return;
    wordsIdentityRef.current = identity;

    if (active) {
      addLog(`Page changed — resetting cursor (${words.length} words)`);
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
  }, [words, active, addLog]);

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
