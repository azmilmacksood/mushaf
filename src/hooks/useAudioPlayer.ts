import { useState, useRef, useCallback, useEffect } from 'react';
import type { PageVerse } from '../api/quran';

export type AudioStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'blocked';

interface AudioState {
  status: AudioStatus;
  activeVerseKey: string | null;
}

/**
 * Verse-level audio player. Reuses a single HTMLAudioElement to avoid iOS
 * autoplay restrictions and support lock-screen / background playback.
 *
 * A silent Web Audio oscillator runs during playback to keep the iOS audio
 * session alive between verse transitions (prevents PWA lockscreen pause).
 */
export function useVerseAudioPlayer(verses: PageVerse[], onPageEnd?: () => void) {
  const [state, setState] = useState<AudioState>({ status: 'idle', activeVerseKey: null });
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playlistRef = useRef<PageVerse[]>([]);
  const currentIdxRef = useRef(-1);
  const loadTokenRef = useRef(0);
  const onPageEndRef = useRef(onPageEnd);
  const waitingForNextPage = useRef(false);
  const isActiveRef = useRef(false);
  const playFnRef = useRef<(idx: number) => void>(() => {});
  const playbackRateRef = useRef(1);
  const keepAliveCtxRef = useRef<AudioContext | null>(null);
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

  // Silent oscillator keeps iOS audio session alive between verse transitions
  const startKeepAlive = useCallback(() => {
    if (keepAliveCtxRef.current) return;
    try {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.value = 0.001; // near-silent
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      keepAliveCtxRef.current = ctx;
    } catch { /* AudioContext not supported */ }
  }, []);

  const stopKeepAlive = useCallback(() => {
    try { keepAliveCtxRef.current?.close(); } catch { /* ignore */ }
    keepAliveCtxRef.current = null;
  }, []);

  // When verses change and we're waiting for next page data, auto-play
  useEffect(() => {
    playlistRef.current = verses;
    if (waitingForNextPage.current && verses.length > 0 && verses[0]?.audioUrl) {
      waitingForNextPage.current = false;
      setTimeout(() => playFnRef.current(0), 100);
    }
  }, [verses]);

  // Get or create the persistent audio element (created on first user play)
  const getOrCreateAudio = useCallback((): HTMLAudioElement => {
    if (!audioRef.current) {
      const el = new Audio();
      el.preload = 'auto';

      // Attach core listeners ONCE
      el.addEventListener('ended', () => {
        if (!isActiveRef.current) return;
        const idx = currentIdxRef.current;

        // Handle verse repeat
        const target = repeatTargetRef.current;
        if (target !== 0) {
          repeatCountRef.current++;
          if (target === -1 || repeatCountRef.current < target) {
            playFnRef.current(idx);
            return;
          }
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
          isActiveRef.current = false;
          setState({ status: 'idle', activeVerseKey: null });
        }
      });

      el.addEventListener('error', () => {
        if (!isActiveRef.current) return;
        isActiveRef.current = false;
        setState({ status: 'idle', activeVerseKey: null });
      });

      audioRef.current = el;
    }
    return audioRef.current;
  }, []);

  // Prefetch next verse audio URL to warm browser/SW cache
  const prefetchNext = useCallback((currentIdx: number) => {
    const nextVerse = playlistRef.current[currentIdx + 1];
    if (nextVerse?.audioUrl) {
      fetch(nextVerse.audioUrl, { mode: 'no-cors' }).catch(() => {});
    }
  }, []);

  // Update Media Session metadata
  const updateMediaSession = useCallback((verseKey: string) => {
    if (!('mediaSession' in navigator)) return;
    const [surah, verse] = verseKey.split(':');
    navigator.mediaSession.metadata = new MediaMetadata({
      title: `Surah ${surah}, Verse ${verse}`,
      artist: 'Al-Qari',
      album: 'The Noble Quran',
      artwork: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
    });

    navigator.mediaSession.setActionHandler('play', () => {
      audioRef.current?.play();
      setState(s => ({ ...s, status: 'playing' }));
    });
    navigator.mediaSession.setActionHandler('pause', () => {
      audioRef.current?.pause();
      setState(s => ({ ...s, status: 'paused' }));
    });
    navigator.mediaSession.setActionHandler('nexttrack', () => {
      const next = currentIdxRef.current + 1;
      if (next < playlistRef.current.length) playFnRef.current(next);
    });
    navigator.mediaSession.setActionHandler('previoustrack', () => {
      const prev = currentIdxRef.current - 1;
      if (prev >= 0) playFnRef.current(prev);
    });
  }, []);

  // Core play function — changes src on persistent element
  function playAtIndex(idx: number) {
    const verse = playlistRef.current[idx];
    if (!verse?.audioUrl) {
      if (isActiveRef.current && onPageEndRef.current) {
        waitingForNextPage.current = true;
        setState({ status: 'loading', activeVerseKey: null });
        onPageEndRef.current();
      } else {
        isActiveRef.current = false;
        setState({ status: 'idle', activeVerseKey: null });
      }
      return;
    }

    isActiveRef.current = true;
    currentIdxRef.current = idx;
    startKeepAlive();
    const token = ++loadTokenRef.current;
    const audio = getOrCreateAudio();

    setState({ status: 'loading', activeVerseKey: verse.verseKey });
    updateMediaSession(verse.verseKey);

    // Change src on the existing element
    audio.src = verse.audioUrl;
    audio.playbackRate = playbackRateRef.current;
    audio.load();

    const tryPlay = () => {
      if (loadTokenRef.current !== token) return; // stale
      audio.play().then(() => {
        if (loadTokenRef.current !== token) return;
        setState({ status: 'playing', activeVerseKey: verse.verseKey });
        prefetchNext(idx);
      }).catch((err) => {
        if (loadTokenRef.current !== token) return;
        if (err.name === 'NotAllowedError') {
          // iOS blocked autoplay — show "tap to continue" state
          setState({ status: 'blocked', activeVerseKey: verse.verseKey });
        } else {
          isActiveRef.current = false;
          setState({ status: 'idle', activeVerseKey: null });
        }
      });
    };

    if (audio.readyState >= 3) {
      tryPlay();
    } else {
      const onCanPlay = () => {
        if (loadTokenRef.current !== token) return;
        tryPlay();
      };
      audio.addEventListener('canplay', onCanPlay, { once: true });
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
      audioRef.current.play().then(() => {
        setState((s) => ({ ...s, status: 'playing' }));
      }).catch(() => {
        setState((s) => ({ ...s, status: 'blocked' }));
      });
    }
  }, []);

  const stop = useCallback(() => {
    isActiveRef.current = false;
    waitingForNextPage.current = false;
    loadTokenRef.current++;
    currentIdxRef.current = -1;
    stopKeepAlive();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }
    setState({ status: 'idle', activeVerseKey: null });
  }, [stopKeepAlive]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
      }
      stopKeepAlive();
    };
  }, [stopKeepAlive]);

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
