import { useState, useEffect, useRef, useCallback } from 'react';
import type { VerseTiming, ChapterAudioData } from '../api/quran';

export interface WordLocation {
  verseKey: string;
  wordPosition: number;
}

/**
 * Tracks audio playback time and determines which word should be highlighted.
 * Uses the chapter-level audio with word timing segments.
 */
export function useWordHighlight(
  audioElement: HTMLAudioElement | null,
  chapterAudio: ChapterAudioData | null,
  isPlaying: boolean,
) {
  const [activeWord, setActiveWord] = useState<WordLocation | null>(null);
  const [activeVerseKey, setActiveVerseKey] = useState<string | null>(null);
  const rafRef = useRef<number>(0);
  const timingsRef = useRef<VerseTiming[]>([]);
  // Debounce: only commit a new word after it's been stable for DEBOUNCE_MS
  const DEBOUNCE_MS = 80;
  const pendingWord = useRef<WordLocation | null>(null);
  const pendingSince = useRef<number>(0);

  useEffect(() => {
    timingsRef.current = chapterAudio?.verseTimings ?? [];
  }, [chapterAudio]);

  const findActiveWord = useCallback((currentTimeMs: number): WordLocation | null => {
    const timings = timingsRef.current;
    if (!timings.length) return null;

    // Binary search for the active verse
    let lo = 0, hi = timings.length - 1;
    let activeTiming: VerseTiming | null = null;

    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const t = timings[mid];
      if (currentTimeMs >= t.timestampFrom && currentTimeMs < t.timestampTo) {
        activeTiming = t;
        break;
      } else if (currentTimeMs < t.timestampFrom) {
        hi = mid - 1;
      } else {
        lo = mid + 1;
      }
    }

    if (!activeTiming) return null;

    // Find active word within the verse segments
    let lastPassedWord: number | null = null;
    for (const seg of activeTiming.segments) {
      const [wordPos, startMs, endMs] = seg;
      if (currentTimeMs >= startMs && currentTimeMs < endMs) {
        return { verseKey: activeTiming.verseKey, wordPosition: wordPos };
      }
      // Track the most recent word whose segment has already ended
      if (currentTimeMs >= endMs) {
        lastPassedWord = wordPos;
      }
    }

    // Between segments: return the most recent word that finished (not the last word of verse)
    if (lastPassedWord != null) {
      return { verseKey: activeTiming.verseKey, wordPosition: lastPassedWord };
    }
    // Before first segment starts: return first word
    const firstSeg = activeTiming.segments[0];
    return { verseKey: activeTiming.verseKey, wordPosition: firstSeg ? firstSeg[0] : 1 };
  }, []);

  useEffect(() => {
    if (!audioElement || !isPlaying) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return;
    }

    const tick = () => {
      const currentTimeMs = audioElement.currentTime * 1000;
      const word = findActiveWord(currentTimeMs);

      if (word) {
        const now = performance.now();
        const isSame = pendingWord.current?.verseKey === word.verseKey && pendingWord.current?.wordPosition === word.wordPosition;
        if (!isSame) {
          pendingWord.current = word;
          pendingSince.current = now;
        }
        // Only commit if the word has been stable for DEBOUNCE_MS
        if (now - pendingSince.current >= DEBOUNCE_MS || isSame) {
          setActiveWord((prev) => {
            if (prev?.verseKey === word.verseKey && prev?.wordPosition === word.wordPosition) return prev;
            return word;
          });
          setActiveVerseKey(word.verseKey);
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    // Fallback: timeupdate fires even when page is hidden (lock screen)
    const onTimeUpdate = () => {
      if (document.visibilityState === 'visible') return; // RAF handles visible state
      const currentTimeMs = audioElement.currentTime * 1000;
      const word = findActiveWord(currentTimeMs);
      if (word) {
        setActiveWord((prev) => {
          if (prev?.verseKey === word.verseKey && prev?.wordPosition === word.wordPosition) return prev;
          return word;
        });
        setActiveVerseKey(word.verseKey);
      }
    };
    audioElement.addEventListener('timeupdate', onTimeUpdate);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      audioElement.removeEventListener('timeupdate', onTimeUpdate);
    };
  }, [audioElement, isPlaying, findActiveWord]);

  const reset = useCallback(() => {
    setActiveWord(null);
    setActiveVerseKey(null);
  }, []);

  return { activeWord, activeVerseKey, reset };
}
