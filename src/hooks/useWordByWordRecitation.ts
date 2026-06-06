/**
 * Word-by-word recitation mode using native Web Speech API (Chrome/Safari).
 * 
 * Architecture:
 * - Uses SpeechRecognition API (free, no server costs)
 * - Fuzzy matching of transcribed Arabic text against expected Quran words
 * - Verse-by-verse context: tracks current verse, advances when complete
 * - Sliding window alignment with phonetic equivalence tables
 * - Recovery re-anchoring after consecutive misses
 */

import { useState, useRef, useCallback, useEffect } from 'react';
import { normalizeArabic, normalizeArabicStrict } from '../utils/arabicNormalization';
import { levenshteinSimilarity } from '../utils/verseMatcher';
import { Capacitor } from '@capacitor/core';
import { SpeechRecognition as NativeSpeechRecognition } from '@capacitor-community/speech-recognition';

/** Play a short cue tone using Web Audio API (disabled on Android Capacitor) */
function playCueTone(frequency: number, duration: number, volume = 0.3) {
  // Skip cue tones on Android — they interfere with speech recognition as click sounds
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') return;
  try {
    const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.value = frequency;
    gain.gain.value = volume;
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + duration);
    osc.start();
    osc.stop(ctx.currentTime + duration);
    osc.onended = () => ctx.close();
  } catch { /* silent fallback */ }
}

export type WordState = 'upcoming' | 'current' | 'correct' | 'revealed' | 'stuck';

export interface WordByWordState {
  active: boolean;
  connecting: boolean;
  wordStates: Map<string, WordState>;
  wordScores: Map<string, number>;
  currentWordKey: string | null;
  statusMessage: string;
  logs: string[];
  start: () => void;
  stop: () => void;
  revealVerse: (verseKey: string) => void;
  revealNextWord: () => void;  // toggles reveal all / hide
  isSupported: boolean;
}

interface WordEntry {
  key: string;         // "verseKey:position"
  verseKey: string;
  position: number;
  textNormalized: string;       // loose (hamza removed) — for fallback matching
  textNormalizedStrict: string; // strict (hamza preserved) — primary matching
}

interface UseWordByWordOptions {
  words: Array<{ verseKey: string; position: number; textUthmani: string }>;
  onPageComplete?: () => void;
  onNavigateToVerse?: (verseKey: string) => void;
  threshold?: number;
}

// ─── Constants ───────────────────────────────────────────────────────────────

const DEFAULT_THRESHOLD = 0.70;
const STUCK_MIN_DURATION_MS = 800;
const SILENCE_AUTO_STOP_MS = 30000;
const RECOVERY_MISS_COUNT = 3;
const FINAL_SPOKEN_WINDOW = 6;
const INTERIM_SPOKEN_WINDOW = 2;

// ─── Muqattaʿat (disconnected letters) ──────────────────────────────────────
const MUQATTAAT: Record<string, string[]> = {
  'الم': ['الف لام ميم', 'الف لم ميم', 'اليف لام ميم', 'ألف لام ميم', 'الف الام ميم', 'ألم', 'الم'],
  'المص': ['الف لام ميم صاد', 'اليف لام ميم صاد', 'ألف لام ميم صاد', 'المص'],
  'الر': ['الف لام را', 'الف لام رع', 'الف لام راء', 'اليف لام را', 'ألف لام را', 'ألف لام راء', 'الر'],
  'المر': ['الف لام ميم را', 'الف لام ميم راء', 'اليف لام ميم را', 'ألف لام ميم را', 'المر'],
  'كهيعص': ['كاف ها يا عين صاد', 'كاف هاء يا عين صاد', 'كاف هاء ياء عين صاد', 'كاف هايا عين صاد', 'كافه يا عين صاد', 'كافه يا عين', 'كاف ها يا عين', 'كاف هاء ياء عين', 'كهيعص'],
  'طه': ['طا ها', 'طا هاء', 'طاء هاء', 'طاها', 'طه'],
  'طسم': ['طا سين ميم', 'طاء سين ميم', 'طسم'],
  'طس': ['طا سين', 'طاء سين', 'طاسين', 'طس'],
  'يس': ['يا سين', 'ياسين', 'يسن', 'يس'],
  'ص': ['صاد', 'صآد', 'صد', 'ص'],
  'حم': ['حا ميم', 'حاء ميم', 'حاميم', 'حم'],
  'عسق': ['عين سين قاف', 'عين سين قف', 'عسق'],
  'ق': ['قاف', 'قف', 'القاف', 'ق'],
  'ن': ['نون', 'نن', 'النون', 'ن'],
};

// ─── Phonetic Equivalence Table ──────────────────────────────────────────────
const PHONETIC_EQUIVALENTS: Record<string, string[]> = {
  'ذلك': ['ذالك'],
  'ذالك': ['ذلك'],
  'هذا': ['هاذا'],
  'هاذا': ['هذا'],
  'هذه': ['هاذه', 'هذي'],
  'هولا': ['هاولا', 'هؤلاء'],
  'اولي': ['اولايك', 'اولاك'],
  'اولايك': ['اولي', 'اولاك'],
  'لكن': ['لاكن'],
  'لاكن': ['لكن'],
  'الذين': ['اللذين'],
  'اللذين': ['الذين'],
  'هوال': ['هوالا'],
  'الرحمن': ['الرحمان'],
  'الرحمان': ['الرحمن'],
  'ابراهيم': ['ابرهيم', 'ابراهام'],
  'ابرهيم': ['ابراهيم'],
  'اسمعيل': ['اسماعيل'],
  'اسماعيل': ['اسمعيل'],
  'الصرط': ['الصراط', 'السراط'],
  'الصراط': ['الصرط', 'السراط'],
  'صرط': ['صراط', 'سراط'],
  'صراط': ['صرط'],
  'بسطة': ['بصطة'],
  'بصطة': ['بسطة'],
  'يبسط': ['يبصط'],
  'يبصط': ['يبسط'],
  'المسطر': ['المسيطر'],
  'الملئكة': ['الملايكة', 'الملائكة'],
  'الملايكة': ['الملئكة', 'الملائكة'],
  'ملئكته': ['ملايكته', 'ملائكته'],
  'ملايكته': ['ملئكته'],
};

