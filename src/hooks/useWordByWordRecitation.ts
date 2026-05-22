/**
 * Word-by-word recitation mode using Azure Speech Services for real-time feedback.
 * 
 * Architecture:
 * - Tentative cursor (interim): advances on interim matches for real-time UI
 * - Confirmed cursor (final): only advances on final results (committed state)
 * - Serialized processing: sequence numbers discard stale callbacks
 * - Sliding window alignment: matches spoken words against expected word window
 * - Dynamic thresholds: adjusted per word length for Arabic
 * - Phonetic equivalence: handles common Azure STT substitutions
 */

import { useState, useRef, useCallback, useEffect } from 'react';
import { normalizeArabic } from '../utils/arabicNormalization';
import { levenshteinSimilarity } from '../utils/verseMatcher';
import { AzureSpeechClient, type SpeechResult } from '../api/azureSpeech';

export type WordState = 'upcoming' | 'current' | 'correct' | 'wrong' | 'amber' | 'revealed' | 'stuck';

export interface WordByWordState {
  active: boolean;
  wordStates: Map<string, WordState>;
  currentWordKey: string | null;
  statusMessage: string;
  logs: string[];
  start: () => void;
  stop: () => void;
  revealVerse: (verseKey: string) => void;
  isSupported: boolean;
}

interface WordEntry {
  key: string;         // "verseKey:position"
  verseKey: string;
  position: number;
  textNormalized: string;
}

interface UseWordByWordOptions {
  words: Array<{ verseKey: string; position: number; textUthmani: string }>;
  onPageComplete?: () => void;
  threshold?: number;
}

// ─── Constants ───────────────────────────────────────────────────────────────

const DEFAULT_THRESHOLD = 0.70;
const STUCK_MIN_DURATION_MS = 800;
const SILENCE_AUTO_STOP_MS = 30000;

// ─── Phonetic Equivalence Table ──────────────────────────────────────────────
// Common substitutions Azure ar-SA STT makes vs Uthmani Quran text.
// Maps normalized STT output → possible Quran equivalents for matching.
const PHONETIC_EQUIVALENTS: Record<string, string[]> = {
  'ذلك': ['ذالك'],
  'ذالك': ['ذلك'],
  'هذا': ['هاذا'],
  'هاذا': ['هذا'],
  'هؤلاء': ['هاءلاء'],
  'الذين': ['الذين'],
  'لكن': ['لاكن'],
  'لاكن': ['لكن'],
  'اولئك': ['اولايك', 'اولاءك'],
  'الرحمن': ['الرحمان'],
  'الرحمان': ['الرحمن'],
  'ابراهيم': ['ابراهيم', 'ابرهيم'],
  'اسماعيل': ['اسمعيل', 'اسماعيل'],
  'داود': ['داوود'],
  'طاوس': ['طاووس'],
};

// ─── Dynamic Threshold ───────────────────────────────────────────────────────

function getThreshold(word: string, baseThreshold: number): number {
  const len = word.length;
  if (len <= 2) return 0.99;
  if (len === 3) return Math.max(baseThreshold, 0.80);
  if (len >= 7) return Math.min(baseThreshold, 0.65);
  return baseThreshold;
}

// ─── Similarity with Phonetic Equivalence ────────────────────────────────────

function computeSimilarity(spoken: string, expected: string): number {
  const baseSim = levenshteinSimilarity(spoken, expected);
  
  // Check phonetic equivalents for higher match
  const spokenEquivs = PHONETIC_EQUIVALENTS[spoken] || [];
  const expectedEquivs = PHONETIC_EQUIVALENTS[expected] || [];
  
  let bestSim = baseSim;
  for (const equiv of spokenEquivs) {
    bestSim = Math.max(bestSim, levenshteinSimilarity(equiv, expected));
  }
  for (const equiv of expectedEquivs) {
    bestSim = Math.max(bestSim, levenshteinSimilarity(spoken, equiv));
  }
  
  return bestSim;
}

// ─── Key Helper ──────────────────────────────────────────────────────────────

export function getWordStateKey(verseKey: string, position: number): string {
  return `${verseKey}:${position}`;
}

