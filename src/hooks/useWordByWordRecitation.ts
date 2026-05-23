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
import { normalizeArabic, normalizeArabicStrict } from '../utils/arabicNormalization';
import { levenshteinSimilarity } from '../utils/verseMatcher';
import { AzureSpeechClient, type SpeechResult, type PronunciationWordResult } from '../api/azureSpeech';
import { searchQuran } from '../api/quran';

/** Play a short cue tone using Web Audio API */
function playCueTone(frequency: number, duration: number, volume = 0.3) {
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

const DEFAULT_THRESHOLD = 0.55;
const STUCK_MIN_DURATION_MS = 800;
const SILENCE_AUTO_STOP_MS = 10000;
const RECOVERY_MISS_COUNT = 3;       // After N consecutive misses, attempt local re-anchor
const FINAL_SPOKEN_WINDOW = 6;       // Max spoken words to use from final results
const INTERIM_SPOKEN_WINDOW = 2;     // Max spoken words to use from interim results

// ─── Muqattaʿat (disconnected letters) ──────────────────────────────────────
// Written form → spoken forms (letter names as Azure STT might output)
const MUQATTAAT: Record<string, string[]> = {
  'الم': ['الف لام ميم', 'الف لم ميم'],
  'المص': ['الف لام ميم صاد'],
  'الر': ['الف لام را', 'الف لام را'],
  'المر': ['الف لام ميم را'],
  'كهيعص': ['كاف ها يا عين صاد'],
  'طه': ['طا ها', 'طاها'],
  'طسم': ['طا سين ميم'],
  'طس': ['طا سين'],
  'يس': ['يا سين', 'ياسين'],
  'ص': ['صاد'],
  'حم': ['حا ميم'],
  'عسق': ['عين سين قاف'],
  'ق': ['قاف'],
  'ن': ['نون'],
};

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

/**
 * Two-tier similarity: try strict first, fall back to loose.
 * Returns the best score from either tier.
 */
function computeTieredSimilarity(
  spokenStrict: string,
  spokenLoose: string,
  entry: WordEntry,
): number {
  // Strict tier (hamza preserved)
  const strictSim = computeSimilarity(spokenStrict, entry.textNormalizedStrict);
  // Loose tier (hamza removed)
  const looseSim = computeSimilarity(spokenLoose, entry.textNormalized);
  return Math.max(strictSim, looseSim);
}

/**
 * Check if spoken text matches a muqattaat entry.
 */
function checkMuqattaat(spokenFull: string, entry: WordEntry): boolean {
  const muqForms = MUQATTAAT[entry.textNormalized] || MUQATTAAT[entry.textNormalizedStrict];
  if (!muqForms) return false;
  const spokenNorm = spokenFull.trim();
  for (const form of muqForms) {
    if (levenshteinSimilarity(spokenNorm, form) >= 0.75) return true;
  }
  return false;
}

// ─── Key Helper ──────────────────────────────────────────────────────────────

export function getWordStateKey(verseKey: string, position: number): string {
  return `${verseKey}:${position}`;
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
  const consecutiveMissesRef = useRef(0); // for recovery re-anchoring
  const pageTransitionRef = useRef(false); // soft re-anchor after page change
  const unmatchedFinalsRef = useRef(0); // finals that couldn't anchor on this page
  const searchingRef = useRef(false); // prevent duplicate searches
  const currentVerseRef = useRef<string>(''); // current verse for PA reference text

  const addLog = useCallback((msg: string) => {
    const ts = new Date().toLocaleTimeString('en-GB', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    console.log(`[Hifz] ${msg}`);
    setLogs(prev => [...prev.slice(-100), `${ts} ${msg}`]);
  }, []);

  const isSupported = true;

  /** Track which verse cursor is on (for logging) */
  const updateVerseReference = useCallback((cursor: number) => {
    const entries = wordEntriesRef.current;
    if (cursor >= entries.length) return;

    const verseKey = entries[cursor].verseKey;
    if (verseKey === currentVerseRef.current) return; // same verse, no change

    currentVerseRef.current = verseKey;
    addLog(`📖 Now on verse ${verseKey}`);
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

  /**
   * Align spoken words against expected words starting at cursor.
   * STRICT SEQUENTIAL: only matches at the exact cursor position.
   * No skipping, no forward jumps — pure karaoke progression.
   * 
   * Uses two-tier matching: strict normalization first, loose as fallback.
   * Combined match uses its own threshold based on combined length.
   * Lenient fallback restricted to long words only.
   */
  const alignWindow = useCallback((
    spokenWords: string[],
    spokenWordsStrict: string[],
    entries: WordEntry[],
    startCursor: number,
    isFinal: boolean,
    fullSpokenText?: string,
  ): { newCursor: number; batch: Map<string, WordState>; matched: boolean } => {
    const batch = new Map<string, WordState>();
    let cursor = startCursor;
    let matched = false;

    for (let i = 0; i < spokenWords.length; i++) {
      if (cursor >= entries.length) break;
      const spoken = spokenWords[i];
      const spokenStrict = spokenWordsStrict[i] || spoken;

      const expected = entries[cursor];
      const dynThreshold = getThreshold(expected.textNormalized, threshold);

      // Check muqattaat (disconnected letters) first
      if (fullSpokenText && checkMuqattaat(fullSpokenText, expected)) {
        if (cursor > 0) batch.set(entries[cursor - 1].key, 'revealed');
        batch.set(expected.key, 'correct');
        cursor++;
        matched = true;
        continue;
      }

      // Two-tier similarity
      const similarity = computeTieredSimilarity(spokenStrict, spoken, expected);

      // Combined match: spoken = current + next merged (e.g., "ولم" = "و" + "لم")
      let combinedSim = 0;
      if (cursor + 1 < entries.length) {
        const combinedLoose = expected.textNormalized + entries[cursor + 1].textNormalized;
        const combinedStrict = expected.textNormalizedStrict + entries[cursor + 1].textNormalizedStrict;
        const combinedThreshold = getThreshold(combinedLoose, threshold); // Fix #9: use combined length
        const sim1 = computeSimilarity(spoken, combinedLoose);
        const sim2 = computeSimilarity(spokenStrict, combinedStrict);
        combinedSim = Math.max(sim1, sim2);
        if (combinedSim >= combinedThreshold && cursor + 1 < entries.length) {
          if (cursor > 0) batch.set(entries[cursor - 1].key, 'revealed');
          batch.set(expected.key, 'correct');
          batch.set(entries[cursor + 1].key, 'correct');
          cursor += 2;
          matched = true;
          continue;
        }
      }

      if (similarity >= dynThreshold) {
        if (cursor > 0) batch.set(entries[cursor - 1].key, 'revealed');
        batch.set(expected.key, 'correct');
        cursor++;
        matched = true;
      } else if (isFinal && expected.textNormalized.length >= 5 && similarity >= Math.max(0.50, dynThreshold - 0.10)) {
        // Fix #2: Lenient fallback restricted to long words (≥5 chars)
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

  /**
   * Process pronunciation assessment results — uses Azure's per-word accuracy scores
   * directly instead of our fuzzy matching. Much more accurate for known reference text.
   */
  const processPronunciationResult = useCallback((pronunciationWords: PronunciationWordResult[]) => {
    const entries = wordEntriesRef.current;
    if (entries.length === 0) return;

    const cursor = confirmedCursorRef.current;
    if (cursor >= entries.length) return;

    // If user has revealed all words, still advance cursor but don't change display states
    const skipStateUpdates = allRevealedRef.current;

    const batch = new Map<string, WordState>();
    let newCursor = cursor;
    let lastCorrectIdx = -1;
    const PA_THRESHOLD = 80;

    // Azure PA returns words aligned to our full-page reference text (indexed by position).
    // In continuous recognition, each segment has spoken words (duration > 0) scattered
    // in the array. Azure may misalign duplicate words to earlier positions.
    // Strategy: process from cursor position, find the last spoken word to know boundaries,
    // treat gaps (duration=0) between spoken words as omissions.
    const details: string[] = [];

    // Find the last spoken word index in the full result
    let lastSpokenIdx = -1;
    for (let i = pronunciationWords.length - 1; i >= 0; i--) {
      if (pronunciationWords[i].duration > 0) { lastSpokenIdx = i; break; }
    }

    if (lastSpokenIdx < 0) {
      addLog(`⚠️ PA result has no spoken words (all duration=0)`);
      return;
    }

    // If last spoken word is before our cursor, nothing new for us
    if (lastSpokenIdx < cursor) {
      addLog(`⚠️ PA spoken words end at idx ${lastSpokenIdx}, cursor at ${cursor} — ignoring`);
      return;
    }

    // Process from cursor position. Use gap detection to find end of spoken section:
    // 3+ consecutive duration=0 words indicates end of actual speech.
    // This prevents Azure's misalignment of repeated words from advancing too far.
    const MAX_GAP = 3;
    let consecutiveZero = 0;

    for (let i = cursor; i < pronunciationWords.length && i <= lastSpokenIdx; i++) {
      const pw = pronunciationWords[i];
      if (newCursor >= entries.length) break;

      if (pw.errorType === 'Insertion') {
        details.push(`  [+] "${pw.word}" — insertion (extra word, skipped)`);
        continue;
      }

      if (pw.duration === 0) {
        consecutiveZero++;
        if (consecutiveZero >= MAX_GAP) {
          // Hit a gap — this is likely the end of the spoken section
          // Undo the omissions we marked for this gap
          for (let j = 0; j < MAX_GAP - 1; j++) {
            const undoIdx = newCursor - (MAX_GAP - 1) + j;
            if (undoIdx >= 0 && undoIdx < entries.length) {
              batch.delete(entries[undoIdx].key);
            }
          }
          newCursor -= (MAX_GAP - 1); // back up cursor
          details.push(`  [${newCursor}] ⏹ gap of ${MAX_GAP} silent words — stopping`);
          break;
        }
        details.push(`  [${newCursor}] ⊘ "${pw.word}" dur=0 — omission within spoken section`);
        batch.set(entries[newCursor].key, 'revealed');
        newCursor++;
        continue;
      }

      // Reset gap counter on spoken word
      consecutiveZero = 0;

      const expected = entries[newCursor].textNormalized;
      if (pw.errorType === 'Omission') {
        // Word was expected but not spoken — mark as revealed and advance
        details.push(`  [${newCursor}] ⊘ expected="${expected}" — omission (skipped by speaker)`);
        batch.set(entries[newCursor].key, 'revealed');
        newCursor++;
        continue;
      }

      // errorType is 'None' or 'Mispronunciation'
      const matched = pw.accuracyScore >= PA_THRESHOLD;
      const symbol = matched ? '✓' : '✗';
      const reason = matched
        ? `acc=${pw.accuracyScore} ≥ ${PA_THRESHOLD} → MATCH`
        : `acc=${pw.accuracyScore} < ${PA_THRESHOLD} → below threshold`;
      details.push(`  [${newCursor}] ${symbol} "${pw.word}" vs "${expected}" | ${reason} | err=${pw.errorType}`);

      if (matched) {
        batch.set(entries[newCursor].key, 'correct');
        lastCorrectIdx = newCursor;
        newCursor++;
      } else {
        // Below threshold — still advance but mark as revealed
        batch.set(entries[newCursor].key, 'revealed');
        newCursor++;
      }
    }

    // Log detailed word-by-word results
    if (details.length > 0) {
      addLog(`📋 PA details (cursor ${cursor}→${newCursor}, threshold=${PA_THRESHOLD}):`);
      for (const d of details) addLog(d);
    }

    // Only keep the LAST correct word green; all prior correct become revealed
    if (!skipStateUpdates) {
      if (lastCorrectIdx >= 0) {
        for (const [key, state] of batch) {
          if (state === 'correct' && key !== entries[lastCorrectIdx].key) {
            batch.set(key, 'revealed');
          }
        }
        // Also clear any previously green words in wordStates
        setWordStates(prev => {
          const next = new Map(prev);
          for (const [key, state] of next) {
            if (state === 'correct') next.set(key, 'revealed');
          }
          batch.forEach((state, key) => next.set(key, state));
          if (newCursor < entries.length) next.set(entries[newCursor].key, 'current');
          return next;
        });
      } else if (newCursor > cursor) {
        if (newCursor < entries.length) {
          batch.set(entries[newCursor].key, 'current');
        }
        setWordStates(prev => {
          const next = new Map(prev);
          batch.forEach((state, key) => next.set(key, state));
          return next;
        });
      }
    } else if (lastCorrectIdx >= 0) {
      // Revealed mode: only show last correct word as green, keep everything else 'revealed'
      setWordStates(prev => {
        const next = new Map(prev);
        for (const [key, state] of next) {
          if (state === 'correct') next.set(key, 'revealed');
        }
        next.set(entries[lastCorrectIdx].key, 'correct');
        return next;
      });
    }

    if (newCursor > cursor) {
      confirmedCursorRef.current = newCursor;
      tentativeCursorRef.current = newCursor;
      consecutiveMissesRef.current = 0;

      // Update PA reference text if cursor moved to a new verse
      updateVerseReference(newCursor);

      if (stuckTimerRef.current) {
        clearTimeout(stuckTimerRef.current);
        stuckTimerRef.current = null;
      }

      if (newCursor < entries.length) {
        setCurrentWordKey(entries[newCursor].key);
      } else {
        addLog('🎉 Page complete!');
        setStatusMessage('✓ Page complete!');
        onPageComplete?.();
      }

      const correct = pronunciationWords.filter(w => w.duration > 0 && w.errorType !== 'Insertion' && w.accuracyScore >= PA_THRESHOLD).length;
      const total = pronunciationWords.filter(w => w.duration > 0 && w.errorType !== 'Insertion').length;
      addLog(`📊 Summary: ${correct}/${total} words matched (cursor now at ${newCursor})`);
    }
  }, [onPageComplete, addLog, updateVerseReference]);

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

      // ── Pronunciation Assessment path: use per-word scores directly ──
      if (isFinal && result.pronunciationWords && result.pronunciationWords.length > 0) {
        addLog(`✓ [PA ${result.pronunciationWords.length}w] "${text}"`);

        // ── Wrong-page detection (only at the beginning of recitation) ──
        // If first PA result has NO spoken words with decent accuracy,
        // the user is likely reciting from a different part of the Quran.
        if (!firstMatchDoneRef.current) {
          const spokenWords = result.pronunciationWords.filter(w => w.duration > 0);
          const goodWords = spokenWords.filter(w => w.accuracyScore >= 30);

          if (spokenWords.length >= 2 && goodWords.length === 0) {
            // Total mismatch — user is reciting from a different page
            unmatchedFinalsRef.current++;
            addLog(`  ⚠️ PA mismatch: ${spokenWords.length} spoken words, 0 matched (attempt ${unmatchedFinalsRef.current})`);

            if (unmatchedFinalsRef.current >= 2 && !searchingRef.current && onNavigateToVerse) {
              // Stop current PA session and restart in search mode (no PA)
              searchingRef.current = true;
              setStatusMessage('Wrong page — searching…');
              addLog('🔍 Restarting without PA to identify verse…');

              const client = clientRef.current;
              if (client) {
                client.stop();
                clientRef.current = null;
              }

              // Start a new session without PA to get raw STT
              const searchClient = new AzureSpeechClient();
              clientRef.current = searchClient;
              searchClient.start({
                onStarted: () => {
                  addLog('🎤 Search mode — listening for verse…');
                  setStatusMessage('Recite again — identifying verse…');
                },
                onResult: (searchResult) => {
                  if (!activeRef.current || !searchResult.isFinal) return;
                  if (!searchResult.text || searchResult.text.trim().length < 3) return;

                  addLog(`🔍 Searching: "${searchResult.text}"`);
                  setStatusMessage('Searching Quran…');

                  // Stop the search client immediately — we only need one result
                  searchClient.stop();
                  clientRef.current = null;

                  searchQuran(searchResult.text).then(({ results, totalResults }) => {
                    if (!activeRef.current) return;
                    if (totalResults > 0 && results.length > 0) {
                      const match = results[0];
                      addLog(`🎯 Found: ${match.verseKey} — navigating`);
                      setStatusMessage(`Found ${match.verseKey} — navigating…`);
                      onNavigateToVerse(match.verseKey);
                    } else {
                      addLog('❌ No matching verse found');
                      setStatusMessage('No match — tap Recite to restart');
                      searchingRef.current = false;
                      activeRef.current = false;
                      setActive(false);
                    }
                  }).catch((err) => {
                    addLog(`❌ Search error: ${err.message}`);
                    searchingRef.current = false;
                  });
                },
                onError: (error) => {
                  addLog(`❌ Search mode error: ${error}`);
                  searchingRef.current = false;
                },
                onStopped: () => {
                  // Search session ended
                },
              }, { expectedPhrases: [] }); // No PA, no reference text
            }
            return;
          }

          // Words matched — mark anchoring as done
          firstMatchDoneRef.current = true;
          pageTransitionRef.current = false;
          unmatchedFinalsRef.current = 0;
          searchingRef.current = false;
        }
        processPronunciationResult(result.pronunciationWords);
        return;
      }

      // ── Fallback: fuzzy matching for interim results or non-PA mode ──
      const normalizedLoose = normalizeArabic(text);
      const normalizedStrict = normalizeArabicStrict(text);
      if (!normalizedLoose) return;

      const spokenWordsLoose = normalizedLoose.split(/\s+/).filter(w => w.length > 0);
      const spokenWordsStrict = normalizedStrict.split(/\s+/).filter(w => w.length > 0);
      if (spokenWordsLoose.length === 0) return;

      // Only log finals (interims logged only on match/stuck to reduce noise)
      if (isFinal) addLog(`✓ [${spokenWordsLoose.length}w] "${text}"`);

      // ── Phase 1: Initial anchoring (or soft re-anchor after page transition) ──
      if (!firstMatchDoneRef.current || pageTransitionRef.current) {
        const isPageTransition = pageTransitionRef.current;
        let bestPos = -1;

        // For page transitions, prefer position 0 but allow scanning
        const scanStart = 0;
        const scanEnd = entries.length;

        // 3-word anchor (most reliable)
        if (spokenWordsLoose.length >= 3) {
          for (let i = scanStart; i <= scanEnd - 3; i++) {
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
          for (let i = scanStart; i <= scanEnd - 2; i++) {
            const s1 = computeTieredSimilarity(spokenWordsStrict[0], spokenWordsLoose[0], entries[i]);
            const s2 = computeTieredSimilarity(spokenWordsStrict[1], spokenWordsLoose[1], entries[i + 1]);
            if (s1 >= getThreshold(entries[i].textNormalized, threshold) &&
                s2 >= getThreshold(entries[i + 1].textNormalized, threshold)) {
              bestPos = i;
              break;
            }
          }
        }

        // Single long word (5+ chars)
        if (bestPos < 0 && spokenWordsLoose[0].length >= 5) {
          for (let i = scanStart; i < scanEnd; i++) {
            if (entries[i].textNormalized.length >= 5) {
              const sim = computeTieredSimilarity(spokenWordsStrict[0], spokenWordsLoose[0], entries[i]);
              if (sim >= 0.80) {
                bestPos = i;
                break;
              }
            }
          }
        }

        if (bestPos < 0) {
          // Track unmatched final results during anchoring
          if (isFinal && !firstMatchDoneRef.current && spokenWordsLoose.length >= 2) {
            unmatchedFinalsRef.current++;
            addLog(`  ⚠️ No match on page (attempt ${unmatchedFinalsRef.current})`);

            // After 2 unmatched finals with sufficient words, search the Quran
            if (unmatchedFinalsRef.current >= 2 && !searchingRef.current && onNavigateToVerse) {
              searchingRef.current = true;
              setStatusMessage('Searching Quran…');
              addLog(`🔍 Searching Quran for: "${text}"`);

              searchQuran(text).then(({ results, totalResults }) => {
                if (!activeRef.current) return; // stopped while searching
                if (totalResults > 0 && results.length > 0) {
                  const match = results[0];
                  addLog(`🎯 Found: ${match.verseKey} — navigating`);
                  setStatusMessage(`Found ${match.verseKey} — navigating…`);
                  onNavigateToVerse(match.verseKey);
                } else {
                  addLog('❌ No matching verse found in Quran');
                  setStatusMessage('No match found — try again');
                  searchingRef.current = false;
                }
              }).catch((err) => {
                addLog(`❌ Search error: ${err.message}`);
                searchingRef.current = false;
              });
            }
          }
          return;
        }

        addLog(`  🎯 ${isPageTransition ? 'Re-anchored' : 'Anchored'} at position ${bestPos}`);
        pageTransitionRef.current = false;
        const { newCursor, batch } = alignWindow(spokenWordsLoose, spokenWordsStrict, entries, bestPos, isFinal, normalizedLoose);

        // Reveal everything before anchor
        for (let j = 0; j < bestPos; j++) {
          batch.set(entries[j].key, 'revealed');
        }
        if (newCursor < entries.length) {
          batch.set(entries[newCursor].key, 'current');
        }

        // Enforce: only last correct word stays green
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
          setWordStates(prev => {
            const next = new Map(prev);
            for (const [key, state] of next) {
              if (state === 'correct') next.set(key, 'revealed');
            }
            batch.forEach((state, key) => next.set(key, state));
            return next;
          });
        } else if (lastCorrectKey) {
          setWordStates(prev => {
            const next = new Map(prev);
            for (const [key, state] of next) {
              if (state === 'correct') next.set(key, 'revealed');
            }
            next.set(lastCorrectKey, 'correct');
            return next;
          });
        }

        confirmedCursorRef.current = isFinal ? newCursor : bestPos;
        tentativeCursorRef.current = newCursor;
        firstMatchDoneRef.current = true;
        consecutiveMissesRef.current = 0;
        unmatchedFinalsRef.current = 0;
        searchingRef.current = false;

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
      // Fix #1: Use confirmed cursor for finals, tentative only for interims
      const baseCursor = isFinal
        ? confirmedCursorRef.current
        : Math.max(confirmedCursorRef.current, tentativeCursorRef.current);
      if (baseCursor >= entries.length) return;

      // Fix #4: Use longer window for finals, shorter for interims
      const windowSize = isFinal ? FINAL_SPOKEN_WINDOW : INTERIM_SPOKEN_WINDOW;
      const spokenWindowLoose = spokenWordsLoose.slice(-windowSize);
      const spokenWindowStrict = spokenWordsStrict.slice(-windowSize);

      const { newCursor, batch, matched } = alignWindow(
        spokenWindowLoose, spokenWindowStrict, entries, baseCursor, isFinal, normalizedLoose
      );

      if (matched) {
        consecutiveMissesRef.current = 0; // Reset miss counter

        if (newCursor < entries.length && !allRevealedRef.current) {
          batch.set(entries[newCursor].key, 'current');
        }

        // Enforce: only the last correct word in batch stays green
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
          setWordStates(prev => {
            const next = new Map(prev);
            // Clear any prior green words
            for (const [key, state] of next) {
              if (state === 'correct') next.set(key, 'revealed');
            }
            batch.forEach((state, key) => next.set(key, state));
            return next;
          });
        } else if (lastCorrectKey) {
          setWordStates(prev => {
            const next = new Map(prev);
            for (const [key, state] of next) {
              if (state === 'correct') next.set(key, 'revealed');
            }
            next.set(lastCorrectKey, 'correct');
            return next;
          });
        }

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
      } else if (isFinal) {
        consecutiveMissesRef.current++;

        // Fix #5 & #10: Recovery re-anchoring after N consecutive misses
        if (consecutiveMissesRef.current >= RECOVERY_MISS_COUNT && spokenWordsLoose.length >= 2) {
          // Search local window around confirmed cursor (±5 positions)
          const searchStart = Math.max(0, confirmedCursorRef.current - 3);
          const searchEnd = Math.min(entries.length - 1, confirmedCursorRef.current + 5);
          let recoveryPos = -1;

          // Require 2+ consecutive word matches for recovery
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

          if (recoveryPos >= 0 && recoveryPos !== confirmedCursorRef.current) {
            addLog(`  🔄 Recovery re-anchor at position ${recoveryPos} (after ${consecutiveMissesRef.current} misses)`);
            consecutiveMissesRef.current = 0;

            const { newCursor: recCursor, batch: recBatch } = alignWindow(
              spokenWordsLoose, spokenWordsStrict, entries, recoveryPos, isFinal, normalizedLoose
            );

            // Reveal skipped words
            for (let j = confirmedCursorRef.current; j < recoveryPos; j++) {
              recBatch.set(entries[j].key, 'revealed');
            }
            if (recCursor < entries.length && !allRevealedRef.current) {
              recBatch.set(entries[recCursor].key, 'current');
            }

            // Enforce single green word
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
              setWordStates(prev => {
                const next = new Map(prev);
                for (const [key, state] of next) {
                  if (state === 'correct') next.set(key, 'revealed');
                }
                recBatch.forEach((state, key) => next.set(key, state));
                return next;
              });
            } else if (lastCorrectKey) {
              setWordStates(prev => {
                const next = new Map(prev);
                for (const [key, state] of next) {
                  if (state === 'correct') next.set(key, 'revealed');
                }
                next.set(lastCorrectKey, 'correct');
                return next;
              });
            }

            confirmedCursorRef.current = recCursor;
            tentativeCursorRef.current = recCursor;

            if (recCursor < entries.length) {
              setCurrentWordKey(entries[recCursor].key);
            } else {
              addLog('🎉 Page complete!');
              setStatusMessage('✓ Page complete!');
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
            addLog(`  ⚠ stuck — blinking word [${baseCursor}]`);
            stuckTimerRef.current = setTimeout(() => {
              stuckTimerRef.current = null;
            }, STUCK_MIN_DURATION_MS);
          }
        }
      }
    } finally {
      processingRef.current = false;
    }
  }, [threshold, alignWindow, onPageComplete, onNavigateToVerse, addLog, processPronunciationResult]);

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
    setConnecting(false);
    pageTransitionRef.current = false;
    consecutiveMissesRef.current = 0;
    if (clientRef.current) {
      clientRef.current.stop();
      clientRef.current = null;
    }
    setStatusMessage('');
    setCurrentWordKey(null);
    // Don't clear wordStates — keep progress visible while versesHidden
    playCueTone(440, 0.2); // Low tone = stopped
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
    consecutiveMissesRef.current = 0;
    pageTransitionRef.current = false;
    unmatchedFinalsRef.current = 0;
    searchingRef.current = false;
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
    setConnecting(true);

    // Build phrase hints from expected words (unique, for Azure phrase list)
    const expectedPhrases = [...new Set(entries.map(e => e.textNormalized))];

    // Build reference text for Pronunciation Assessment (all page words)
    // Azure continuous recognition needs the full reference upfront
    const referenceText = entries.map(e => e.textNormalized).join(' ');
    currentVerseRef.current = entries[0].verseKey;
    addLog(`📖 Starting with ${entries.length} words, first verse: ${entries[0].verseKey}`);

    client.start({
      onStarted: () => {
        addLog(`🎤 Azure session started (Pronunciation Assessment)`);
        setStatusMessage('Listening…');
        setConnecting(false);
        resetSilenceTimer();
        playCueTone(880, 0.15); // High tone = ready
      },
      onResult: (speechResult) => {
        if (!activeRef.current) return;
        resetSilenceTimer();
        processResult(speechResult);
      },
      onError: (error) => {
        addLog(`❌ Error: ${error}`);
        setStatusMessage(`Error: ${error}`);
        setConnecting(false);
      },
      onStopped: () => {
        addLog('Session stopped');
        clearSilenceTimer();
        if (activeRef.current) {
          setStatusMessage('Disconnected — tap Recite to restart');
          activeRef.current = false;
          setActive(false);
          clientRef.current = null;
          setWordStates(new Map());
        }
      },
    }, { expectedPhrases, referenceText });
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
      addLog(`Page changed — seamless PA handoff (${words.length} words)`);
      confirmedCursorRef.current = 0;
      tentativeCursorRef.current = 0;
      consecutiveMissesRef.current = 0;
      unmatchedFinalsRef.current = 0;
      searchingRef.current = false;
      lastSequenceRef.current = 0;
      firstMatchDoneRef.current = false;
      processingRef.current = false;
      pageTransitionRef.current = false;
      allRevealedRef.current = false;
      if (stuckTimerRef.current) {
        clearTimeout(stuckTimerRef.current);
        stuckTimerRef.current = null;
      }

      const entries = wordEntriesRef.current;

      // Show all words initially on new page (so user sees what's coming)
      // then hide them after a brief preview period
      const previewStates = new Map<string, WordState>();
      entries.forEach((e) => {
        previewStates.set(e.key, 'revealed');
      });
      setWordStates(previewStates);
      setCurrentWordKey(entries[0]?.key ?? null);

      // After 2s preview, hide words and set first as current
      setTimeout(() => {
        const freshEntries = wordEntriesRef.current;
        const cursor = confirmedCursorRef.current;
        const hideStates = new Map<string, WordState>();
        freshEntries.forEach((e, i) => {
          if (i < cursor) {
            hideStates.set(e.key, 'revealed');
          } else if (i === cursor) {
            hideStates.set(e.key, 'current');
          } else {
            hideStates.set(e.key, 'upcoming');
          }
        });
        setWordStates(hideStates);
      }, 2000);

      // Stop old client and start fresh one with new page's reference text.
      // Connection takes ~150ms which is covered by the 2s word preview period.
      const oldClient = clientRef.current;
      if (oldClient) {
        oldClient.stop();
        clientRef.current = null;
      }

      const newClient = new AzureSpeechClient();
      clientRef.current = newClient;

      const expectedPhrases = [...new Set(entries.map(e => e.textNormalized))];
      const referenceText = entries.map(e => e.textNormalized).join(' ');
      currentVerseRef.current = entries[0]?.verseKey ?? '';

      addLog(`📖 New page: ${entries.length} words, first verse: ${entries[0]?.verseKey}`);

      newClient.start({
        onStarted: () => {
          addLog('🎤 New PA session connected');
          setStatusMessage('Listening…');
          resetSilenceTimer();
        },
        onResult: (speechResult) => {
          if (!activeRef.current) return;
          if (clientRef.current !== newClient) return;
          resetSilenceTimer();
          processResult(speechResult);
        },
        onError: (error) => {
          addLog(`❌ Error: ${error}`);
          setStatusMessage(`Error: ${error}`);
        },
        onStopped: () => {
          if (clientRef.current !== newClient) return;
          addLog('Session stopped');
          clearSilenceTimer();
          if (activeRef.current) {
            setStatusMessage('Disconnected — tap Recite to restart');
            activeRef.current = false;
            setActive(false);
            clientRef.current = null;
            setWordStates(new Map());
          }
        },
      }, { expectedPhrases, referenceText });
    }
  }, [words, active, addLog, processResult, resetSilenceTimer, clearSilenceTimer]);

  // Toggle: first tap reveals all words on page, second tap hides words after cursor
  const allRevealedRef = useRef(false);
  const toggleRevealAll = useCallback(() => {
    const entries = wordEntriesRef.current;
    if (entries.length === 0) return;
    const cursor = confirmedCursorRef.current;

    if (!allRevealedRef.current) {
      // Reveal entire page
      setWordStates(prev => {
        const next = new Map(prev);
        entries.forEach((e) => {
          const s = next.get(e.key);
          if (!s || s === 'upcoming' || s === 'current') {
            next.set(e.key, 'revealed');
          }
        });
        return next;
      });
      allRevealedRef.current = true;
      addLog('👁 Revealed all words');
    } else {
      // Hide words from cursor onward again
      setWordStates(prev => {
        const next = new Map(prev);
        entries.forEach((e, i) => {
          if (i < cursor) {
            // Keep already-recited words visible
            const s = next.get(e.key);
            if (!s || s === 'upcoming') next.set(e.key, 'revealed');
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
