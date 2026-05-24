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
    for (const seg of activeTiming.segments) {
      const [wordPos, startMs, endMs] = seg;
      if (currentTimeMs >= startMs && currentTimeMs < endMs) {
        return { verseKey: activeTiming.verseKey, wordPosition: wordPos };
      }
    }

    // If between segments, return last word of the verse (avoid jumping back to start)
    const lastSeg = activeTiming.segments[activeTiming.segments.length - 1];
    return { verseKey: activeTiming.verseKey, wordPosition: lastSeg ? lastSeg[0] : 1 };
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
        setActiveWord((prev) => {
          if (prev?.verseKey === word.verseKey && prev?.wordPosition === word.wordPosition) return prev;
          return word;
        });
        setActiveVerseKey(word.verseKey);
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
