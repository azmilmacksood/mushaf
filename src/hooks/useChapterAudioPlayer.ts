import { useState, useRef, useCallback, useEffect } from 'react';
import { fetchChapterAudioWithSegments } from '../api/quran';
import { useWordHighlight } from './useWordHighlight';
import type { ChapterAudioData } from '../api/quran';
import type { WordLocation } from './useWordHighlight';

export type ChapterAudioStatus = 'idle' | 'loading' | 'playing' | 'paused';

/**
 * Chapter-level audio player with word-by-word highlighting.
 * Uses full chapter MP3 + word timing segments for precise tracking.
 */
export function useChapterAudioPlayer(
  chapterNumber: number | null,
  reciterId: number,
  onVerseChange?: (verseKey: string) => void,
  onChapterEnd?: (finishedChapter: number) => void,
) {
  const [status, setStatus] = useState<ChapterAudioStatus>('idle');
  const [chapterAudio, setChapterAudio] = useState<ChapterAudioData | null>(null);
  const [audioElement, setAudioElement] = useState<HTMLAudioElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const chapterRef = useRef<number | null>(null);
  const onVerseChangeRef = useRef(onVerseChange);
  const onChapterEndRef = useRef(onChapterEnd);

  useEffect(() => { onVerseChangeRef.current = onVerseChange; }, [onVerseChange]);
  useEffect(() => { onChapterEndRef.current = onChapterEnd; }, [onChapterEnd]);

  const { activeWord, activeVerseKey, reset: resetHighlight } = useWordHighlight(
    audioElement,
    chapterAudio,
    status === 'playing',
  );

  // Notify parent when verse changes
  const prevVerseRef = useRef<string | null>(null);
  useEffect(() => {
    if (activeVerseKey && activeVerseKey !== prevVerseRef.current) {
      prevVerseRef.current = activeVerseKey;
      onVerseChangeRef.current?.(activeVerseKey);
    }
  }, [activeVerseKey]);

  // Load chapter audio data when chapter or reciter changes
  useEffect(() => {
    if (!chapterNumber) return;

    // Skip if we already have data for this chapter
    if (chapterRef.current === chapterNumber && chapterAudio) return;

    chapterRef.current = chapterNumber;
    const ctrl = new AbortController();

    fetchChapterAudioWithSegments(reciterId, chapterNumber, ctrl.signal)
      .then((data) => {
        if (!ctrl.signal.aborted) setChapterAudio(data);
      })
      .catch(() => { /* ignore abort errors */ });

    return () => ctrl.abort();
  }, [chapterNumber, reciterId, chapterAudio]);

  const cleanup = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
      audioRef.current = null;
    }
    setAudioElement(null);
    setStatus('idle');
    resetHighlight();
    autoPlayVerseRef.current = null;
  }, [resetHighlight]);

  // Pending auto-play: when set, play from this verse once chapter data loads
  const autoPlayVerseRef = useRef<string | null>(null);

  const play = useCallback((fromVerseKey?: string) => {
    if (!chapterAudio) {
      // Data not loaded yet — queue for auto-play when it arrives
      if (fromVerseKey) autoPlayVerseRef.current = fromVerseKey;
      return;
    }

    // If requesting a verse from a different chapter than loaded data, queue it
    if (fromVerseKey) {
      const requestedChapter = parseInt(fromVerseKey.split(':')[0]);
      const dataChapter = chapterAudio.verseTimings.length > 0
        ? parseInt(chapterAudio.verseTimings[0].verseKey.split(':')[0])
        : null;
      if (dataChapter !== null && requestedChapter !== dataChapter) {
        autoPlayVerseRef.current = fromVerseKey;
        return;
      }
    }

    autoPlayVerseRef.current = null;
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

  // Auto-play queued verse when chapter data arrives
  useEffect(() => {
    if (autoPlayVerseRef.current && chapterAudio) {
      const verseKey = autoPlayVerseRef.current;
      // Verify the data matches the requested chapter
      const requestedChapter = parseInt(verseKey.split(':')[0]);
      if (chapterNumber === requestedChapter) {
        play(verseKey);
      }
    }
  }, [chapterAudio, chapterNumber, play]);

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