// ─── Dynamic Threshold ───────────────────────────────────────────────────────

function getThreshold(word: string, base: number): number {
  if (word.length <= 2) return Math.max(0.60, base - 0.10);
  if (word.length <= 3) return Math.max(0.65, base - 0.05);
  if (word.length >= 7) return Math.min(0.80, base + 0.05);
  return base;
}

// ─── Similarity ──────────────────────────────────────────────────────────────

function computeSimilarity(spoken: string, expected: string): number {
  const baseSim = levenshteinSimilarity(spoken, expected);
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

function computeTieredSimilarity(spokenStrict: string, spokenLoose: string, entry: WordEntry): number {
  const strictSim = computeSimilarity(spokenStrict, entry.textNormalizedStrict);
  const looseSim = computeSimilarity(spokenLoose, entry.textNormalized);
  return Math.max(strictSim, looseSim);
}

function checkMuqattaat(spokenWords: string[], spokenIndex: number, entry: WordEntry, addLog?: (msg: string) => void): number {
  const muqForms = MUQATTAAT[entry.textNormalized] || MUQATTAAT[entry.textNormalizedStrict];
  if (!muqForms) return 0;
  
  const remaining = spokenWords.slice(spokenIndex);
  const MUQATTAAT_THRESHOLD = 0.55; // Very lenient for disconnected letters

  addLog?.(`[Muqattaat] Checking "${entry.textNormalized}" against spoken: [${remaining.slice(0, 6).join(', ')}]`);

  for (const form of muqForms) {
    const formWords = form.split(/\s+/);
    // Check if spoken words starting at spokenIndex match the muqattaat form (exact word count)
    if (formWords.length <= remaining.length) {
      const spokenSlice = remaining.slice(0, formWords.length).join(' ');
      const sim = levenshteinSimilarity(spokenSlice, form);
      addLog?.(`[Muqattaat] form="${form}" spokenSlice="${spokenSlice}" sim=${sim.toFixed(2)}`);
      if (sim >= MUQATTAAT_THRESHOLD) return formWords.length;
    }
    // Also check single spoken word against form (API might merge them)
    const singleWord = remaining[0];
    if (singleWord) {
      const sim1 = levenshteinSimilarity(singleWord, form);
      if (sim1 >= MUQATTAAT_THRESHOLD) {
        addLog?.(`[Muqattaat] single match: "${singleWord}" vs form="${form}" sim=${sim1.toFixed(2)}`);
        return 1;
      }
      // Check if form matches the normalized entry directly
      const sim2 = levenshteinSimilarity(singleWord, entry.textNormalized);
      if (sim2 >= MUQATTAAT_THRESHOLD) {
        addLog?.(`[Muqattaat] direct match: "${singleWord}" vs "${entry.textNormalized}" sim=${sim2.toFixed(2)}`);
        return 1;
      }
    }
  }
  // Flexible join: compare all remaining spoken words joined vs each form
  // Handles cases where Safari merges/splits differently (e.g., "هايا" for "ها يا")
  if (remaining.length >= 2) {
    for (let len = Math.min(remaining.length, 6); len >= 2; len--) {
      const joined = remaining.slice(0, len).join(' ');
      for (const form of muqForms) {
        const sim = levenshteinSimilarity(joined, form);
        if (sim >= MUQATTAAT_THRESHOLD) {
          addLog?.(`[Muqattaat] joined match: "${joined}" vs form="${form}" sim=${sim.toFixed(2)} consumed=${len}`);
          return len;
        }
      }
      // Also try without spaces (speech API may join)
      const joinedNoSpace = remaining.slice(0, len).join('');
      for (const form of muqForms) {
        const formNoSpace = form.replace(/\s+/g, '');
        const sim = levenshteinSimilarity(joinedNoSpace, formNoSpace);
        if (sim >= MUQATTAAT_THRESHOLD) {
          addLog?.(`[Muqattaat] joinedNoSpace match: "${joinedNoSpace}" vs "${formNoSpace}" sim=${sim.toFixed(2)} consumed=${len}`);
          return len;
        }
      }
    }
  }
  addLog?.(`[Muqattaat] No match found for "${entry.textNormalized}"`);
  return 0;
}

// ─── Key Helper ──────────────────────────────────────────────────────────────

export function getWordStateKey(verseKey: string, position: number): string {
  return `${verseKey}:${position}`;
}

// ─── Web Speech API Helper ───────────────────────────────────────────────────

interface SpeechRecognitionType extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechRecognitionEventType) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
}

interface SpeechRecognitionEventType {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: { transcript: string };
    };
  };
}

function createSpeechRecognition(): SpeechRecognitionType | null {
  const SpeechRecognition = (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionType; webkitSpeechRecognition?: new () => SpeechRecognitionType }).SpeechRecognition
    || (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionType }).webkitSpeechRecognition;
  if (!SpeechRecognition) return null;
  const recognition = new SpeechRecognition();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = 'ar-SA';
  recognition.maxAlternatives = 1;
  return recognition;
}

