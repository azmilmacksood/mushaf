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
  surahName?: string,
  reciterName?: string,
) {
  const [status, setStatus] = useState<ChapterAudioStatus>('idle');
  const [chapterAudio, setChapterAudio] = useState<ChapterAudioData | null>(null);
  const [audioElement, setAudioElement] = useState<HTMLAudioElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const chapterRef = useRef<number | null>(null);
  const onVerseChangeRef = useRef(onVerseChange);
  const onChapterEndRef = useRef(onChapterEnd);
  const surahNameRef = useRef(surahName);
  const reciterNameRef = useRef(reciterName);

  useEffect(() => { onVerseChangeRef.current = onVerseChange; }, [onVerseChange]);
  useEffect(() => { onChapterEndRef.current = onChapterEnd; }, [onChapterEnd]);
  useEffect(() => { surahNameRef.current = surahName; }, [surahName]);
  useEffect(() => { reciterNameRef.current = reciterName; }, [reciterName]);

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

  // Update Media Session metadata (lock screen, CarPlay)
  const prevMediaVerseRef = useRef<string | null>(null);
  useEffect(() => {
    if (!activeVerseKey || status !== 'playing') return;
    if (!('mediaSession' in navigator)) return;
    if (prevMediaVerseRef.current === activeVerseKey) return;
    prevMediaVerseRef.current = activeVerseKey;

    const [surah, verse] = activeVerseKey.split(':');
    const title = surahNameRef.current
      ? `${surahNameRef.current} - Verse ${verse}`
      : `Surah ${surah}, Verse ${verse}`;

    navigator.mediaSession.metadata = new MediaMetadata({
      title,
      artist: reciterNameRef.current || 'Mushaf Al-Qari',
      album: 'The Noble Quran',
      artwork: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
    });
  }, [activeVerseKey, status]);

  // Set Media Session action handlers and playback state
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;

    if (status === 'playing') {
      navigator.mediaSession.playbackState = 'playing';
    } else if (status === 'paused') {
      navigator.mediaSession.playbackState = 'paused';
    } else {
      navigator.mediaSession.playbackState = 'none';
    }

    if (status !== 'playing' && status !== 'paused') return;

    navigator.mediaSession.setActionHandler('play', () => {
      audioRef.current?.play();
      setStatus('playing');
    });
    navigator.mediaSession.setActionHandler('pause', () => {
      audioRef.current?.pause();
      setStatus('paused');
    });
    navigator.mediaSession.setActionHandler('nexttrack', null);
    navigator.mediaSession.setActionHandler('previoustrack', null);
  }, [status]);

  // Load chapter audio data when chapter or reciter changes
  useEffect(() => {
    if (!chapterNumber) return;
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