// ─── Main Hook ───────────────────────────────────────────────────────────────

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

  // ─── Refs ────────────────────────────────────────────────────────────────
  const confirmedCursorRef = useRef(0);  // committed position (only finals advance)
  const tentativeCursorRef = useRef(0);  // display position (interims can advance)
  const wordEntriesRef = useRef<WordEntry[]>([]);
  const clientRef = useRef<AzureSpeechClient | null>(null);
  const activeRef = useRef(false);
  const lastSequenceRef = useRef(0);     // serialization: discard stale results
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firstMatchDoneRef = useRef(false);
  const stuckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const processingRef = useRef(false);   // serialization lock

  const addLog = useCallback((msg: string) => {
    const ts = new Date().toLocaleTimeString('en-GB', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    console.log(`[Hifz] ${msg}`);
    setLogs(prev => [...prev.slice(-100), `${ts} ${msg}`]);
  }, []);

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

  // ─── Core Matching ───────────────────────────────────────────────────────

  /**
   * Align spoken words against expected words starting at cursor.
   * Returns new cursor position and a batch of state changes.
   */
  const alignWindow = useCallback((
    spokenWords: string[],
    entries: WordEntry[],
    startCursor: number,
    isFinal: boolean,
  ): { newCursor: number; batch: Map<string, WordState>; matched: boolean } => {
    const batch = new Map<string, WordState>();
    let cursor = startCursor;
    let matched = false;

    for (const spoken of spokenWords) {
      if (cursor >= entries.length) break;

      const expected = entries[cursor];
      const dynThreshold = getThreshold(expected.textNormalized, threshold);
      const similarity = computeSimilarity(spoken, expected.textNormalized);

      // Check next word (timing misalignment, within same verse)
      let nextSim = 0;
      if (cursor + 1 < entries.length && entries[cursor + 1].verseKey === expected.verseKey) {
        nextSim = computeSimilarity(spoken, entries[cursor + 1].textNormalized);
      }

      // Combined: spoken = current + next merged (particle merging)
      let combinedSim = 0;
      if (cursor + 1 < entries.length && entries[cursor + 1].verseKey === expected.verseKey) {
        const combined = expected.textNormalized + entries[cursor + 1].textNormalized;
        combinedSim = computeSimilarity(spoken, combined);
      }

      if (similarity >= dynThreshold) {
        if (cursor > 0) batch.set(entries[cursor - 1].key, 'revealed');
        batch.set(expected.key, 'correct');
        cursor++;
        matched = true;
      } else if (nextSim >= getThreshold(entries[cursor + 1]?.textNormalized || '', threshold) && cursor + 1 < entries.length) {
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
        if (cursor > 0) batch.set(entries[cursor - 1].key, 'revealed');
        batch.set(expected.key, 'amber');
        cursor++;
        matched = true;
      }
      // No match: don't advance cursor, try next spoken word
    }

    return { newCursor: cursor, batch, matched };
  }, [threshold]);

  // ─── Process Speech Result ───────────────────────────────────────────────

  const processResult = useCallback((result: SpeechResult) => {
    const entries = wordEntriesRef.current;
    if (entries.length === 0) return;

    // Serialization: discard results that arrive out of order
    if (result.sequenceNumber <= lastSequenceRef.current) return;
    lastSequenceRef.current = result.sequenceNumber;

    // Prevent concurrent processing
    if (processingRef.current) return;
    processingRef.current = true;

    try {
      const { text, isFinal } = result;
      const normalized = normalizeArabic(text);
      if (!normalized) return;

      const spokenWords = normalized.split(/\s+/).filter(w => w.length > 0);
      if (spokenWords.length === 0) return;

      // Only log finals (interims logged only on match/stuck to reduce noise)
      if (isFinal) addLog(`✓ [${spokenWords.length}w] "${text}"`);

      // ── Phase 1: Initial anchoring ──
      if (!firstMatchDoneRef.current) {
        let bestPos = -1;

        // 3-word anchor (most reliable)
        if (spokenWords.length >= 3) {
          for (let i = 0; i <= entries.length - 3; i++) {
            const s1 = computeSimilarity(spokenWords[0], entries[i].textNormalized);
            const s2 = computeSimilarity(spokenWords[1], entries[i + 1].textNormalized);
            const s3 = computeSimilarity(spokenWords[2], entries[i + 2].textNormalized);
            if (s1 >= getThreshold(entries[i].textNormalized, threshold) &&
                s2 >= getThreshold(entries[i + 1].textNormalized, threshold) &&
                s3 >= getThreshold(entries[i + 2].textNormalized, threshold)) {
              bestPos = i;
              break;
            }
          }
        }

        // 2-word fallback
        if (bestPos < 0 && spokenWords.length >= 2) {
          for (let i = 0; i <= entries.length - 2; i++) {
            const s1 = computeSimilarity(spokenWords[0], entries[i].textNormalized);
            const s2 = computeSimilarity(spokenWords[1], entries[i + 1].textNormalized);
            if (s1 >= getThreshold(entries[i].textNormalized, threshold) &&
                s2 >= getThreshold(entries[i + 1].textNormalized, threshold)) {
              bestPos = i;
              break;
            }
          }
        }

        // Single long word (5+ chars)
        if (bestPos < 0 && spokenWords[0].length >= 5) {
          for (let i = 0; i < entries.length; i++) {
            if (entries[i].textNormalized.length >= 5) {
              const sim = computeSimilarity(spokenWords[0], entries[i].textNormalized);
              if (sim >= 0.80) {
                bestPos = i;
                break;
              }
            }
          }
        }

        if (bestPos < 0) return;

        addLog(`  🎯 Anchored at position ${bestPos}`);
        const { newCursor, batch } = alignWindow(spokenWords, entries, bestPos, isFinal);

        // Reveal everything before anchor
        for (let j = 0; j < bestPos; j++) {
          batch.set(entries[j].key, 'revealed');
        }
        if (newCursor < entries.length) {
          batch.set(entries[newCursor].key, 'current');
        }

        setWordStates(prev => {
          const next = new Map(prev);
          batch.forEach((state, key) => next.set(key, state));
          return next;
        });

        confirmedCursorRef.current = isFinal ? newCursor : bestPos;
        tentativeCursorRef.current = newCursor;
        firstMatchDoneRef.current = true;

        if (newCursor < entries.length) {
          setCurrentWordKey(entries[newCursor].key);
        } else {
          addLog('🎉 Page complete!');
          setStatusMessage('✓ Page complete!');
          onPageComplete?.();
        }
        return;
      }

      // ── Phase 2: Sliding window alignment ──
      // Use the furthest cursor position as base (tentative may be ahead of confirmed)
      const baseCursor = Math.max(confirmedCursorRef.current, tentativeCursorRef.current);
      if (baseCursor >= entries.length) return;

      // Verse restart detection (interim only, 3+ words into verse)
      // Only trigger if spoken words match verse start but NOT the current position
      // (interim results always contain words from utterance start — don't false-trigger)
      if (!isFinal && spokenWords.length >= 2 && baseCursor > 0) {
        const currentVerseKey = entries[baseCursor]?.verseKey;
        let verseStart = baseCursor;
        while (verseStart > 0 && entries[verseStart - 1].verseKey === currentVerseKey) {
          verseStart--;
        }

        if (verseStart + 3 <= baseCursor) {
          // Check if last spoken words match verse start (user is restarting)
          const lastTwo = spokenWords.slice(-2);
          const s1 = computeSimilarity(lastTwo[0], entries[verseStart].textNormalized);
          const s2 = computeSimilarity(lastTwo[1], entries[verseStart + 1].textNormalized);
          // Also check if those same words match the current position (normal progress)
          const curSim = computeSimilarity(lastTwo[0], entries[baseCursor].textNormalized);
          
          if (s1 >= getThreshold(entries[verseStart].textNormalized, threshold) &&
              s2 >= getThreshold(entries[verseStart + 1].textNormalized, threshold) &&
              curSim < getThreshold(entries[baseCursor].textNormalized, threshold)) {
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
            confirmedCursorRef.current = verseStart;
            tentativeCursorRef.current = verseStart;
            setCurrentWordKey(entries[verseStart].key);
            return;
          }
        }
      }

      // Align the spoken window (last 6 words) against expected
      const spokenWindow = spokenWords.slice(-6);
      const { newCursor, batch, matched } = alignWindow(spokenWindow, entries, baseCursor, isFinal);

      if (matched) {
        if (newCursor < entries.length) {
          batch.set(entries[newCursor].key, 'current');
        }
        setWordStates(prev => {
          const next = new Map(prev);
          batch.forEach((state, key) => next.set(key, state));
          return next;
        });

        // Finals commit; interims are tentative
        if (isFinal) {
          confirmedCursorRef.current = newCursor;
        }
        tentativeCursorRef.current = newCursor;

        // Clear stuck
        if (stuckTimerRef.current) {
          clearTimeout(stuckTimerRef.current);
          stuckTimerRef.current = null;
        }

        if (newCursor < entries.length) {
          setCurrentWordKey(entries[newCursor].key);
        } else {
          setWordStates(prev => {
            const next = new Map(prev);
            next.set(entries[newCursor - 1].key, 'revealed');
            return next;
          });
          addLog('🎉 Page complete!');
          setStatusMessage('✓ Page complete!');
          onPageComplete?.();
        }
      } else if (isFinal && !stuckTimerRef.current) {
        // Stuck: no match on final
        const stuckKey = entries[baseCursor]?.key;
        if (stuckKey) {
          setWordStates(prev => {
            const next = new Map(prev);
            next.set(stuckKey, 'stuck');
            return next;
          });
          addLog(`  ⚠ stuck — blinking word [${baseCursor}]`);
          stuckTimerRef.current = setTimeout(() => {
            stuckTimerRef.current = null;
          }, STUCK_MIN_DURATION_MS);
        }
      }
    } finally {
      processingRef.current = false;
    }
  }, [threshold, alignWindow, onPageComplete, addLog]);

  // ─── Timer Management ────────────────────────────────────────────────────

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

  const resetSilenceTimer = useCallback(() => {
    clearSilenceTimer();
    silenceTimerRef.current = setTimeout(() => {
      if (activeRef.current) {
        addLog('⏱ No speech detected for 30s — auto-stopping');
        stop();
      }
    }, SILENCE_AUTO_STOP_MS);
  }, [clearSilenceTimer, addLog, stop]);

  // ─── Reveal Verse ────────────────────────────────────────────────────────

  const revealVerse = useCallback((verseKey: string) => {
    const entries = wordEntriesRef.current;
    const batch = new Map<string, WordState>();
    let newCursor = confirmedCursorRef.current;

    for (let i = 0; i < entries.length; i++) {
      if (entries[i].verseKey === verseKey) {
        batch.set(entries[i].key, 'revealed');
        if (i >= newCursor) {
          newCursor = i + 1;
        }
      }
    }

    // Set cursor to start of next verse
    if (newCursor < entries.length) {
      batch.set(entries[newCursor].key, 'current');
      setCurrentWordKey(entries[newCursor].key);
    }

    setWordStates(prev => {
      const next = new Map(prev);
      batch.forEach((state, key) => next.set(key, state));
      return next;
    });

    confirmedCursorRef.current = newCursor;
    tentativeCursorRef.current = newCursor;
    addLog(`👁 Revealed verse ${verseKey}`);
  }, [addLog]);

  // ─── Start/Stop ──────────────────────────────────────────────────────────

  const start = useCallback(() => {
    const entries = wordEntriesRef.current;
    if (entries.length === 0) {
      setStatusMessage('No words loaded');
      addLog('ERROR: No words loaded for this page');
      return;
    }

    // Reset all state
    setLogs([]);
    confirmedCursorRef.current = 0;
    tentativeCursorRef.current = 0;
    lastSequenceRef.current = 0;
    firstMatchDoneRef.current = false;
    processingRef.current = false;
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
      onResult: (speechResult) => {
        if (!activeRef.current) return;
        resetSilenceTimer();
        processResult(speechResult);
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

  // ─── Lifecycle ───────────────────────────────────────────────────────────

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

  // Track words identity to detect page changes
  const wordsIdentityRef = useRef('');

  useEffect(() => {
    const identity = words.length > 0
      ? `${words[0].verseKey}:${words[0].position}|${words.length}`
      : '';
    if (identity === wordsIdentityRef.current) return;
    wordsIdentityRef.current = identity;

    if (active) {
      addLog(`Page changed — resetting cursor (${words.length} words)`);
      confirmedCursorRef.current = 0;
      tentativeCursorRef.current = 0;
      firstMatchDoneRef.current = false;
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
