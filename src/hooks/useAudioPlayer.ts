import { useState, useRef, useCallback, useEffect } from 'react';
import type { PageVerse } from '../api/quran';

export type AudioStatus = 'idle' | 'loading' | 'playing' | 'paused';

interface AudioState {
  status: AudioStatus;
  activeVerseKey: string | null;
}

/**
 * Verse-level audio player with sequential playback and preloading.
 */
export function useVerseAudioPlayer(verses: PageVerse[], onPageEnd?: () => void) {
  const [state, setState] = useState<AudioState>({ status: 'idle', activeVerseKey: null });
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const nextAudioRef = useRef<HTMLAudioElement | null>(null);
  const playlistRef = useRef<PageVerse[]>([]);
  const playIndexRef = useRef(-1);
  const onPageEndRef = useRef(onPageEnd);
  const waitingForNextPage = useRef(false);

  // Keep refs in sync
  useEffect(() => {
    onPageEndRef.current = onPageEnd;
  }, [onPageEnd]);

  // When verses change and we're waiting for next page, start playing
  useEffect(() => {
    playlistRef.current = verses;
    if (waitingForNextPage.current && verses.length > 0 && verses[0]?.audioUrl) {
      waitingForNextPage.current = false;
      setTimeout(() => playIndexFn(0), 100);
    }
  }, [verses]);

  const cleanup = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current = null;
    }
    if (nextAudioRef.current) {
      nextAudioRef.current.src = '';
      nextAudioRef.current = null;
    }
    playIndexRef.current = -1;
    waitingForNextPage.current = false;
    setState({ status: 'idle', activeVerseKey: null });
  }, []);

  const preloadNext = useCallback((currentIdx: number) => {
    const nextIdx = currentIdx + 1;
    const nextVerse = playlistRef.current[nextIdx];
    if (nextVerse?.audioUrl) {
      const a = new Audio(nextVerse.audioUrl);
      a.preload = 'auto';
      nextAudioRef.current = a;
    }
  }, []);

  // Use a plain function (not useCallback) so the ended handler always calls the latest version via ref
  const playIndexRef2 = useRef<(idx: number) => void>(() => {});

  function playIndexFn(idx: number) {
    const verse = playlistRef.current[idx];
    if (!verse?.audioUrl) {
      // No audio URL — if we're playing, request next page
      if (onPageEndRef.current && (state.status === 'playing' || state.status === 'loading' || waitingForNextPage.current)) {
        waitingForNextPage.current = true;
        setState({ status: 'loading', activeVerseKey: null });
        onPageEndRef.current();
      } else {
        cleanup();
      }
      return;
    }

    let audio: HTMLAudioElement;
    if (nextAudioRef.current && nextAudioRef.current.src === verse.audioUrl) {
      audio = nextAudioRef.current;
      nextAudioRef.current = null;
    } else {
      audio = new Audio(verse.audioUrl);
    }

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
    }
    audioRef.current = audio;
    playIndexRef.current = idx;
    setState({ status: 'loading', activeVerseKey: verse.verseKey });

    const startPlayback = () => {
      audio.play().then(() => {
        setState({ status: 'playing', activeVerseKey: verse.verseKey });
        preloadNext(idx);
      }).catch(() => {
        cleanup();
      });
    };

    audio.addEventListener('ended', () => {
      const nextIdx = idx + 1;
      if (nextIdx < playlistRef.current.length && playlistRef.current[nextIdx]?.audioUrl) {
        playIndexRef2.current(nextIdx);
      } else if (onPageEndRef.current) {
        // End of page — advance to next page
        waitingForNextPage.current = true;
        setState({ status: 'loading', activeVerseKey: null });
        onPageEndRef.current();
      } else {
        cleanup();
      }
    }, { once: true });

    audio.addEventListener('error', () => {
      cleanup();
    }, { once: true });

    if (audio.readyState >= 3) {
      startPlayback();
    } else {
      audio.addEventListener('canplay', startPlayback, { once: true });
      audio.load();
    }
  }

  // Keep ref in sync so ended handler always calls latest version
  playIndexRef2.current = playIndexFn;

  const playVerse = useCallback((verseKey: string) => {
    const idx = playlistRef.current.findIndex((v) => v.verseKey === verseKey);
    if (idx < 0) return;
    playIndexRef2.current(idx);
  }, []);

  const playFrom = useCallback((verseKey: string) => {
    const idx = playlistRef.current.findIndex((v) => v.verseKey === verseKey);
    if (idx < 0) return;
    playIndexRef2.current(idx);
  }, []);

  const playAll = useCallback(() => {
    if (playlistRef.current.length === 0) return;
    playIndexRef2.current(0);
  }, []);

  const pause = useCallback(() => {
    audioRef.current?.pause();
    setState((s) => ({ ...s, status: 'paused' }));
  }, []);

  const resume = useCallback(() => {
    if (audioRef.current && state.status === 'paused') {
      audioRef.current.play();
      setState((s) => ({ ...s, status: 'playing' }));
    }
  }, [state.status]);

  const stop = useCallback(() => {
    cleanup();
  }, [cleanup]);

  // Cleanup on unmount or verse list change
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
      if (nextAudioRef.current) {
        nextAudioRef.current.src = '';
      }
    };
  }, []);

  return {
    status: state.status,
    activeVerseKey: state.activeVerseKey,
    playVerse,
    playFrom,
    playAll,
    pause,
    resume,
    stop,
  };
}
