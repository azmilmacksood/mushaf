import { useState, useRef, useCallback, useEffect } from 'react';
import type { PageVerse } from '../api/quran';

export type AudioStatus = 'idle' | 'loading' | 'playing' | 'paused';

interface AudioState {
  status: AudioStatus;
  activeVerseKey: string | null;
}

/**
 * Verse-level audio player. Always auto-advances to next verse/page until stopped.
 */
export function useVerseAudioPlayer(verses: PageVerse[], onPageEnd?: () => void) {
  const [state, setState] = useState<AudioState>({ status: 'idle', activeVerseKey: null });
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const nextAudioRef = useRef<HTMLAudioElement | null>(null);
  const playlistRef = useRef<PageVerse[]>([]);
  const onPageEndRef = useRef(onPageEnd);
  const waitingForNextPage = useRef(false);
  const isActiveRef = useRef(false);
  const playFnRef = useRef<(idx: number) => void>(() => {});
  const playbackRateRef = useRef(1);
  const [playbackRate, setPlaybackRateState] = useState(() => {
    try { const s = localStorage.getItem('audioPlaybackRate'); if (s) return Number(s) || 1; } catch { /* ignore */ }
    return 1;
  });

  // Repeat: 0 = off, N = repeat N times total, -1 = infinite
  const repeatTargetRef = useRef(0);
  const repeatCountRef = useRef(0);
  const [repeatMode, setRepeatModeState] = useState(0);

  const setRepeatMode = useCallback((mode: number) => {
    repeatTargetRef.current = mode;
    repeatCountRef.current = 0;
    setRepeatModeState(mode);
  }, []);

  useEffect(() => { onPageEndRef.current = onPageEnd; }, [onPageEnd]);

  // Keep playback rate ref in sync and apply to active audio
  useEffect(() => {
    playbackRateRef.current = playbackRate;
    if (audioRef.current) audioRef.current.playbackRate = playbackRate;
    try { localStorage.setItem('audioPlaybackRate', String(playbackRate)); } catch { /* ignore */ }
  }, [playbackRate]);

  const setPlaybackRate = useCallback((rate: number) => {
    setPlaybackRateState(rate);
  }, []);

  // When verses change and we're waiting for next page data, auto-play
  useEffect(() => {
    playlistRef.current = verses;
    if (waitingForNextPage.current && verses.length > 0 && verses[0]?.audioUrl) {
      waitingForNextPage.current = false;
      setTimeout(() => playFnRef.current(0), 100);
    }
  }, [verses]);

  const cleanup = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
      audioRef.current = null;
    }
    if (nextAudioRef.current) {
      nextAudioRef.current.removeAttribute('src');
      nextAudioRef.current.load();
      nextAudioRef.current = null;
    }
    isActiveRef.current = false;
    waitingForNextPage.current = false;
    setState({ status: 'idle', activeVerseKey: null });
  }, []);

  const preloadNext = useCallback((currentIdx: number) => {
    const nextVerse = playlistRef.current[currentIdx + 1];
    if (nextVerse?.audioUrl) {
      const a = new Audio(nextVerse.audioUrl);
      a.preload = 'auto';
      nextAudioRef.current = a;
    }
  }, []);

  // Core play function — defined as regular function, stored in ref for stable access
  function playAtIndex(idx: number) {
    const verse = playlistRef.current[idx];
    if (!verse?.audioUrl) {
      if (isActiveRef.current && onPageEndRef.current) {
        waitingForNextPage.current = true;
        setState({ status: 'loading', activeVerseKey: null });
        onPageEndRef.current();
      } else {
        cleanup();
      }
      return;
    }

    isActiveRef.current = true;

    // Reuse preloaded audio or create new
    let audio: HTMLAudioElement;
    if (nextAudioRef.current && nextAudioRef.current.src === verse.audioUrl) {
      audio = nextAudioRef.current;
      nextAudioRef.current = null;
    } else {
      audio = new Audio(verse.audioUrl);
    }

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load(); // release network resources without triggering error
    }
    audioRef.current = audio;
    setState({ status: 'loading', activeVerseKey: verse.verseKey });

    const startPlayback = () => {
      audio.playbackRate = playbackRateRef.current;
      audio.play().then(() => {
        setState({ status: 'playing', activeVerseKey: verse.verseKey });
        preloadNext(idx);
      }).catch(() => cleanup());
    };

    audio.addEventListener('ended', () => {
      if (!isActiveRef.current) return;

      // Handle verse repeat
      const target = repeatTargetRef.current;
      if (target !== 0) {
        repeatCountRef.current++;
        if (target === -1 || repeatCountRef.current < target) {
          // Replay same verse
          playFnRef.current(idx);
          return;
        }
        // Finished repeating, reset count and advance
        repeatCountRef.current = 0;
      }

      const next = idx + 1;
      if (next < playlistRef.current.length && playlistRef.current[next]?.audioUrl) {
        playFnRef.current(next);
      } else if (onPageEndRef.current) {
        waitingForNextPage.current = true;
        setState({ status: 'loading', activeVerseKey: null });
        onPageEndRef.current();
      } else {
        cleanup();
      }
    }, { once: true });

    audio.addEventListener('error', () => cleanup(), { once: true });

    if (audio.readyState >= 3) {
      startPlayback();
    } else {
      audio.addEventListener('canplay', startPlayback, { once: true });
      audio.load();
    }
  }

  // Keep ref always pointing to latest version of playAtIndex
  playFnRef.current = playAtIndex;

  const playVerse = useCallback((verseKey: string) => {
    const idx = playlistRef.current.findIndex((v) => v.verseKey === verseKey);
    if (idx >= 0) { isActiveRef.current = true; playFnRef.current(idx); }
  }, []);

  const playFrom = useCallback((verseKey: string) => {
    const idx = playlistRef.current.findIndex((v) => v.verseKey === verseKey);
    if (idx >= 0) { isActiveRef.current = true; playFnRef.current(idx); }
  }, []);

  const playAll = useCallback(() => {
    if (playlistRef.current.length > 0) { isActiveRef.current = true; playFnRef.current(0); }
  }, []);

  const pause = useCallback(() => {
    audioRef.current?.pause();
    setState((s) => ({ ...s, status: 'paused' }));
  }, []);

  const resume = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.play();
      setState((s) => ({ ...s, status: 'playing' }));
    }
  }, []);

  const stop = useCallback(() => cleanup(), [cleanup]);

  useEffect(() => {
    return () => {
      if (audioRef.current) { audioRef.current.pause(); audioRef.current.removeAttribute('src'); }
      if (nextAudioRef.current) { nextAudioRef.current.removeAttribute('src'); }
    };
  }, []);

  return {
    status: state.status,
    activeVerseKey: state.activeVerseKey,
    playbackRate,
    setPlaybackRate,
    repeatMode,
    setRepeatMode,
    playVerse, playFrom, playAll, pause, resume, stop,
  };
}
