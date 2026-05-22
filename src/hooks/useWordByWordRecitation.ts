/**
 * Word-by-word recitation mode using Azure Speech Services for real-time feedback.
 * Compares streaming speech recognition against expected Quran words,
 * highlighting each word as it's correctly recited.
 */

import { useState, useRef, useCallback, useEffect } from 'react';
import { normalizeArabic } from '../utils/arabicNormalization';
import { levenshteinSimilarity } from '../utils/verseMatcher';
import { AzureSpeechClient } from '../api/azureSpeech';

export type WordState = 'upcoming' | 'current' | 'correct' | 'wrong' | 'amber' | 'revealed';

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
  /** Reveal all words in a verse (on verse click) */
  revealVerse: (verseKey: string) => void;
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
  const firstMatchDoneRef = useRef(false);

  const addLog = useCallback((msg: string) => {
    const ts = new Date().toLocaleTimeString('en-GB', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const entry = `${ts} ${msg}`;
    console.log(`[Hifz] ${msg}`);
    setLogs(prev => [...prev.slice(-50), entry]);
  }, []);

  // Check support (Azure key configured)
  // Always supported — token endpoint is built into the app
  const isSupported = true;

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
   * - Only the latest matched/mismatched word is colored (green/amber/red)
   * - All prior recited words revert to 'revealed' (default text color)
   * - Restart detection limited to current verse only
   */
  const processResult = useCallback((transcript: string, isFinal: boolean) => {
    const entries = wordEntriesRef.current;
    if (entries.length === 0) return;

    const normalized = normalizeArabic(transcript);
    if (!normalized || normalized === lastProcessedRef.current) return;

    addLog(`${isFinal ? '✓' : '…'} "${transcript}" → normalized: "${normalized}"`);

    // Split transcript into words
    const spokenWords = normalized.split(/\s+/).filter(w => w.length > 0);
    if (spokenWords.length === 0) return;

    // On first match: scan entire page to find where user is starting
    if (!firstMatchDoneRef.current && isFinal) {
      const firstSpoken = spokenWords[0];
      for (let i = 0; i < entries.length; i++) {
        const sim = levenshteinSimilarity(firstSpoken, entries[i].textNormalized);
        if (sim >= threshold) {
          if (i > 0) {
            addLog(`  🎯 Starting from position ${i} — revealing words [0..${i - 1}]`);
            for (let j = 0; j < i; j++) {
              updateWordState(entries[j].key, 'revealed');
            }
          }
          cursorRef.current = i;
          setCurrentWordKey(entries[i].key);
          updateWordState(entries[i].key, 'current');
          break;
        }
      }
      firstMatchDoneRef.current = true;
    }

    // Check if user is restarting — only within the current verse
    if (spokenWords.length >= 1 && cursorRef.current > 0 && firstMatchDoneRef.current) {
      const currentEntry = entries[cursorRef.current];
      const currentVerseKey = currentEntry?.verseKey;
      const firstSpoken = spokenWords[0];

      // Find the start of the current verse
      let verseStart = cursorRef.current;
      while (verseStart > 0 && entries[verseStart - 1].verseKey === currentVerseKey) {
        verseStart--;
      }

      // Only check restart within current verse
      for (let i = verseStart; i < cursorRef.current; i++) {
        const sim = levenshteinSimilarity(firstSpoken, entries[i].textNormalized);
        if (sim >= threshold) {
          addLog(`  ↩ Restart within verse at position ${i}`);
          // Reset from restart point onward to upcoming
          for (let j = i; j < entries.length; j++) {
            if (entries[j].verseKey === currentVerseKey) {
              updateWordState(entries[j].key, j === i ? 'current' : 'upcoming');
            } else {
              break;
            }
          }
          cursorRef.current = i;
          setCurrentWordKey(entries[i].key);
          break;
        }
      }
    }

    let matched = false;
    let cursor = cursorRef.current;
    if (cursor >= entries.length) return;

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

      // Try matching against next few words (user might skip one)
      let skipMatch = -1;
      let skipSim = 0;
      if (similarity < threshold && cursor + 1 < entries.length) {
        for (let ahead = 1; ahead <= 2 && cursor + ahead < entries.length; ahead++) {
          const aheadSim = levenshteinSimilarity(spoken, entries[cursor + ahead].textNormalized);
          if (aheadSim >= threshold) {
            skipMatch = cursor + ahead;
            skipSim = aheadSim;
            break;
          }
        }
      }

      addLog(`  "${spoken}" vs expected[${cursor}] "${expected.textNormalized}" → sim: ${(similarity * 100).toFixed(0)}%${combinedSim > 0 ? `, combined: ${(combinedSim * 100).toFixed(0)}%` : ''}${skipMatch >= 0 ? `, skip→[${skipMatch}]: ${(skipSim * 100).toFixed(0)}%` : ''}`);

      if (similarity >= threshold) {
        addLog(`  ✓ MATCH (${(similarity * 100).toFixed(0)}%)`);
        // Move previous colored word to revealed
        if (cursor > 0) updateWordState(entries[cursor - 1].key, 'revealed');
        updateWordState(expected.key, 'correct');
        cursor++;
        matched = true;
      } else if (combinedSim >= threshold && cursor + 1 < entries.length) {
        addLog(`  ✓ COMBINED MATCH (${(combinedSim * 100).toFixed(0)}%)`);
        if (cursor > 0) updateWordState(entries[cursor - 1].key, 'revealed');
        updateWordState(expected.key, 'revealed');
        updateWordState(entries[cursor + 1].key, 'correct');
        cursor += 2;
        matched = true;
      } else if (skipMatch >= 0) {
        addLog(`  ⏭ Skip: marking [${cursor}..${skipMatch - 1}] then matching [${skipMatch}]`);
        if (cursor > 0) updateWordState(entries[cursor - 1].key, 'revealed');
        for (let s = cursor; s < skipMatch; s++) {
          updateWordState(entries[s].key, 'wrong');
        }
        updateWordState(entries[skipMatch].key, 'correct');
        cursor = skipMatch + 1;
        matched = true;
      } else if (isFinal) {
        if (cursor > 0) updateWordState(entries[cursor - 1].key, 'revealed');
        if (similarity >= 0.4) {
          addLog(`  ⚠ PARTIAL (${(similarity * 100).toFixed(0)}%) — amber`);
          updateWordState(expected.key, 'amber');
        } else {
          addLog(`  ✗ WRONG (${(similarity * 100).toFixed(0)}%) — red`);
          updateWordState(expected.key, 'wrong');
        }
        cursor++;
        matched = true;
      }

      // Update current word pointer
      if (matched && cursor < entries.length) {
        setCurrentWordKey(entries[cursor].key);
        updateWordState(entries[cursor].key, 'current');
      }
    }

    if (matched) {
      cursorRef.current = cursor;
      lastProcessedRef.current = normalized;

      if (cursor >= entries.length) {
        // Mark last word as revealed too
        updateWordState(entries[cursor - 1].key, 'revealed');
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

  /** Reveal all words in a verse (e.g., when user clicks a verse) */
  const revealVerse = useCallback((verseKey: string) => {
    const entries = wordEntriesRef.current;
    let advanced = false;
    for (let i = 0; i < entries.length; i++) {
      if (entries[i].verseKey === verseKey) {
        updateWordState(entries[i].key, 'revealed');
        // Advance cursor past this verse
        if (i >= cursorRef.current) {
          advanced = true;
        }
      }
    }
    if (advanced) {
      // Set cursor to start of next verse
      const lastOfVerse = entries.findIndex((e, idx) => idx > cursorRef.current && e.verseKey !== verseKey);
      if (lastOfVerse >= 0) {
        cursorRef.current = lastOfVerse;
        setCurrentWordKey(entries[lastOfVerse].key);
        updateWordState(entries[lastOfVerse].key, 'current');
      } else {
        cursorRef.current = entries.length;
      }
    }
    addLog(`👁 Revealed verse ${verseKey}`);
  }, [updateWordState, addLog]);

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
    firstMatchDoneRef.current = false;
    const initialStates = new Map<string, WordState>();
    entries.forEach((e, i) => {
      initialStates.set(e.key, i === 0 ? 'current' : 'upcoming');
    });
    setWordStates(initialStates);
    setCurrentWordKey(entries[0].key);
    setStatusMessage('Connecting…');

    addLog(`Starting — ${entries.length} words on page`);
    addLog(`First expected: "${entries[0].textNormalized}" (${entries[0].key})`);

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
          setStatusMessage('Disconnected');
          activeRef.current = false;
          setActive(false);
        }
      },
    });
  }, [processResult, stop, addLog, resetSilenceTimer, clearSilenceTimer]);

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
    revealVerse,
    isSupported,
    logs,
  };
}
