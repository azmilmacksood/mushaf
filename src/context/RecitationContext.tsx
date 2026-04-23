import React, {
  createContext,
  useContext,
  useReducer,
  useCallback,
  useMemo,
} from 'react';
import type { Ayah } from '../api/quran';
import { normalizeArabic } from '../utils/arabicNormalize';

// ── Types ────────────────────────────────────────────────────────────────────

export interface DisplayToken {
  text: string;
  code_v2: string;           // QCF v2 glyph character
  line_number: number;
  page_number: number;
  char_type: 'word' | 'end' | 'pause';
  chapterNumber: number;
  verseNumber: number;
  verseKey: string;
  wordPosition: number;
  /** Index into the recitationWords array, or null for non-recitable tokens */
  recitationIndex: number | null;
  revealed: boolean;
}

interface RecitationState {
  tokens: DisplayToken[];
  /** Index into recitable words only (char_type === 'word') */
  expectedRecitationIndex: number;
  totalRecitableWords: number;
  revealedCount: number;
}

type Action =
  | { type: 'LOAD_AYAHS'; ayahs: Ayah[] }
  | { type: 'REVEAL_RECITATION_WORD'; recitationIndex: number }
  | { type: 'RESET' };

// ── Helpers ──────────────────────────────────────────────────────────────────

function buildTokens(ayahs: Ayah[]): DisplayToken[] {
  const tokens: DisplayToken[] = [];
  let recitationIdx = 0;
  for (const ayah of ayahs) {
    const chNum = parseInt(ayah.verse_key.split(':')[0], 10);
    for (const word of ayah.words) {
      const isRecitable = word.char_type_name === 'word';
      tokens.push({
        text: word.text_uthmani,
        code_v2: word.code_v2,
        line_number: word.line_number,
        page_number: word.page_number,
        char_type: word.char_type_name,
        chapterNumber: chNum,
        verseNumber: ayah.number,
        verseKey: ayah.verse_key,
        wordPosition: word.position,
        recitationIndex: isRecitable ? recitationIdx : null,
        revealed: false,
      });
      if (isRecitable) recitationIdx++;
    }
  }
  return tokens;
}

// ── Reducer ──────────────────────────────────────────────────────────────────

function reducer(state: RecitationState, action: Action): RecitationState {
  switch (action.type) {
    case 'LOAD_AYAHS': {
      const tokens = buildTokens(action.ayahs);
      const totalRecitableWords = tokens.filter(t => t.recitationIndex !== null).length;
      return { tokens, expectedRecitationIndex: 0, totalRecitableWords, revealedCount: 0 };
    }
    case 'REVEAL_RECITATION_WORD': {
      const { recitationIndex } = action;
      const tokens = state.tokens.map(t =>
        t.recitationIndex === recitationIndex ? { ...t, revealed: true } : t
      );
      const nextExpected = Math.max(state.expectedRecitationIndex, recitationIndex + 1);
      return {
        ...state,
        tokens,
        expectedRecitationIndex: nextExpected,
        revealedCount: state.revealedCount + 1,
      };
    }
    case 'RESET': {
      const tokens = state.tokens.map(t => ({ ...t, revealed: false }));
      return { ...state, tokens, expectedRecitationIndex: 0, revealedCount: 0 };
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
  revealWordManually: (recitationIndex: number) => void;
}

const RecitationContext = createContext<RecitationContextValue | null>(null);

const INITIAL_STATE: RecitationState = {
  tokens: [],
  expectedRecitationIndex: 0,
  totalRecitableWords: 0,
  revealedCount: 0,
};

export function RecitationProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, INITIAL_STATE);

  const loadAyahs = useCallback((ayahs: Ayah[]) => {
    dispatch({ type: 'LOAD_AYAHS', ayahs });
  }, []);

  const reset = useCallback(() => {
    dispatch({ type: 'RESET' });
  }, []);

  const revealWordManually = useCallback((recitationIndex: number) => {
    dispatch({ type: 'REVEAL_RECITATION_WORD', recitationIndex });
  }, []);

  // Build a lookup from recitationIndex → token for speech matching
  const recitationLookup = useMemo(() => {
    return state.tokens
      .filter(t => t.recitationIndex !== null)
      .map(t => ({ text: t.text, recitationIndex: t.recitationIndex! }));
  }, [state.tokens]);

  const handleSpokenWord = useCallback(
    (spokenWord: string) => {
      const { expectedRecitationIndex, totalRecitableWords } = state;
      if (expectedRecitationIndex >= totalRecitableWords) return;

      const normalized = normalizeArabic(spokenWord);
      if (!normalized) return;

      const WINDOW = 3;
      for (let offset = 0; offset < WINDOW; offset++) {
        const idx = expectedRecitationIndex + offset;
        if (idx >= totalRecitableWords) break;
        const entry = recitationLookup[idx];
        if (entry && normalizeArabic(entry.text) === normalized) {
          dispatch({ type: 'REVEAL_RECITATION_WORD', recitationIndex: idx });
          return;
        }
      }
    },
    [state, recitationLookup]
  );

  const value = useMemo(
    () => ({ state, loadAyahs, handleSpokenWord, reset, revealWordManually }),
    [state, loadAyahs, handleSpokenWord, reset, revealWordManually]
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
