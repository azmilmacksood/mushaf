/**
 * Word-by-word recitation mode using Azure Speech Services for real-time feedback.
 * Compares streaming speech recognition against expected Quran words,
 * highlighting each word as it's correctly recited.
 */

import { useState, useRef, useCallback, useEffect } from 'react';
import { normalizeArabic } from '../utils/arabicNormalization';
import { levenshteinSimilarity } from '../utils/verseMatcher';
import { AzureSpeechClient } from '../api/azureSpeech';

export type WordState = 'upcoming' | 'current' | 'correct' | 'wrong' | 'amber' | 'revealed' | 'stuck';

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
const DEFAULT_THRESHOLD = 0.70;

/**
 * Dynamic threshold based on word length.
 * Short Arabic words need stricter matching to avoid false positives.
 */
function getThreshold(word: string, baseThreshold: number): number {
  const len = word.length;
  if (len <= 2) return 0.99; // 1-2 char words: require near-exact match
  if (len === 3) return Math.max(baseThreshold, 0.80); // 3 chars: stricter
  if (len >= 7) return Math.min(baseThreshold, 0.65); // long words: more lenient
  return baseThreshold; // 4-6 chars: use default
}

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
  const stuckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastMatchTimeRef = useRef(0);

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
   * Process speech result using sliding-window alignment.
   * 
   * Instead of only checking the last 2 words or re-processing everything,
   * we align the spoken words against a window around the cursor position.
   * This handles Azure interim revisions, fast recitation, and particle merging.
   */
  const processResult = useCallback((transcript: string, isFinal: boolean) => {
    const entries = wordEntriesRef.current;
    if (entries.length === 0) return;

    const normalized = normalizeArabic(transcript);
    if (!normalized) return;
    // Skip exact duplicates for final results
    if (isFinal && normalized === lastProcessedRef.current) return;

    const spokenWords = normalized.split(/\s+/).filter(w => w.length > 0);
    if (spokenWords.length === 0) return;

    // ── Phase 1: Initial anchoring ──
    if (!firstMatchDoneRef.current) {
      let bestPos = -1;

      // Prefer multi-word anchoring for reliability
      if (spokenWords.length >= 3) {
        for (let i = 0; i <= entries.length - 3; i++) {
          const s1 = levenshteinSimilarity(spokenWords[0], entries[i].textNormalized);
          const s2 = levenshteinSimilarity(spokenWords[1], entries[i + 1].textNormalized);
          const s3 = levenshteinSimilarity(spokenWords[2], entries[i + 2].textNormalized);
          if (s1 >= getThreshold(entries[i].textNormalized, threshold) &&
              s2 >= getThreshold(entries[i + 1].textNormalized, threshold) &&
              s3 >= getThreshold(entries[i + 2].textNormalized, threshold)) {
            bestPos = i;
            break;
          }
        }
      }

      // Fallback: 2-word match
      if (bestPos < 0 && spokenWords.length >= 2) {
        for (let i = 0; i <= entries.length - 2; i++) {
          const s1 = levenshteinSimilarity(spokenWords[0], entries[i].textNormalized);
          const s2 = levenshteinSimilarity(spokenWords[1], entries[i + 1].textNormalized);
          if (s1 >= getThreshold(entries[i].textNormalized, threshold) &&
              s2 >= getThreshold(entries[i + 1].textNormalized, threshold)) {
            bestPos = i;
            break;
          }
        }
      }

      // Last resort: single long word (length >= 5 chars for safety)
      if (bestPos < 0 && spokenWords[0].length >= 5) {
        for (let i = 0; i < entries.length; i++) {
          if (entries[i].textNormalized.length >= 5) {
            const sim = levenshteinSimilarity(spokenWords[0], entries[i].textNormalized);
            if (sim >= 0.80) {
              bestPos = i;
              break;
            }
          }
        }
      }

      if (bestPos < 0) return; // Wait for more speech

      // Anchor: reveal everything before, set cursor
      addLog(`  🎯 Anchored at position ${bestPos}`);
      const batch = new Map<string, WordState>();
      for (let j = 0; j < bestPos; j++) {
        batch.set(entries[j].key, 'revealed');
      }

      // Process spoken words from anchor
      let cursor = bestPos;
      for (const spoken of spokenWords) {
        if (cursor >= entries.length) break;
        const expected = entries[cursor];
        const dynThreshold = getThreshold(expected.textNormalized, threshold);
        const sim = levenshteinSimilarity(spoken, expected.textNormalized);
        if (sim >= dynThreshold) {
          if (cursor > bestPos) batch.set(entries[cursor - 1].key, 'revealed');
          batch.set(expected.key, 'correct');
          cursor++;
        } else if (sim >= 0.5) {
          if (cursor > bestPos) batch.set(entries[cursor - 1].key, 'revealed');
          batch.set(expected.key, 'amber');
          cursor++;
        }
        // If below 0.5, skip this spoken word (might be noise)
      }

      // Apply batch state update
      setWordStates(prev => {
        const next = new Map(prev);
        batch.forEach((state, key) => next.set(key, state));
        if (cursor < entries.length) next.set(entries[cursor].key, 'current');
        return next;
      });

      cursorRef.current = cursor;
      firstMatchDoneRef.current = true;
      lastProcessedRef.current = normalized;
      lastMatchTimeRef.current = Date.now();
      if (cursor < entries.length) {
        setCurrentWordKey(entries[cursor].key);
      } else {
        addLog('🎉 Page complete!');
        setStatusMessage('✓ Page complete!');
        onPageComplete?.();
      }
      return;
    }

    // ── Phase 2: Sliding window alignment ──
    let cursor = cursorRef.current;
    if (cursor >= entries.length) return;

    // Verse restart detection (interim only, must be well into verse)
    if (!isFinal && spokenWords.length >= 2 && cursor > 0) {
      const currentVerseKey = entries[cursor]?.verseKey;
      let verseStart = cursor;
      while (verseStart > 0 && entries[verseStart - 1].verseKey === currentVerseKey) {
        verseStart--;
      }

      if (verseStart + 3 <= cursor) {
        const s1 = levenshteinSimilarity(spokenWords[0], entries[verseStart].textNormalized);
        const s2 = levenshteinSimilarity(spokenWords[1], entries[verseStart + 1].textNormalized);
        if (s1 >= getThreshold(entries[verseStart].textNormalized, threshold) &&
            s2 >= getThreshold(entries[verseStart + 1].textNormalized, threshold)) {
          addLog(`  ↩ Verse restart at ${verseStart}`);
          setWordStates(prev => {
            const next = new Map(prev);
            for (let j = verseStart; j < entries.length; j++) {
              if (entries[j].verseKey === currentVerseKey) {
                next.set(entries[j].key, 'upcoming');
              } else break;
            }
            next.set(entries[verseStart].key, 'current');
            return next;
          });
          cursor = verseStart;
          cursorRef.current = cursor;
          setCurrentWordKey(entries[cursor].key);
          lastMatchTimeRef.current = Date.now();
          return;
        }
      }
    }

    // Sliding window: align spoken words against expected[cursor..cursor+windowSize]
    // Use the last N spoken words (the freshest recognition frontier)
    const spokenWindow = spokenWords.slice(-6); // last 6 spoken words
    const windowSize = Math.min(8, entries.length - cursor); // look ahead up to 8 expected words
    
    let matched = false;
    const batch = new Map<string, WordState>();

    // Try to find monotonic alignment between spoken window and expected window
    // Simple greedy: for each spoken word, check expected[cursor], expected[cursor+1], combined
    for (const spoken of spokenWindow) {
      if (cursor >= entries.length) break;

      const expected = entries[cursor];
      const dynThreshold = getThreshold(expected.textNormalized, threshold);
      const similarity = levenshteinSimilarity(spoken, expected.textNormalized);

      // Check next word (for timing misalignment, max 1 skip within same verse)
      let nextSim = 0;
      if (cursor + 1 < entries.length && entries[cursor + 1].verseKey === expected.verseKey) {
        nextSim = levenshteinSimilarity(spoken, entries[cursor + 1].textNormalized);
      }

      // Combined match: spoken = current + next merged (particle merging like بسم+الله)
      let combinedSim = 0;
      if (cursor + 1 < entries.length && entries[cursor + 1].verseKey === expected.verseKey) {
        const combined = expected.textNormalized + entries[cursor + 1].textNormalized;
        combinedSim = levenshteinSimilarity(spoken, combined);
      }

      if (similarity >= dynThreshold) {
        if (cursor > 0) batch.set(entries[cursor - 1].key, 'revealed');
        batch.set(expected.key, 'correct');
        cursor++;
        matched = true;
      } else if (nextSim >= getThreshold(entries[cursor + 1]?.textNormalized || '', threshold) && cursor + 1 < entries.length) {
        // Skip current (mark amber), match next
        if (cursor > 0) batch.set(entries[cursor - 1].key, 'revealed');
        batch.set(expected.key, 'amber');
        batch.set(entries[cursor + 1].key, 'correct');
        cursor += 2;
        matched = true;
      } else if (combinedSim >= dynThreshold && cursor + 1 < entries.length) {
        if (cursor > 0) batch.set(entries[cursor - 1].key, 'revealed');
        batch.set(expected.key, 'revealed');
        batch.set(entries[cursor + 1].key, 'correct');
        cursor += 2;
        matched = true;
      } else if (isFinal && similarity >= 0.50) {
        // Partial match on final — accept as amber
        if (cursor > 0) batch.set(entries[cursor - 1].key, 'revealed');
        batch.set(expected.key, 'amber');
        cursor++;
        matched = true;
      }
      // If no match, don't advance — try next spoken word against same expected position
    }

    // Apply batch updates
    if (matched) {
      if (cursor < entries.length) {
        batch.set(entries[cursor].key, 'current');
      }
      setWordStates(prev => {
        const next = new Map(prev);
        batch.forEach((state, key) => next.set(key, state));
        return next;
      });
      cursorRef.current = cursor;
      lastProcessedRef.current = normalized;
      lastMatchTimeRef.current = Date.now();

      // Clear stuck timer on successful match
      if (stuckTimerRef.current) {
        clearTimeout(stuckTimerRef.current);
        stuckTimerRef.current = null;
      }

      if (cursor < entries.length) {
        setCurrentWordKey(entries[cursor].key);
      } else {
        setWordStates(prev => {
          const next = new Map(prev);
          next.set(entries[cursor - 1].key, 'revealed');
          return next;
        });
        addLog('🎉 Page complete!');
        setStatusMessage('✓ Page complete!');
        onPageComplete?.();
      }
    } else if (isFinal && !stuckTimerRef.current) {
      // No match on final result — start stuck timer (minimum 800ms visible blink)
      const stuckKey = entries[cursor]?.key;
      if (stuckKey) {
        updateWordState(stuckKey, 'stuck');
        addLog(`  ⚠ stuck — blinking word [${cursor}]`);
        stuckTimerRef.current = setTimeout(() => {
          stuckTimerRef.current = null;
          // Keep stuck visible until next match clears it
        }, 800);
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
    if (stuckTimerRef.current) {
      clearTimeout(stuckTimerRef.current);
      stuckTimerRef.current = null;
    }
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
        addLog('⏱ No speech detected for 30s — auto-stopping');
        stop();
      }
    }, 30000);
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
    lastMatchTimeRef.current = 0;
    firstMatchDoneRef.current = false;
    if (stuckTimerRef.current) {
      clearTimeout(stuckTimerRef.current);
      stuckTimerRef.current = null;
    }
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
        processResult(text, false);
      },
      onRecognized: (text) => {
        if (!activeRef.current) return;
        resetSilenceTimer();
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
          setStatusMessage('Disconnected — tap Recite to restart');
          activeRef.current = false;
          setActive(false);
          clientRef.current = null;
        }
      },
    });
  }, [processResult, stop, addLog, resetSilenceTimer, clearSilenceTimer]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      activeRef.current = false;
      clearSilenceTimer();
      if (stuckTimerRef.current) {
        clearTimeout(stuckTimerRef.current);
        stuckTimerRef.current = null;
      }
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
