/**
 * Word-by-word recitation mode using Web Speech API for instant feedback.
 * Compares streaming speech recognition against expected Quran words,
 * highlighting each word as it's correctly recited.
 */

import { useState, useRef, useCallback, useEffect } from 'react';
import { normalizeArabic } from '../utils/arabicNormalization';
import { levenshteinSimilarity } from '../utils/verseMatcher';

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
  /** Start word-by-word recitation */
  start: () => void;
  /** Stop recitation */
  stop: () => void;
  /** Whether Web Speech API is supported */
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
  /** Minimum similarity to accept a word (0-1). Default: 0.6 */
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

  // Refs for stable access in callbacks
  const cursorRef = useRef(0);
  const wordEntriesRef = useRef<WordEntry[]>([]);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const activeRef = useRef(false);
  const lastProcessedRef = useRef('');

  // Check support
  const isSupported = typeof window !== 'undefined' &&
    ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);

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

  const advanceCursor = useCallback(() => {
    const entries = wordEntriesRef.current;
    const nextIdx = cursorRef.current + 1;

    if (nextIdx >= entries.length) {
      // Page complete
      setStatusMessage('✓ Page complete!');
      onPageComplete?.();
      return;
    }

    cursorRef.current = nextIdx;
    const nextEntry = entries[nextIdx];
    setCurrentWordKey(nextEntry.key);
    updateWordState(nextEntry.key, 'current');
  }, [onPageComplete, updateWordState]);

  /**
   * Process speech result and try to match against expected words.
   * Handles both single-word and multi-word results from Web Speech API.
   */
  const processResult = useCallback((transcript: string, isFinal: boolean) => {
    const entries = wordEntriesRef.current;
    if (cursorRef.current >= entries.length) return;

    const normalized = normalizeArabic(transcript);
    if (!normalized || normalized === lastProcessedRef.current) return;

    // Split transcript into words
    const spokenWords = normalized.split(/\s+/).filter(w => w.length > 0);
    if (spokenWords.length === 0) return;

    let matched = false;
    let cursor = cursorRef.current;

    // Try to match each spoken word against expected words starting from cursor
    for (const spoken of spokenWords) {
      if (cursor >= entries.length) break;

      const expected = entries[cursor];
      const similarity = levenshteinSimilarity(spoken, expected.textNormalized);

      // Also try matching against a combined expected (some Mushaf words are short particles)
      let combinedSim = 0;
      if (cursor + 1 < entries.length) {
        const combined = expected.textNormalized + entries[cursor + 1].textNormalized;
        combinedSim = levenshteinSimilarity(spoken, combined);
      }

      if (similarity >= threshold) {
        // Single word match
        updateWordState(expected.key, 'correct');
        cursor++;
        matched = true;

        if (cursor < entries.length) {
          setCurrentWordKey(entries[cursor].key);
          updateWordState(entries[cursor].key, 'current');
        }
      } else if (combinedSim >= threshold && cursor + 1 < entries.length) {
        // Spoken word matches two expected words combined (e.g., particle + noun)
        updateWordState(expected.key, 'correct');
        updateWordState(entries[cursor + 1].key, 'correct');
        cursor += 2;
        matched = true;

        if (cursor < entries.length) {
          setCurrentWordKey(entries[cursor].key);
          updateWordState(entries[cursor].key, 'current');
        }
      } else if (isFinal && similarity < 0.3) {
        // Clear mismatch on final result — brief wrong flash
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
        setStatusMessage('✓ Page complete!');
        onPageComplete?.();
      }
    }
  }, [threshold, updateWordState, onPageComplete]);

  const stop = useCallback(() => {
    activeRef.current = false;
    setActive(false);
    if (recognitionRef.current) {
      recognitionRef.current.abort();
      recognitionRef.current = null;
    }
    setStatusMessage('');
    setCurrentWordKey(null);
  }, []);

  const start = useCallback(() => {
    if (!isSupported) {
      setStatusMessage('Speech recognition not supported');
      return;
    }

    const entries = wordEntriesRef.current;
    if (entries.length === 0) {
      setStatusMessage('No words loaded');
      return;
    }

    // Reset state
    cursorRef.current = 0;
    lastProcessedRef.current = '';
    const initialStates = new Map<string, WordState>();
    entries.forEach((e, i) => {
      initialStates.set(e.key, i === 0 ? 'current' : 'upcoming');
    });
    setWordStates(initialStates);
    setCurrentWordKey(entries[0].key);
    setStatusMessage('Listening…');

    // Create speech recognition
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    recognition.lang = 'ar-SA';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 3;

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      if (!activeRef.current) return;

      // Process all new results
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result[0].transcript;
        processResult(transcript, result.isFinal);

        // Also check alternative results for better matching
        if (result.isFinal) {
          for (let alt = 1; alt < result.length; alt++) {
            processResult(result[alt].transcript, true);
          }
        }
      }
    };

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      console.error('[WordByWord] Speech error:', event.error, event.message);
      if (event.error === 'no-speech') {
        setStatusMessage('No speech detected — try again');
      } else if (event.error === 'not-allowed') {
        setStatusMessage('Microphone access denied');
        stop();
      } else if (event.error === 'aborted') {
        // Intentional stop — ignore
      } else {
        setStatusMessage(`Error: ${event.error}`);
      }
    };

    recognition.onend = () => {
      // Auto-restart if still active (Web Speech API stops after silence)
      if (activeRef.current) {
        try {
          recognition.start();
        } catch {
          // Already started or disposed
        }
      }
    };

    recognitionRef.current = recognition;
    activeRef.current = true;
    setActive(true);

    try {
      recognition.start();
    } catch (err) {
      setStatusMessage(`Failed to start: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [isSupported, processResult, stop]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      activeRef.current = false;
      if (recognitionRef.current) {
        recognitionRef.current.abort();
        recognitionRef.current = null;
      }
    };
  }, []);

  // Reset when words change (page navigation)
  useEffect(() => {
    if (active) {
      // Restart with new words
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
  }, [words, active]);

  return {
    active,
    wordStates,
    currentWordKey,
    statusMessage,
    start,
    stop,
    isSupported,
  };
}