// ─── Main Hook ───────────────────────────────────────────────────────────────

export function useWordByWordRecitation({
  words,
  onPageComplete,
  onNavigateToVerse,
  threshold = DEFAULT_THRESHOLD,
}: UseWordByWordOptions): WordByWordState {
  const [active, setActive] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [wordStates, setWordStates] = useState<Map<string, WordState>>(new Map());
  const [wordScores, setWordScores] = useState<Map<string, number>>(new Map());
  const [currentWordKey, setCurrentWordKey] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [logs, setLogs] = useState<string[]>([]);

  // ─── Refs ────────────────────────────────────────────────────────────────
  const confirmedCursorRef = useRef(0);
  const tentativeCursorRef = useRef(0);
  const wordEntriesRef = useRef<WordEntry[]>([]);
  const recognitionRef = useRef<SpeechRecognitionType | null>(null);
  const activeRef = useRef(false);

  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firstMatchDoneRef = useRef(false);
  const stuckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const processingRef = useRef(false);
  const consecutiveMissesRef = useRef(0);
  const unmatchedFinalsRef = useRef(0);
  const searchingRef = useRef(false);
  const currentVerseRef = useRef<string>('');
  const restartingRef = useRef(false); // prevent double-restart on end
  const verseFloorRef = useRef(0); // minimum cursor position (start of current verse)
  const nativeListenerRef = useRef<{ remove: () => Promise<void> } | null>(null);
  const nativeActiveRef = useRef(false); // tracks if native plugin is running

  const addLog = useCallback((msg: string) => {
    const ts = new Date().toLocaleTimeString('en-GB', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    console.log(`[Hifz] ${msg}`);
    setLogs(prev => [...prev.slice(-100), `${ts} ${msg}`]);
  }, []);

  const isNativePlatform = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  // Always use Web Speech API (works in Chrome-based WebView same as web app)
  // Native plugin is no longer used — Web Speech API supports continuous:true properly
  const useNative = false;
  const isSupported = isNativePlatform || (typeof window !== 'undefined' && !!(
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition ||
    (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
  ));

  const updateVerseReference = useCallback((cursor: number) => {
    const entries = wordEntriesRef.current;
    if (cursor >= entries.length) return;
    const verseKey = entries[cursor].verseKey;
    if (verseKey === currentVerseRef.current) return;
    currentVerseRef.current = verseKey;
    // Set floor to start of this verse (cursor can never go below this)
    for (let i = 0; i <= cursor; i++) {
      if (entries[i].verseKey === verseKey) {
        verseFloorRef.current = i;
        break;
      }
    }
    addLog(`📖 Now on verse ${verseKey} (floor=${verseFloorRef.current})`);
  }, [addLog]);

  // Build word entries when words change
  useEffect(() => {
    wordEntriesRef.current = words
      .filter(w => w.textUthmani && w.textUthmani.trim())
      .map(w => ({
        key: getWordStateKey(w.verseKey, w.position),
        verseKey: w.verseKey,
        position: w.position,
        textNormalized: normalizeArabic(w.textUthmani),
        textNormalizedStrict: normalizeArabicStrict(w.textUthmani),
      }));
  }, [words]);

  // ─── Core Matching ───────────────────────────────────────────────────────

  const alignWindow = useCallback((
    spokenWords: string[],
    spokenWordsStrict: string[],
    entries: WordEntry[],
    startCursor: number,
    _isFinal: boolean,
  ): { newCursor: number; batch: Map<string, WordState>; scores: Map<string, number>; matched: boolean } => {
    const batch = new Map<string, WordState>();
    const scores = new Map<string, number>();
    let cursor = startCursor;
    let matched = false;

    for (let i = 0; i < spokenWords.length; i++) {
      if (cursor >= entries.length) break;
      const spoken = spokenWords[i];
      const spokenStrict = spokenWordsStrict[i] || spoken;
      const expected = entries[cursor];
      const dynThreshold = getThreshold(expected.textNormalized, threshold);

      // Check muqattaat first
      const muqConsumed = checkMuqattaat(spokenWords, i, expected, addLog);
      if (muqConsumed > 0) {
        if (cursor > 0) batch.set(entries[cursor - 1].key, 'revealed');
        batch.set(expected.key, 'correct');
        scores.set(expected.key, 1.0); // muqattaat = perfect
        cursor++;
        matched = true;
        i += muqConsumed - 1; // -1 because the for loop will i++
        continue;
      }

      // Two-tier similarity
      const similarity = computeTieredSimilarity(spokenStrict, spoken, expected);

      // Combined match: spoken = current + next merged
      let combinedSim = 0;
      if (cursor + 1 < entries.length) {
        const combinedLoose = expected.textNormalized + entries[cursor + 1].textNormalized;
        const combinedStrict = expected.textNormalizedStrict + entries[cursor + 1].textNormalizedStrict;
        const combinedThreshold = getThreshold(combinedLoose, threshold);
        const sim1 = computeSimilarity(spoken, combinedLoose);
        const sim2 = computeSimilarity(spokenStrict, combinedStrict);
        combinedSim = Math.max(sim1, sim2);
        if (combinedSim >= combinedThreshold && cursor + 1 < entries.length) {
          if (cursor > 0) batch.set(entries[cursor - 1].key, 'revealed');
          batch.set(expected.key, 'correct');
          batch.set(entries[cursor + 1].key, 'correct');
          scores.set(expected.key, combinedSim);
          scores.set(entries[cursor + 1].key, combinedSim);
          cursor += 2;
          matched = true;
          continue;
        }
      }

      if (similarity >= dynThreshold) {
        if (cursor > 0) batch.set(entries[cursor - 1].key, 'revealed');
        batch.set(expected.key, 'correct');
        scores.set(expected.key, similarity);
        cursor++;
        matched = true;
      } else {
        // Skip-ahead: Speech API may drop short words. Try matching spoken word
        // against the next 1-2 expected positions (skip dropped words).
        const MAX_SKIP = 2;
        let skipFound = false;
        for (let skip = 1; skip <= MAX_SKIP && cursor + skip < entries.length; skip++) {
          const ahead = entries[cursor + skip];
          const aheadThreshold = getThreshold(ahead.textNormalized, threshold);
          const aheadSim = computeTieredSimilarity(spokenStrict, spoken, ahead);
          if (aheadSim >= aheadThreshold) {
            // Mark skipped entries as revealed (user said them but API didn't capture)
            for (let s = 0; s < skip; s++) {
              batch.set(entries[cursor + s].key, 'revealed');
              scores.set(entries[cursor + s].key, 1.0);
            }
            batch.set(ahead.key, 'correct');
            scores.set(ahead.key, aheadSim);
            cursor += skip + 1;
            matched = true;
            skipFound = true;
            break;
          }
        }
        if (skipFound) continue;
      }
    }

    return { newCursor: cursor, batch, scores, matched };
  }, [threshold, addLog]);

  // ─── Process Speech Result ───────────────────────────────────────────────

  const processResult = useCallback((text: string, isFinal: boolean) => {
    const entries = wordEntriesRef.current;
    if (entries.length === 0) return;

    if (processingRef.current) return;
    processingRef.current = true;

    try {
      const normalizedLoose = normalizeArabic(text);
      const normalizedStrict = normalizeArabicStrict(text);
      if (!normalizedLoose) return;

      const spokenWordsLoose = normalizedLoose.split(/\s+/).filter(w => w.length > 0);
      const spokenWordsStrict = normalizedStrict.split(/\s+/).filter(w => w.length > 0);
      if (spokenWordsLoose.length === 0) return;

      if (isFinal) addLog(`✓ [${spokenWordsLoose.length}w] "${text}"`);

      // ── Phase 1: Initial anchoring ──
      if (!firstMatchDoneRef.current) {
        let bestPos = -1;

        // Check if page has muqattaat entries (for delayed navigation)
        const pageHasMuqattaat = entries.some(e => MUQATTAAT[e.textNormalized] || MUQATTAAT[e.textNormalizedStrict]);

        // Try muqattaat anchoring first — spoken words may all belong to a single muqattaat entry
        if (bestPos < 0) {
          for (let i = 0; i < entries.length; i++) {
            const muqConsumed = checkMuqattaat(spokenWordsLoose, 0, entries[i], addLog);
            if (muqConsumed > 0) {
              bestPos = i;
              addLog(`  🎯 Muqattaat anchor at position ${i} (consumed ${muqConsumed} spoken words)`);
              break;
            }
          }
        }

        // 3-word anchor
        if (bestPos < 0 && spokenWordsLoose.length >= 3) {
          for (let i = 0; i < entries.length - 2; i++) {
            const s1 = computeTieredSimilarity(spokenWordsStrict[0], spokenWordsLoose[0], entries[i]);
            const s2 = computeTieredSimilarity(spokenWordsStrict[1], spokenWordsLoose[1], entries[i + 1]);
            const s3 = computeTieredSimilarity(spokenWordsStrict[2], spokenWordsLoose[2], entries[i + 2]);
            if (s1 >= getThreshold(entries[i].textNormalized, threshold) &&
                s2 >= getThreshold(entries[i + 1].textNormalized, threshold) &&
                s3 >= getThreshold(entries[i + 2].textNormalized, threshold)) {
              bestPos = i;
              break;
            }
          }
        }

        // 2-word fallback
        if (bestPos < 0 && spokenWordsLoose.length >= 2) {
          for (let i = 0; i < entries.length - 1; i++) {
            const s1 = computeTieredSimilarity(spokenWordsStrict[0], spokenWordsLoose[0], entries[i]);
            const s2 = computeTieredSimilarity(spokenWordsStrict[1], spokenWordsLoose[1], entries[i + 1]);
            if (s1 >= getThreshold(entries[i].textNormalized, threshold) &&
                s2 >= getThreshold(entries[i + 1].textNormalized, threshold)) {
              bestPos = i;
              break;
            }
          }
        }

        if (bestPos < 0) {
          if (isFinal && spokenWordsLoose.length >= 2) {
            unmatchedFinalsRef.current++;
            addLog(`  ⚠️ No match on page (attempt ${unmatchedFinalsRef.current})`);

            // Be much more patient on pages with muqattaat — require more attempts
            const muqattatAttemptThreshold = pageHasMuqattaat ? 8 : 5;

            // Only search on the same page — do not search globally
            if (unmatchedFinalsRef.current < muqattatAttemptThreshold) {
              if (pageHasMuqattaat) {
                addLog(`  ⏳ Page has muqattaat — waiting (${unmatchedFinalsRef.current}/${muqattatAttemptThreshold} attempts)`);
              } else {
                addLog(`  ⏳ Waiting for match on page (${unmatchedFinalsRef.current}/${muqattatAttemptThreshold} attempts)`);
              }
            }
          }
          return;
        }

        addLog(`  🎯 Anchored at position ${bestPos}`);
        const { newCursor, batch, scores: batchScores } = alignWindow(spokenWordsLoose, spokenWordsStrict, entries, bestPos, isFinal);

        // Reveal everything before anchor (skipped — no score assigned)
        for (let j = 0; j < bestPos; j++) {
          batch.set(entries[j].key, 'revealed');
        }

        // Enforce single green word
        let lastCorrectKey: string | null = null;
        for (const [key, state] of batch) {
          if (state === 'correct') lastCorrectKey = key;
        }
        if (lastCorrectKey) {
          for (const [key, state] of batch) {
            if (state === 'correct' && key !== lastCorrectKey) batch.set(key, 'revealed');
          }
        }

        if (!allRevealedRef.current) {
          if (newCursor < entries.length) batch.set(entries[newCursor].key, 'current');
          setWordStates(prev => {
            const next = new Map(prev);
            for (const [key, state] of next) {
              if (state === 'correct' || state === 'stuck') next.set(key, 'revealed');
            }
            batch.forEach((state, key) => next.set(key, state));
            return next;
          });
        } else if (lastCorrectKey) {
          setWordStates(prev => {
            const next = new Map(prev);
            for (const [key, state] of next) {
              if (state === 'correct' || state === 'stuck') next.set(key, 'revealed');
            }
            next.set(lastCorrectKey, 'correct');
            return next;
          });
        }
        if (batchScores.size > 0) {
          setWordScores(prev => { const next = new Map(prev); batchScores.forEach((v, k) => next.set(k, v)); return next; });
        }

        confirmedCursorRef.current = isFinal ? newCursor : bestPos;
        tentativeCursorRef.current = newCursor;
        firstMatchDoneRef.current = true;
        consecutiveMissesRef.current = 0;
        unmatchedFinalsRef.current = 0;
        searchingRef.current = false;

        // Set verse floor at anchor position (can't go back before this verse)
        const anchorVerse = entries[bestPos].verseKey;
        for (let i = 0; i <= bestPos; i++) {
          if (entries[i].verseKey === anchorVerse) {
            verseFloorRef.current = i;
            break;
          }
        }

        if (newCursor < entries.length) {
          setCurrentWordKey(entries[newCursor].key);
        } else {
          addLog(`🎉 Page complete! (cursor=${newCursor}/${entries.length}, last verse: ${entries[entries.length-1]?.verseKey})`);
          setStatusMessage('✓ Page complete!');
          pageCompletedRef.current = true;
          onPageComplete?.();
        }

        updateVerseReference(newCursor < entries.length ? newCursor : entries.length - 1);
        return;
      }

      // ── Phase 2: Sliding window alignment ──
      // Always use the furthest cursor position (monotonic — never go backward)
      const baseCursor = Math.max(confirmedCursorRef.current, tentativeCursorRef.current);
      if (baseCursor >= entries.length) {
        if (isFinal) addLog(`  ⏸ Cursor at end (${baseCursor}/${entries.length}) — waiting for page advance`);
        return;
      }

      const windowSize = isFinal ? FINAL_SPOKEN_WINDOW : INTERIM_SPOKEN_WINDOW;
      const spokenWindowLoose = spokenWordsLoose.slice(-windowSize);
      const spokenWindowStrict = spokenWordsStrict.slice(-windowSize);

      const { newCursor, batch, scores: batchScores2, matched } = alignWindow(
        spokenWindowLoose, spokenWindowStrict, entries, baseCursor, isFinal
      );

      if (matched) {
        consecutiveMissesRef.current = 0;
        const wordsAdvanced = newCursor - baseCursor;
        if (isFinal && wordsAdvanced > 0) addLog(`  → Advanced ${wordsAdvanced} words (cursor ${baseCursor}→${newCursor}/${entries.length})`);

        // Enforce single green word
        let lastCorrectKey: string | null = null;
        for (const [key, state] of batch) {
          if (state === 'correct') lastCorrectKey = key;
        }
        if (lastCorrectKey) {
          for (const [key, state] of batch) {
            if (state === 'correct' && key !== lastCorrectKey) batch.set(key, 'revealed');
          }
        }

        if (!allRevealedRef.current) {
          if (newCursor < entries.length) batch.set(entries[newCursor].key, 'current');
          setWordStates(prev => {
            const next = new Map(prev);
            for (const [key, state] of next) {
              if (state === 'correct' || state === 'stuck') next.set(key, 'revealed');
            }
            batch.forEach((state, key) => next.set(key, state));
            return next;
          });
        } else if (lastCorrectKey) {
          setWordStates(prev => {
            const next = new Map(prev);
            for (const [key, state] of next) {
              if (state === 'correct' || state === 'stuck') next.set(key, 'revealed');
            }
            next.set(lastCorrectKey, 'correct');
            return next;
          });
        }
        if (batchScores2.size > 0) {
          setWordScores(prev => { const next = new Map(prev); batchScores2.forEach((v, k) => next.set(k, v)); return next; });
        }

        if (isFinal) {
          confirmedCursorRef.current = Math.max(confirmedCursorRef.current, newCursor);
        }
        tentativeCursorRef.current = Math.max(tentativeCursorRef.current, newCursor);

        if (stuckTimerRef.current) {
          clearTimeout(stuckTimerRef.current);
          stuckTimerRef.current = null;
        }

        if (newCursor < entries.length) {
          setCurrentWordKey(entries[newCursor].key);
          updateVerseReference(newCursor);
        } else {
          addLog(`🎉 Page complete! (cursor=${newCursor}/${entries.length})`);
          setStatusMessage('✓ Page complete!');
          pageCompletedRef.current = true;
          onPageComplete?.();
        }
      } else if (isFinal) {
        consecutiveMissesRef.current++;

        // Recovery re-anchoring
        if (consecutiveMissesRef.current >= RECOVERY_MISS_COUNT && spokenWordsLoose.length >= 2) {
          // Never search backward past the start of the current verse
          const searchStart = Math.max(verseFloorRef.current, confirmedCursorRef.current - 3);
          const searchEnd = Math.min(entries.length - 1, confirmedCursorRef.current + 5);
          let recoveryPos = -1;

          for (let i = searchStart; i <= searchEnd - 1; i++) {
            const s1 = computeTieredSimilarity(spokenWordsStrict[0], spokenWordsLoose[0], entries[i]);
            const s2 = (spokenWordsLoose.length >= 2)
              ? computeTieredSimilarity(spokenWordsStrict[1], spokenWordsLoose[1], entries[i + 1])
              : 0;
            if (s1 >= getThreshold(entries[i].textNormalized, threshold) &&
                s2 >= getThreshold(entries[i + 1].textNormalized, threshold)) {
              recoveryPos = i;
              break;
            }
          }

          if (recoveryPos >= 0 && recoveryPos > confirmedCursorRef.current) {
            addLog(`  🔄 Recovery at position ${recoveryPos}`);
            consecutiveMissesRef.current = 0;

            const { newCursor: recCursor, batch: recBatch, scores: recScores } = alignWindow(
              spokenWordsLoose, spokenWordsStrict, entries, recoveryPos, isFinal
            );

            for (let j = confirmedCursorRef.current; j < recoveryPos; j++) {
              recBatch.set(entries[j].key, 'revealed');
              if (!recScores.has(entries[j].key)) recScores.set(entries[j].key, 1.0);
            }

            let lastCorrectKey: string | null = null;
            for (const [key, state] of recBatch) {
              if (state === 'correct') lastCorrectKey = key;
            }
            if (lastCorrectKey) {
              for (const [key, state] of recBatch) {
                if (state === 'correct' && key !== lastCorrectKey) recBatch.set(key, 'revealed');
              }
            }

            if (!allRevealedRef.current) {
              if (recCursor < entries.length) recBatch.set(entries[recCursor].key, 'current');
              setWordStates(prev => {
                const next = new Map(prev);
                for (const [key, state] of next) {
                  if (state === 'correct' || state === 'stuck') next.set(key, 'revealed');
                }
                recBatch.forEach((state, key) => next.set(key, state));
                return next;
              });
            } else if (lastCorrectKey) {
              setWordStates(prev => {
                const next = new Map(prev);
                for (const [key, state] of next) {
                  if (state === 'correct' || state === 'stuck') next.set(key, 'revealed');
                }
                next.set(lastCorrectKey, 'correct');
                return next;
              });
            }
            if (recScores.size > 0) {
              setWordScores(prev => { const next = new Map(prev); recScores.forEach((v, k) => next.set(k, v)); return next; });
            }

            confirmedCursorRef.current = Math.max(confirmedCursorRef.current, recCursor);
            tentativeCursorRef.current = Math.max(tentativeCursorRef.current, recCursor);

            if (recCursor < entries.length) {
              setCurrentWordKey(entries[recCursor].key);
              updateVerseReference(recCursor);
            } else {
              addLog(`🎉 Page complete! (recovery, cursor=${recCursor}/${entries.length})`);
              setStatusMessage('✓ Page complete!');
              pageCompletedRef.current = true;
              onPageComplete?.();
            }
            return;
          }
        }

        // Stuck indicator
        if (!stuckTimerRef.current) {
          const stuckKey = entries[baseCursor]?.key;
          if (stuckKey) {
            setWordStates(prev => {
              const next = new Map(prev);
              next.set(stuckKey, 'stuck');
              return next;
            });
            stuckTimerRef.current = setTimeout(() => {
              stuckTimerRef.current = null;
            }, STUCK_MIN_DURATION_MS);
          }
        }
      }
    } finally {
      processingRef.current = false;
    }
  }, [threshold, alignWindow, onPageComplete, onNavigateToVerse, addLog, updateVerseReference]);

  // ─── Timer Management ────────────────────────────────────────────────────

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    addLog('Stopped');
    playCueTone(440, 0.15);
    clearSilenceTimer();
    if (stuckTimerRef.current) {
      clearTimeout(stuckTimerRef.current);
      stuckTimerRef.current = null;
    }
    activeRef.current = false;
    restartingRef.current = false;
    setActive(false);
    setConnecting(false);
    consecutiveMissesRef.current = 0;
    if (recognitionRef.current) {
      try { recognitionRef.current.abort(); } catch { /* ignore */ }
      recognitionRef.current = null;
    }
    // Unmute system sounds on Android
    if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
      try { (window as unknown as { AndroidAudio?: { unmuteSpeechBeep: () => void } }).AndroidAudio?.unmuteSpeechBeep(); } catch { /* ignore */ }
    }
    // Stop native speech recognition
    if (nativeActiveRef.current) {
      nativeActiveRef.current = false;
      // Use our custom bridge to stop
      const androidAudio = (window as unknown as {
        AndroidAudio?: { stopContinuousRecognition: () => void; unmuteSpeechBeep: () => void }
      }).AndroidAudio;
      if (androidAudio) {
        androidAudio.stopContinuousRecognition();
        androidAudio.unmuteSpeechBeep();
      }
      // Clean up callback
      (window as unknown as { __speechCallback?: unknown }).__speechCallback = undefined;
      if (nativeListenerRef.current) {
        nativeListenerRef.current.remove().catch(() => { /* ignore */ });
        nativeListenerRef.current = null;
      }
    }
    setStatusMessage('');
    setCurrentWordKey(null);
  }, [addLog, clearSilenceTimer]);

  const resetSilenceTimer = useCallback(() => {
    clearSilenceTimer();
    silenceTimerRef.current = setTimeout(() => {
      if (activeRef.current) {
        addLog('⏱ No speech for 30s — stopping');
        stop();
      }
    }, SILENCE_AUTO_STOP_MS);
  }, [clearSilenceTimer, addLog, stop]);

  // ─── Start Recognition ──────────────────────────────────────────────────

  const startNativeRecognition = useCallback(async () => {
    try {
      addLog('[NATIVE] Requesting permissions...');
      const perms = await NativeSpeechRecognition.requestPermissions();
      addLog(`[NATIVE] Permission: ${perms.speechRecognition}`);
      if (perms.speechRecognition !== 'granted') {
        setStatusMessage('Microphone access denied');
        addLog('ERROR: Permission denied');
        stop();
        return;
      }

      const androidAudio = (window as unknown as {
        AndroidAudio?: {
          muteSpeechBeep: () => void;
          unmuteSpeechBeep: () => void;
          startContinuousRecognition: (lang: string) => void;
          stopContinuousRecognition: () => void;
        }
      }).AndroidAudio;

      if (!androidAudio) {
        addLog('ERROR: AndroidAudio bridge not available');
        stop();
        return;
      }

      // Set up the callback that Java will invoke
      (window as unknown as { __speechCallback?: (type: string, ...args: unknown[]) => void }).__speechCallback = (type: string, ...args: unknown[]) => {
        if (!activeRef.current) return;

        if (type === 'onResult') {
          const transcript = args[0] as string;
          const isFinal = args[1] as boolean;
          if (transcript && transcript.trim().length > 0) {
            resetSilenceTimer();
            addLog(`[RESULT] "${transcript}" final=${isFinal}`);
            processResult(transcript, isFinal);
          }
        } else if (type === 'onState') {
          const status = args[0] as string;
          addLog(`[STATE] ${status}`);
          if (status === 'started') {
            setStatusMessage('Listening…');
            setConnecting(false);
          }
        } else if (type === 'onError') {
          addLog(`[ERROR] code=${args[0]}`);
        }
      };

      nativeActiveRef.current = true;
      // Mute system beeps
      androidAudio.muteSpeechBeep();
      // Start the silence timer
      resetSilenceTimer();
      // Start continuous recognition (Java handles restart loop internally)
      addLog('[NATIVE] Starting continuous recognition...');
      androidAudio.startContinuousRecognition('ar-SA');
      setStatusMessage('Listening…');
      setConnecting(false);
    } catch (err) {
      addLog(`❌ Native start failed: ${err}`);
      setStatusMessage('Failed to start');
      setConnecting(false);
      stop();
    }
  }, [addLog, processResult, resetSilenceTimer, stop]);

  const startWebRecognition = useCallback(() => {
    const entries = wordEntriesRef.current;
    if (entries.length === 0) {
      setStatusMessage('No words loaded');
      return;
    }

    const recognition = createSpeechRecognition();
    if (!recognition) {
      setStatusMessage('Speech recognition not supported');
      addLog('ERROR: Web Speech API not available');
      return;
    }

    recognitionRef.current = recognition;
    restartingRef.current = false;

    recognition.onstart = () => {
      setStatusMessage('Listening…');
      setConnecting(false);
      resetSilenceTimer();
    };

    recognition.onresult = (event: SpeechRecognitionEventType) => {
      if (!activeRef.current) return;
      resetSilenceTimer();

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result[0].transcript;
        if (!transcript || transcript.trim().length === 0) continue;
        processResult(transcript, result.isFinal);
      }
    };

    let networkErrorCount = 0;

    recognition.onerror = (event: { error: string }) => {
      if (event.error === 'no-speech') {
        return;
      }
      if (event.error === 'aborted') {
        return;
      }
      if (event.error === 'network') {
        networkErrorCount++;
        if (networkErrorCount <= 1) {
          addLog(`❌ Error: network — speech service unreachable`);
        }
        if (networkErrorCount >= 3) {
          setStatusMessage('Network error — check internet connection');
          stop();
        }
        return;
      }
      addLog(`❌ Error: ${event.error}`);
      if (event.error === 'not-allowed') {
        setStatusMessage('Microphone access denied');
        stop();
      }
    };

    recognition.onend = () => {
      if (activeRef.current && !restartingRef.current && recognitionRef.current === recognition) {
        restartingRef.current = true;
        setTimeout(() => {
          if (activeRef.current && recognitionRef.current === recognition) {
            restartingRef.current = false;
            try {
              recognition.start();
            } catch {
              addLog('❌ Restart failed');
              stop();
            }
          } else {
            restartingRef.current = false;
          }
        }, 100);
      }
    };

    try {
      recognition.start();
    } catch (err) {
      addLog(`❌ Start failed: ${err}`);
      setStatusMessage('Failed to start');
      setConnecting(false);
    }
  }, [addLog, processResult, resetSilenceTimer, stop]);

  const startRecognition = useCallback(() => {
    addLog(`[PATH] useNative=${useNative}`);
    if (useNative) {
      startNativeRecognition();
    } else {
      startWebRecognition();
    }
  }, [useNative, addLog, startNativeRecognition, startWebRecognition]);

  // ─── Public Start ────────────────────────────────────────────────────────

  const start = useCallback(() => {
    const entries = wordEntriesRef.current;
    if (entries.length === 0) {
      setStatusMessage('No words loaded');
      addLog('ERROR: No words loaded');
      return;
    }

    // Reset state
    setLogs([]);
    confirmedCursorRef.current = 0;
    tentativeCursorRef.current = 0;
    firstMatchDoneRef.current = false;
    processingRef.current = false;
    consecutiveMissesRef.current = 0;
    unmatchedFinalsRef.current = 0;
    searchingRef.current = false;
    verseFloorRef.current = 0;
    if (stuckTimerRef.current) {
      clearTimeout(stuckTimerRef.current);
      stuckTimerRef.current = null;
    }

    const initialStates = new Map<string, WordState>();
    entries.forEach((e, i) => {
      initialStates.set(e.key, i === 0 ? 'current' : 'upcoming');
    });
    setWordStates(initialStates);
    setWordScores(new Map());
    setCurrentWordKey(entries[0].key);
    setStatusMessage('Connecting…');

    addLog(`Starting — ${entries.length} words on page`);
    addLog(`First verse: ${entries[0].verseKey}`);
    currentVerseRef.current = entries[0].verseKey;

    activeRef.current = true;
    setActive(true);
    setConnecting(true);
    playCueTone(880, 0.15);

    // Mute system sounds on Android to suppress speech recognizer clicks
    if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
      try { (window as unknown as { AndroidAudio?: { muteSpeechBeep: () => void } }).AndroidAudio?.muteSpeechBeep(); } catch { /* ignore */ }
    }

    startRecognition();
  }, [addLog, startRecognition]);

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

  // ─── Lifecycle ───────────────────────────────────────────────────────────

  useEffect(() => {
    return () => {
      activeRef.current = false;
      if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
      if (stuckTimerRef.current) clearTimeout(stuckTimerRef.current);
      if (recognitionRef.current) {
        try { recognitionRef.current.abort(); } catch { /* ignore */ }
        recognitionRef.current = null;
      }
    };
  }, []);

  // Track page changes — handle natural page advance (after page complete)
  const wordsIdentityRef = useRef('');
  const pageCompletedRef = useRef(false);

  useEffect(() => {
    const identity = words.length > 0
      ? `${words[0].verseKey}:${words[0].position}|${words.length}`
      : '';
    if (identity === wordsIdentityRef.current) return;
    wordsIdentityRef.current = identity;

    if (active) {
      const entries = wordEntriesRef.current;

      if (pageCompletedRef.current) {
        // Natural page advance after completing previous page — reset for new page
        pageCompletedRef.current = false;
        addLog(`📄 New page loaded (${entries.length} words) — starting fresh`);
        addLog(`  First word: ${entries[0]?.key ?? 'none'}, verse: ${entries[0]?.verseKey ?? 'none'}`);
        confirmedCursorRef.current = 0;
        tentativeCursorRef.current = 0;
        verseFloorRef.current = 0;
        consecutiveMissesRef.current = 0;
        unmatchedFinalsRef.current = 0;
        searchingRef.current = false;
        firstMatchDoneRef.current = true; // Skip anchoring — continuation
        processingRef.current = false;
        if (stuckTimerRef.current) {
          clearTimeout(stuckTimerRef.current);
          stuckTimerRef.current = null;
        }

        // Set word states: first word is current, rest upcoming
        const states = new Map<string, WordState>();
        entries.forEach((e, i) => states.set(e.key, i === 0 ? 'current' : 'upcoming'));
        setWordStates(states);
        setCurrentWordKey(entries[0]?.key ?? null);
        currentVerseRef.current = entries[0]?.verseKey ?? '';
      } else {
        // User swipe — do nothing, ignore the word list change
        addLog(`👆 Swipe detected (${entries.length} words) — cursor unchanged at ${confirmedCursorRef.current}`);
      }
    }
  }, [words, active, addLog]);

  // ─── Toggle Reveal All ──────────────────────────────────────────────────
  const allRevealedRef = useRef(false);

  const toggleRevealAll = useCallback(() => {
    const entries = wordEntriesRef.current;
    if (entries.length === 0) return;
    const cursor = Math.max(confirmedCursorRef.current, tentativeCursorRef.current);

    if (!allRevealedRef.current) {
      // REVEAL: everything visible. Before cursor = revealed, rest = revealed.
      setWordStates(() => {
        const next = new Map<string, WordState>();
        entries.forEach((e) => next.set(e.key, 'revealed'));
        return next;
      });
      allRevealedRef.current = true;
      addLog('👁 Revealed all words');
    } else {
      // HIDE: before cursor = revealed, cursor = current, after = upcoming (hidden)
      setWordStates(() => {
        const next = new Map<string, WordState>();
        entries.forEach((e, i) => {
          if (i < cursor) {
            next.set(e.key, 'revealed');
          } else if (i === cursor) {
            next.set(e.key, 'current');
          } else {
            next.set(e.key, 'upcoming');
          }
        });
        return next;
      });
      allRevealedRef.current = false;
      addLog('🙈 Hidden words after cursor');
    }
  }, [addLog]);

  return {
    active,
    connecting,
    wordStates,
    wordScores,
    currentWordKey,
    statusMessage,
    start,
    stop,
    revealVerse,
    revealNextWord: toggleRevealAll,
    isSupported,
    logs,
  };
}
