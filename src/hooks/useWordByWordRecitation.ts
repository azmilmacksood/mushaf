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
  const lastInterimCountRef = useRef(0); // words already processed from current interim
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
   * Process speech result and match against expected words.
   * 
   * Logic:
   * 1. On first recognition, wait for a segment (2+ words) and scan the entire
   *    page to find where the user started. Anchor cursor there.
   * 2. After anchoring, match ONLY the next immediate word (karaoke style).
   *    No jumping ahead. If the word doesn't match, mark it amber/red.
   * 3. Allow restart within the current verse only (user re-recites from earlier).
   * 4. Only the last matched word keeps its color; prior words → 'revealed'.
   */
  const processResult = useCallback((transcript: string, isFinal: boolean) => {
    const entries = wordEntriesRef.current;
    if (entries.length === 0) return;

    const normalized = normalizeArabic(transcript);
    if (!normalized) return;
    // Skip exact duplicates for final results; allow interim growth
    if (isFinal && normalized === lastProcessedRef.current) return;

    addLog(`${isFinal ? '✓' : '…'} "${transcript}" → "${normalized}"`);

    const spokenWords = normalized.split(/\s+/).filter(w => w.length > 0);
    if (spokenWords.length === 0) return;

    // ── Phase 1: Initial anchoring (scan page for starting position) ──
    if (!firstMatchDoneRef.current) {
      // Try to anchor with available words — even a single interim word works
      // Check current word or current+next for a match
      let bestPos = -1;

      if (spokenWords.length >= 2) {
        // 2-word segment match for more reliable anchoring
        for (let i = 0; i <= entries.length - 2; i++) {
          const sim1 = levenshteinSimilarity(spokenWords[0], entries[i].textNormalized);
          const sim2 = levenshteinSimilarity(spokenWords[1], entries[i + 1].textNormalized);
          if (sim1 >= threshold && sim2 >= threshold) {
            bestPos = i;
            break;
          }
        }
      }

      // Fallback: single word match (use slightly higher threshold for safety)
      if (bestPos < 0) {
        for (let i = 0; i < entries.length; i++) {
          const sim = levenshteinSimilarity(spokenWords[0], entries[i].textNormalized);
          if (sim >= 0.80) {
            bestPos = i;
            break;
          }
        }
      }

      if (bestPos < 0) return; // Wait for more speech

      // Anchor: reveal everything before, set cursor
      if (bestPos > 0) {
        addLog(`  🎯 Anchored at position ${bestPos} — revealing [0..${bestPos - 1}]`);
        for (let j = 0; j < bestPos; j++) {
          updateWordState(entries[j].key, 'revealed');
        }
      } else {
        addLog(`  🎯 Anchored at start of page`);
      }
      cursorRef.current = bestPos;
      firstMatchDoneRef.current = true;

      // Now process the spoken words from the anchor point
      let cursor = bestPos;
      for (const spoken of spokenWords) {
        if (cursor >= entries.length) break;
        const sim = levenshteinSimilarity(spoken, entries[cursor].textNormalized);
        if (sim >= threshold) {
          if (cursor > 0) updateWordState(entries[cursor - 1].key, 'revealed');
          updateWordState(entries[cursor].key, 'correct');
          cursor++;
        } else {
          // Partial/wrong on initial anchor pass
          if (cursor > 0) updateWordState(entries[cursor - 1].key, 'revealed');
          if (sim >= 0.5) {
            updateWordState(entries[cursor].key, 'amber');
          } else {
            updateWordState(entries[cursor].key, 'wrong');
          }
          cursor++;
        }
      }

      cursorRef.current = cursor;
      lastProcessedRef.current = normalized;
      if (cursor < entries.length) {
        setCurrentWordKey(entries[cursor].key);
        updateWordState(entries[cursor].key, 'current');
      } else {
        updateWordState(entries[cursor - 1].key, 'revealed');
        addLog('🎉 Page complete!');
        setStatusMessage('✓ Page complete!');
        onPageComplete?.();
      }
      return;
    }

    // ── Phase 2: Karaoke mode (match only next word) ──
    let cursor = cursorRef.current;
    if (cursor >= entries.length) return;

    // Check for verse restart: user repeating from earlier in the same verse
    // Only check on interim results (finals re-confirm interim matches and would false-trigger)
    // Only trigger if cursor is well into the verse (at least 3 words past verse start)
    if (!isFinal && spokenWords.length >= 2 && cursor > 0) {
      const currentEntry = entries[cursor];
      const currentVerseKey = currentEntry?.verseKey;

      // Find the start of the current verse
      let verseStart = cursor;
      while (verseStart > 0 && entries[verseStart - 1].verseKey === currentVerseKey) {
        verseStart--;
      }

      // Only detect restart if we're at least 3 words into the verse
      if (verseStart + 3 <= cursor) {
        const sim1 = levenshteinSimilarity(spokenWords[0], entries[verseStart].textNormalized);
        const sim2 = spokenWords.length > 1 && verseStart + 1 < entries.length
          ? levenshteinSimilarity(spokenWords[1], entries[verseStart + 1].textNormalized)
          : 0;

        if (sim1 >= threshold && sim2 >= threshold) {
          addLog(`  ↩ Verse restart detected at position ${verseStart}`);
          // Reset from restart point onward to upcoming
          for (let j = verseStart; j < entries.length; j++) {
            if (entries[j].verseKey === currentVerseKey) {
              updateWordState(entries[j].key, 'upcoming');
            } else {
              break;
            }
          }
          cursor = verseStart;
          cursorRef.current = cursor;
          updateWordState(entries[cursor].key, 'current');
        }
      }
    }

    // Match spoken words strictly against the next expected word only
    // For interim results: only check the last 2 words (newest speech)
    // For final results: only check words we haven't matched yet
    //   The cursor tracks our position; skip spoken words that correspond to already-matched entries
    let matched = false;
    let wordsToProcess: string[];
    
    if (isFinal) {
      // Final result contains all words from this utterance segment.
      // We only need words beyond what interims already matched.
      // Use the last few words (same as interim) to avoid re-processing
      const newWordsCount = Math.max(2, spokenWords.length - lastInterimCountRef.current);
      wordsToProcess = spokenWords.slice(-newWordsCount);
      lastInterimCountRef.current = 0;
    } else {
      // Interim: only check the last 2 words (the frontier of new speech)
      wordsToProcess = spokenWords.slice(-2);
      lastInterimCountRef.current = spokenWords.length;
    }

    for (const spoken of wordsToProcess) {
      if (cursor >= entries.length) break;

      const expected = entries[cursor];
      const similarity = levenshteinSimilarity(spoken, expected.textNormalized);

      // Also check next word (current+1) to handle slight timing misalignment
      let nextSim = 0;
      if (cursor + 1 < entries.length && entries[cursor + 1].verseKey === expected.verseKey) {
        nextSim = levenshteinSimilarity(spoken, entries[cursor + 1].textNormalized);
      }

      // Combined match: spoken word merges current + next (e.g., particle merging)
      let combinedSim = 0;
      if (cursor + 1 < entries.length && entries[cursor + 1].verseKey === expected.verseKey) {
        const combined = expected.textNormalized + entries[cursor + 1].textNormalized;
        combinedSim = levenshteinSimilarity(spoken, combined);
      }

      addLog(`  "${spoken}" vs [${cursor}] "${expected.textNormalized}" → ${(similarity * 100).toFixed(0)}%${nextSim > 0 ? ` next:${(nextSim * 100).toFixed(0)}%` : ''}${combinedSim > 0 ? ` combined:${(combinedSim * 100).toFixed(0)}%` : ''}`);

      if (similarity >= threshold) {
        addLog(`  ✓ MATCH`);
        if (cursor > 0) updateWordState(entries[cursor - 1].key, 'revealed');
        updateWordState(expected.key, 'correct');
        cursor++;
        matched = true;
      } else if (nextSim >= threshold && cursor + 1 < entries.length) {
        // Spoken matches the next word — mark current as amber and advance
        addLog(`  ✓ NEXT WORD MATCH — current marked amber`);
        if (cursor > 0) updateWordState(entries[cursor - 1].key, 'revealed');
        updateWordState(expected.key, 'amber');
        updateWordState(entries[cursor + 1].key, 'correct');
        cursor += 2;
        matched = true;
      } else if (combinedSim >= threshold && cursor + 1 < entries.length) {
        addLog(`  ✓ COMBINED MATCH`);
        if (cursor > 0) updateWordState(entries[cursor - 1].key, 'revealed');
        updateWordState(expected.key, 'revealed');
        updateWordState(entries[cursor + 1].key, 'correct');
        cursor += 2;
        matched = true;
      } else if (isFinal && similarity >= 0.5) {
        addLog(`  ⚠ PARTIAL (${(similarity * 100).toFixed(0)}%) — amber`);
        if (cursor > 0) updateWordState(entries[cursor - 1].key, 'revealed');
        updateWordState(expected.key, 'amber');
        cursor++;
        matched = true;
      } else if (isFinal) {
        // Can't match — blink the word to indicate user should retry
        addLog(`  ⚠ stuck — blinking word`);
        updateWordState(expected.key, 'stuck');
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
    lastInterimCountRef.current = 0;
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
