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
import { DeviceSpeechClient } from '../api/deviceSpeech';

export type SpeechEngine = 'azure' | 'device';

export type WordState = 'upcoming' | 'current' | 'correct' | 'revealed' | 'stuck';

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
  speechEngine?: SpeechEngine;
  /** Azure Custom Speech endpoint ID for adapted model */
  customSpeechEndpointId?: string;
}

// ─── Constants ───────────────────────────────────────────────────────────────

const DEFAULT_THRESHOLD = 0.55;
const STUCK_MIN_DURATION_MS = 800;
const SILENCE_AUTO_STOP_MS = 30000;

// ─── Phonetic Equivalence Table ──────────────────────────────────────────────
// Comprehensive Uthmani→modern Arabic mappings for Azure ar-SA STT.
// After normalization, these handle remaining spelling differences between
// what Azure outputs and what the Quran text normalizes to.
const PHONETIC_EQUIVALENTS: Record<string, string[]> = {
  // Demonstratives
  'ذلك': ['ذالك'],
  'ذالك': ['ذلك'],
  'هذا': ['هاذا'],
  'هاذا': ['هذا'],
  'هذه': ['هاذه', 'هذي'],
  'هولا': ['هاولا', 'هؤلاء'],
  'اولي': ['اولايك', 'اولاك'],
  'اولايك': ['اولي', 'اولاك'],
  // Connectors & particles
  'لكن': ['لاكن'],
  'لاكن': ['لكن'],
  'الذين': ['اللذين'],
  'اللذين': ['الذين'],
  'هوال': ['هوالا'],
  // Names
  'الرحمن': ['الرحمان'],
  'الرحمان': ['الرحمن'],
  'ابراهيم': ['ابرهيم', 'ابراهام'],
  'ابرهيم': ['ابراهيم'],
  'اسماعيل': ['اسمعيل', 'اسماعيل'],
  'اسمعيل': ['اسماعيل'],
  'اسحاق': ['اسحق'],
  'اسحق': ['اسحاق'],
  'سليمان': ['سليمن'],
  'سليمن': ['سليمان'],
  'داوود': ['داود'],
  'داود': ['داوود'],
  'هارون': ['هرون'],
  'يعقوب': ['يعقب'],
  'اسرايل': ['اسرائيل', 'اسراييل'],
  'اسرائيل': ['اسرايل'],
  'جبريل': ['جبرايل', 'جبريل'],
  'ميكال': ['ميكايل', 'ميكائيل'],
  'عيسي': ['عيسا'],
  'موسي': ['موسا'],
  // Uthmani spelling variants
  'صلوه': ['صلاه', 'صلاة'],
  'صلاه': ['صلوه'],
  'زكوه': ['زكاه', 'زكاة'],
  'زكاه': ['زكوه'],
  'حيوه': ['حياه', 'حياة'],
  'حياه': ['حيوه'],
  'نجوه': ['نجاه'],
  'نجاه': ['نجوه'],
  'مشكوه': ['مشكاه'],
  'مشكاه': ['مشكوه'],
  'منوه': ['مناه'],
  'غدوه': ['غداه'],
  'الربو': ['الربا'],
  'الربا': ['الربو'],
  // Common Quran words with spelling differences
  'بسم': ['باسم'],
  'باسم': ['بسم'],
  'الكتب': ['الكتاب'],
  'الكتاب': ['الكتب'],
  'العلمين': ['العالمين'],
  'العالمين': ['العلمين'],
  'الصرط': ['الصراط', 'السراط'],
  'الصراط': ['الصرط', 'السراط'],
  'السراط': ['الصراط', 'الصرط'],
  'طه': ['طاها'],
  'يس': ['ياسين'],
  'شي': ['شيء', 'شيا'],
  'شيء': ['شي', 'شيا'],
  // Verb forms Azure may alter
  'يومنون': ['يؤمنون'],
  'يؤمنون': ['يومنون'],
  'مومنين': ['مؤمنين'],
  'مؤمنين': ['مومنين'],
  'يوتون': ['يؤتون'],
  'يؤتون': ['يوتون'],
  'بيس': ['بئس'],
  'بئس': ['بيس'],
  'سال': ['سأل'],
  'سأل': ['سال'],
  'يسلون': ['يسألون'],
  'يسألون': ['يسلون'],
  // Waw/Ya alternations
  'قالو': ['قالوا'],
  'قالوا': ['قالو'],
  'امنو': ['امنوا', 'آمنوا'],
  'امنوا': ['امنو'],
  'كفرو': ['كفروا'],
  'كفروا': ['كفرو'],
  'كانو': ['كانوا'],
  'كانوا': ['كانو'],
  'عملو': ['عملوا'],
  'عملوا': ['عملو'],
};

