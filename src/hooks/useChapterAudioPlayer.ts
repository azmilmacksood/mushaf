import { useState, useRef, useCallback, useEffect } from 'react';
import { fetchChapterAudioWithSegments } from '../api/quran';
import { useWordHighlight } from './useWordHighlight';
import type { ChapterAudioData } from '../api/quran';
import type { WordLocation } from './useWordHighlight';
import type { VersePause } from './useSettings';

export type ChapterAudioStatus = 'idle' | 'loading' | 'playing' | 'paused';

const VERSE_PAUSE_MULTIPLIER: Record<VersePause, number> = {
  none: 0,
  short: 0.5,
  default: 1,
  long: 2,
};

/**
 * Chapter-level audio player with word-by-word highlighting.
 * Uses full chapter MP3 + word timing segments for precise tracking.
 */
export function useChapterAudioPlayer(
  chapterNumber: number | null,
  reciterId: number,
  onVerseChange?: (verseKey: string) => void,
  onChapterEnd?: (finishedChapter: number) => void,
  verseRepeat?: number,
  versePause?: VersePause,
) {
  const [status, setStatus] = useState<ChapterAudioStatus>('idle');
  const [chapterAudio, setChapterAudio] = useState<ChapterAudioData | null>(null);
  const [audioElement, setAudioElement] = useState<HTMLAudioElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const chapterRef = useRef<number | null>(null);
  const onVerseChangeRef = useRef(onVerseChange);
  const onChapterEndRef = useRef(onChapterEnd);
  const verseRepeatRef = useRef(verseRepeat ?? 1);
  const versePauseRef = useRef<VersePause>(versePause ?? 'none');
  const repeatCountRef = useRef(0);
  const pauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { onVerseChangeRef.current = onVerseChange; }, [onVerseChange]);
  useEffect(() => { onChapterEndRef.current = onChapterEnd; }, [onChapterEnd]);
  useEffect(() => { verseRepeatRef.current = verseRepeat ?? 1; }, [verseRepeat]);
  useEffect(() => { versePauseRef.current = versePause ?? 'none'; }, [versePause]);

  const { activeWord, activeVerseKey, reset: resetHighlight } = useWordHighlight(
    audioElement,
    chapterAudio,
    status === 'playing',
  );

  // Handle verse repeat and pause between verses
  const prevVerseRef = useRef<string | null>(null);
  useEffect(() => {
    if (!activeVerseKey || activeVerseKey === prevVerseRef.current) return;

    const prevVerse = prevVerseRef.current;
    prevVerseRef.current = activeVerseKey;

    // First verse — just notify, no repeat/pause logic
    if (!prevVerse) {
      onVerseChangeRef.current?.(activeVerseKey);
      return;
    }

    // Previous verse just ended — handle pause and repeat
    if (audioRef.current && status === 'playing' && chapterAudio) {
      const repeatTarget = verseRepeatRef.current;
      const prevTiming = chapterAudio.verseTimings.find(t => t.verseKey === prevVerse);
      const pauseMultiplier = VERSE_PAUSE_MULTIPLIER[versePauseRef.current] || 0;
      const verseDurationMs = prevTiming ? (prevTiming.timestampTo - prevTiming.timestampFrom) : 0;
      const pauseMs = Math.round(verseDurationMs * pauseMultiplier);

      // Still repeating the previous verse
      if (repeatTarget > 1 && prevTiming) {
        repeatCountRef.current++;
        if (repeatCountRef.current < repeatTarget) {
          const seekBack = () => {
            if (audioRef.current && prevTiming) {
              audioRef.current.currentTime = prevTiming.timestampFrom / 1000;
              prevVerseRef.current = prevVerse;
              audioRef.current.play().then(() => setStatus('playing')).catch(() => {});
            }
          };

          // Pause before each repeat
          if (pauseMs > 0) {
            audioRef.current.pause();
            setStatus('paused');
            pauseTimerRef.current = setTimeout(() => {
              seekBack();
              pauseTimerRef.current = null;
            }, pauseMs);
          } else {
            audioRef.current.currentTime = prevTiming.timestampFrom / 1000;
            prevVerseRef.current = prevVerse;
          }
          return;
        }
        repeatCountRef.current = 0;
      }

      // Pause before advancing to next verse
      if (pauseMs > 0) {
        audioRef.current.pause();
        setStatus('paused');
        pauseTimerRef.current = setTimeout(() => {
          if (audioRef.current) {
            audioRef.current.play().then(() => setStatus('playing')).catch(() => {});
          }
          pauseTimerRef.current = null;
        }, pauseMs);
        onVerseChangeRef.current?.(activeVerseKey);
        return;
      }
    }

    onVerseChangeRef.current?.(activeVerseKey);
  }, [activeVerseKey, chapterAudio, status]);

  // Load chapter audio data when chapter or reciter changes
  const reciterRef = useRef<number>(reciterId);
  useEffect(() => {
    if (!chapterNumber) return;
    if (chapterRef.current === chapterNumber && reciterRef.current === reciterId && chapterAudio) return;

    chapterRef.current = chapterNumber;
    reciterRef.current = reciterId;
    const ctrl = new AbortController();

    // Stop current playback when reciter changes
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
      audioRef.current = null;
      setAudioElement(null);
      setStatus('idle');
      resetHighlight();
    }
    setChapterAudio(null);

    fetchChapterAudioWithSegments(reciterId, chapterNumber, ctrl.signal)
      .then((data) => {
        if (!ctrl.signal.aborted) setChapterAudio(data);
      })
      .catch(() => { /* ignore abort errors */ });

    return () => ctrl.abort();
  }, [chapterNumber, reciterId]);

  const cleanup = useCallback(() => {
    if (pauseTimerRef.current) { clearTimeout(pauseTimerRef.current); pauseTimerRef.current = null; }
    repeatCountRef.current = 0;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
      audioRef.current = null;
    }
    setAudioElement(null);
    setStatus('idle');
    resetHighlight();
  }, [resetHighlight]);

  const play = useCallback((fromVerseKey?: string) => {
    if (!chapterAudio) return;

    cleanup();
    const audio = new Audio(chapterAudio.audioUrl);
    audioRef.current = audio;
    setAudioElement(audio);
    setStatus('loading');

    // Seek to verse start if specified
    if (fromVerseKey) {
      const timing = chapterAudio.verseTimings.find((t) => t.verseKey === fromVerseKey);
      if (timing) {
        audio.currentTime = timing.timestampFrom / 1000;
      }
    }

    const startPlayback = () => {
      audio.play()
        .then(() => setStatus('playing'))
        .catch(() => cleanup());
    };

    audio.addEventListener('ended', () => {
      const finished = chapterRef.current;
      cleanup();
      if (finished) onChapterEndRef.current?.(finished);
    }, { once: true });

    audio.addEventListener('error', () => cleanup(), { once: true });

    if (audio.readyState >= 3) {
      startPlayback();
    } else {
      audio.addEventListener('canplay', startPlayback, { once: true });
      audio.load();
    }
  }, [chapterAudio, cleanup]);

  const playFromWord = useCallback((verseKey: string, wordPosition: number) => {
    if (!chapterAudio) return;

    const timing = chapterAudio.verseTimings.find((t) => t.verseKey === verseKey);
    if (!timing) return;

    const segment = timing.segments.find(([pos]) => pos === wordPosition);
    const seekTimeMs = segment ? segment[1] : timing.timestampFrom;

    if (audioRef.current && status !== 'idle') {
      // If already playing, just seek
      audioRef.current.currentTime = seekTimeMs / 1000;
      if (status === 'paused') {
        audioRef.current.play().then(() => setStatus('playing'));
      }
    } else {
      // Start fresh
      cleanup();
      const audio = new Audio(chapterAudio.audioUrl);
      audioRef.current = audio;
      setAudioElement(audio);
      setStatus('loading');

      audio.addEventListener('canplay', () => {
        audio.currentTime = seekTimeMs / 1000;
        audio.play()
          .then(() => setStatus('playing'))
          .catch(() => cleanup());
      }, { once: true });

      audio.addEventListener('ended', () => cleanup(), { once: true });
      audio.addEventListener('error', () => cleanup(), { once: true });
      audio.load();
    }
  }, [chapterAudio, status, cleanup]);

  const pause = useCallback(() => {
    audioRef.current?.pause();
    setStatus('paused');
  }, []);

  const resume = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.play().then(() => setStatus('playing'));
    }
  }, []);

  const stop = useCallback(() => cleanup(), [cleanup]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
      }
    };
  }, []);

  return {
    status,
    activeWord,
    activeVerseKey,
    chapterAudio,
    play,
    playFromWord,
    pause,
    resume,
    stop,
  };
}

export type { WordLocation };
