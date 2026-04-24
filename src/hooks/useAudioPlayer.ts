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
  const continuousRef = useRef(false);

  // Keep refs in sync
  useEffect(() => {
    playlistRef.current = verses;
  }, [verses]);
  useEffect(() => {
    onPageEndRef.current = onPageEnd;
  }, [onPageEnd]);

  // When verses change and we're in continuous mode, auto-play from first verse
  const prevVersesRef = useRef(verses);
  useEffect(() => {
    if (
      continuousRef.current &&
      verses.length > 0 &&
      verses !== prevVersesRef.current &&
      verses[0]?.audioUrl
    ) {
      prevVersesRef.current = verses;
      // Small delay to let audio URLs settle
      const timer = setTimeout(() => playIndex(0), 300);
      return () => clearTimeout(timer);
    }
    prevVersesRef.current = verses;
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
    continuousRef.current = false;
    setState({ status: 'idle', activeVerseKey: null });
  }, []);

  // Preload the next verse audio
  const preloadNext = useCallback((currentIdx: number) => {
    const nextIdx = currentIdx + 1;
    const nextVerse = playlistRef.current[nextIdx];
    if (nextVerse?.audioUrl) {
      const a = new Audio(nextVerse.audioUrl);
      a.preload = 'auto';
      nextAudioRef.current = a;
    }
  }, []);

  const playIndex = useCallback((idx: number) => {
    const verse = playlistRef.current[idx];
    if (!verse?.audioUrl) {
      cleanup();
      return;
    }

    // Use preloaded audio if available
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

    audio.addEventListener('canplay', () => {
      audio.play();
      setState({ status: 'playing', activeVerseKey: verse.verseKey });
      preloadNext(idx);
    }, { once: true });

    audio.addEventListener('ended', () => {
      // Auto-advance to next verse
      const nextIdx = idx + 1;
      if (nextIdx < playlistRef.current.length && playlistRef.current[nextIdx]?.audioUrl) {
        playIndex(nextIdx);
      } else if (continuousRef.current && onPageEndRef.current) {
        // Reached end of page in continuous mode — advance to next page
        setState({ status: 'loading', activeVerseKey: null });
        onPageEndRef.current();
      } else {
        cleanup();
      }
    }, { once: true });

    audio.addEventListener('error', () => {
      cleanup();
    }, { once: true });

    audio.load();
  }, [cleanup, preloadNext]);

  /** Play a single verse */
  const playVerse = useCallback((verseKey: string) => {
    const idx = playlistRef.current.findIndex((v) => v.verseKey === verseKey);
    if (idx < 0) return;
    // Set playlist to just this verse for single-verse mode
    playIndex(idx);
    // Override ended handler for single verse
    const audio = audioRef.current;
    if (audio) {
      // Remove auto-advance by re-setting the ended handler
      audio.addEventListener('ended', () => {
        cleanup();
      }, { once: true });
    }
  }, [playIndex, cleanup]);

  /** Play sequentially from a specific verse to end of page (and beyond) */
  const playFrom = useCallback((verseKey: string) => {
    const idx = playlistRef.current.findIndex((v) => v.verseKey === verseKey);
    if (idx < 0) return;
    continuousRef.current = true;
    playIndex(idx);
  }, [playIndex]);

  /** Play all verses on the page, continuing to next pages */
  const playAll = useCallback(() => {
    if (playlistRef.current.length === 0) return;
    continuousRef.current = true;
    playIndex(0);
  }, [playIndex]);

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