// ─── Dynamic Threshold ───────────────────────────────────────────────────────

function getThreshold(word: string, baseThreshold: number): number {
  const len = word.length;
  if (len <= 2) return 0.90;
  if (len === 3) return Math.max(baseThreshold, 0.65);
  if (len >= 7) return Math.min(baseThreshold, 0.50);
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
  speechEngine = 'azure',
  customSpeechEndpointId,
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
  const clientRef = useRef<AzureSpeechClient | DeviceSpeechClient | null>(null);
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
   * STRICT SEQUENTIAL: only matches at the exact cursor position.
   * No skipping, no forward jumps — pure karaoke progression.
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

      // Also check if spoken is a merged form of current + next (e.g., "ولم" = "و" + "لم")
      let combinedSim = 0;
      if (cursor + 1 < entries.length) {
        const combined = expected.textNormalized + entries[cursor + 1].textNormalized;
        combinedSim = computeSimilarity(spoken, combined);
      }

      if (similarity >= dynThreshold) {
        if (cursor > 0) batch.set(entries[cursor - 1].key, 'revealed');
        batch.set(expected.key, 'correct');
        cursor++;
        matched = true;
      } else if (combinedSim >= dynThreshold && cursor + 1 < entries.length) {
        // Spoken word merges current + next (particle merging like "ولم")
        if (cursor > 0) batch.set(entries[cursor - 1].key, 'revealed');
        batch.set(expected.key, 'correct');
        batch.set(entries[cursor + 1].key, 'correct');
        cursor += 2;
        matched = true;
      } else if (isFinal && similarity >= 0.40) {
        // Lenient match on final only
        if (cursor > 0) batch.set(entries[cursor - 1].key, 'revealed');
        batch.set(expected.key, 'correct');
        cursor++;
        matched = true;
      }
      // No match: don't advance, try next spoken word against same cursor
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

      // Align only the last 2 spoken words (speech frontier) — prevents false jumps
      const spokenWindow = spokenWords.slice(-2);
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

    addLog(`Starting — ${entries.length} words on page (engine: ${speechEngine})`);
    addLog(`First expected: "${entries[0].textNormalized}" (${entries[0].key})`);

    const client = speechEngine === 'device' ? new DeviceSpeechClient() : new AzureSpeechClient();
    clientRef.current = client;
    activeRef.current = true;
    setActive(true);

    const engineLabel = speechEngine === 'device'
      ? (client as DeviceSpeechClient).engineName
      : 'Azure';

    // Build phrase hints from expected words (unique, for Azure phrase list)
    const expectedPhrases = speechEngine === 'azure'
      ? [...new Set(entries.map(e => e.textNormalized))]
      : undefined;

    client.start({
      onStarted: () => {
        addLog(`🎤 ${engineLabel} session started${expectedPhrases ? ` (${expectedPhrases.length} phrase hints)` : ''}`);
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
    }, speechEngine === 'azure' ? { expectedPhrases, customEndpointId: customSpeechEndpointId || undefined } : undefined);
  }, [processResult, stop, addLog, resetSilenceTimer, clearSilenceTimer, speechEngine, customSpeechEndpointId]);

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
      addLog(`Page changed — continuing from word 0 (${words.length} words)`);
      confirmedCursorRef.current = 0;
      tentativeCursorRef.current = 0;
      // Keep firstMatchDoneRef = true so we skip anchoring and just match forward
      // Anchoring only happens at the very start of a recitation session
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
