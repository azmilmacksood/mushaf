import React, {
  createContext,
  useContext,
  useReducer,
  useCallback,
  useMemo,
} from 'react';
import type { Ayah } from '../api/quran';
import { normalizeArabic, splitVerseWords } from '../utils/arabicNormalize';

// ── Types ────────────────────────────────────────────────────────────────────

export interface WordState {
  arabic: string;
  revealed: boolean;
}

export interface VerseState {
  ayah: Ayah;
  words: WordState[];
}

interface RecitationState {
  verses: VerseState[];
  // Flat index into all words across all verses
  expectedWordIndex: number;
  // Total words
  totalWords: number;
}

type Action =
  | { type: 'LOAD_AYAHS'; ayahs: Ayah[] }
  | { type: 'REVEAL_NEXT_WORD' }
  | { type: 'RESET' }
  | { type: 'REVEAL_WORD_AT'; globalIndex: number };

// ── Helpers ──────────────────────────────────────────────────────────────────

function buildVerses(ayahs: Ayah[]): VerseState[] {
  return ayahs.map((ayah) => ({
    ayah,
    words: splitVerseWords(ayah.text).map((w) => ({ arabic: w, revealed: false })),
  }));
}

function countWords(verses: VerseState[]) {
  return verses.reduce((acc, v) => acc + v.words.length, 0);
}

function revealWordAt(verses: VerseState[], globalIndex: number): VerseState[] {
  let idx = 0;
  return verses.map((verse) => ({
    ...verse,
    words: verse.words.map((word) => {
      const isTarget = idx === globalIndex;
      idx++;
      return isTarget ? { ...word, revealed: true } : word;
    }),
  }));
}

// ── Reducer ──────────────────────────────────────────────────────────────────

function reducer(state: RecitationState, action: Action): RecitationState {
  switch (action.type) {
    case 'LOAD_AYAHS': {
      const verses = buildVerses(action.ayahs);
      return {
        verses,
        expectedWordIndex: 0,
        totalWords: countWords(verses),
      };
    }
    case 'REVEAL_NEXT_WORD': {
      if (state.expectedWordIndex >= state.totalWords) return state;
      const newVerses = revealWordAt(state.verses, state.expectedWordIndex);
      return {
        ...state,
        verses: newVerses,
        expectedWordIndex: state.expectedWordIndex + 1,
      };
    }
    case 'REVEAL_WORD_AT': {
      const newVerses = revealWordAt(state.verses, action.globalIndex);
      const nextExpected = Math.max(state.expectedWordIndex, action.globalIndex + 1);
      return {
        ...state,
        verses: newVerses,
        expectedWordIndex: nextExpected,
      };
    }
    case 'RESET': {
      const verses = state.verses.map((verse) => ({
        ...verse,
        words: verse.words.map((word) => ({ ...word, revealed: false })),
      }));
      return { ...state, verses, expectedWordIndex: 0 };
    }
    default:
      return state;
  }
}

// ── Context ──────────────────────────────────────────────────────────────────

interface RecitationContextValue {
  state: RecitationState;
  loadAyahs: (ayahs: Ayah[]) => void;
  handleSpokenWord: (word: string) => void;
  reset: () => void;
  revealWordManually: (globalIndex: number) => void;
  /** Global word index for a given (verseIdx, wordIdx) pair */
  globalIndex: (verseIdx: number, wordIdx: number) => number;
}

const RecitationContext = createContext<RecitationContextValue | null>(null);

const INITIAL_STATE: RecitationState = {
  verses: [],
  expectedWordIndex: 0,
  totalWords: 0,
};

export function RecitationProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, INITIAL_STATE);

  const loadAyahs = useCallback((ayahs: Ayah[]) => {
    dispatch({ type: 'LOAD_AYAHS', ayahs });
  }, []);

  const reset = useCallback(() => {
    dispatch({ type: 'RESET' });
  }, []);

  const revealWordManually = useCallback((gi: number) => {
    dispatch({ type: 'REVEAL_WORD_AT', globalIndex: gi });
  }, []);

  // Build a per-verse word-offset table for fast global index lookup
  const verseWordOffsets = useMemo(() => {
    const offsets: number[] = [];
    let cumulative = 0;
    state.verses.forEach((v) => {
      offsets.push(cumulative);
      cumulative += v.words.length;
    });
    return offsets;
  }, [state.verses]);

  const globalIndex = useCallback(
    (verseIdx: number, wordIdx: number) => {
      return (verseWordOffsets[verseIdx] ?? 0) + wordIdx;
    },
    [verseWordOffsets]
  );

  const handleSpokenWord = useCallback(
    (spokenWord: string) => {
      const { verses, expectedWordIndex, totalWords } = state;
      if (expectedWordIndex >= totalWords) return;

      const normalized = normalizeArabic(spokenWord);
      if (!normalized) return;

      // Check a small look-ahead window (±2 words) for tolerance
      const WINDOW = 3;
      for (let offset = 0; offset < WINDOW; offset++) {
        const idx = expectedWordIndex + offset;
        if (idx >= totalWords) break;

        // Find which verse/word this global index maps to
        let remaining = idx;
        for (const verse of verses) {
          if (remaining < verse.words.length) {
            const expected = normalizeArabic(verse.words[remaining].arabic);
            if (expected === normalized) {
              dispatch({ type: 'REVEAL_WORD_AT', globalIndex: idx });
              return;
            }
            break;
          }
          remaining -= verse.words.length;
        }
      }
    },
    [state]
  );

  const value = useMemo(
    () => ({ state, loadAyahs, handleSpokenWord, reset, revealWordManually, globalIndex }),
    [state, loadAyahs, handleSpokenWord, reset, revealWordManually, globalIndex]
  );

  return (
    <RecitationContext.Provider value={value}>
      {children}
    </RecitationContext.Provider>
  );
}

export function useRecitation() {
  const ctx = useContext(RecitationContext);
  if (!ctx) throw new Error('useRecitation must be used within RecitationProvider');
  return ctx;
}
