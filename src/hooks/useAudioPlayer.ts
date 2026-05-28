import { useState, useRef, useCallback, useEffect } from 'react';
import type { PageVerse } from '../api/quran';
import type { VersePause } from './useSettings';

export type AudioStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'blocked';

interface AudioState {
  status: AudioStatus;
  activeVerseKey: string | null;
}

const VERSE_PAUSE_MS: Record<VersePause, number> = {
  none: 0,
  short: 1500,
  default: 3000,
  long: 6000,
};

/**
 * Verse-level audio player. Reuses a single HTMLAudioElement to avoid iOS
 * autoplay restrictions and support lock-screen / background playback.
 */

export function useVerseAudioPlayer(verses: PageVerse[], onPageEnd?: () => void, surahName?: string, reciterName?: string, verseRepeat?: number, versePause?: VersePause) {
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
  const [playbackRate, setPlaybackRateState] = useState(() => {
    try { const s = localStorage.getItem('audioPlaybackRate'); if (s) return Number(s) || 1; } catch { /* ignore */ }
    return 1;
  });

  // Repeat: 0 = off, N = repeat N times total, -1 = infinite
  const repeatTargetRef = useRef(0);
  const repeatCountRef = useRef(0);
  const [repeatMode, setRepeatModeState] = useState(0);
  const versePauseRef = useRef<VersePause>(versePause ?? 'none');
  const pauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setRepeatMode = useCallback((mode: number) => {
    repeatTargetRef.current = mode;
    repeatCountRef.current = 0;
    setRepeatModeState(mode);
  }, []);

  // Sync verseRepeat setting to repeat mode
  useEffect(() => {
    const repeat = verseRepeat ?? 1;
    repeatTargetRef.current = repeat <= 1 ? 0 : repeat;
    repeatCountRef.current = 0;
    setRepeatModeState(repeat <= 1 ? 0 : repeat);
  }, [verseRepeat]);

  // Sync versePause setting
  useEffect(() => {
    versePauseRef.current = versePause ?? 'none';
  }, [versePause]);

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

  // Get or create the persistent audio element (created on first user play)
  const getOrCreateAudio = useCallback((): HTMLAudioElement => {
    if (!audioRef.current) {
      const el = new Audio();
      el.preload = 'auto';

      // Attach core listeners ONCE
      el.addEventListener('ended', () => {
        if (!isActiveRef.current) return;
        const idx = currentIdxRef.current;

        // Handle verse repeat (no pause between repeats)
        const target = repeatTargetRef.current;
        if (target !== 0) {
          repeatCountRef.current++;
          if (target === -1 || repeatCountRef.current < target) {
            playFnRef.current(idx);
            return;
          }
          repeatCountRef.current = 0;
        }

        // Determine pause duration before next verse
        const pauseMs = VERSE_PAUSE_MS[versePauseRef.current] || 0;

        const advanceToNext = () => {
          if (!isActiveRef.current) return;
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
        };

        if (pauseMs > 0) {
          setState(s => ({ ...s, status: 'paused' }));
          pauseTimerRef.current = setTimeout(advanceToNext, pauseMs);
        } else {
          advanceToNext();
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

  const AUDIO_CACHE_NAME = 'quran-audio-v1';

  // Cache audio in Cache API for persistent local storage
  const cacheAudio = useCallback(async (url: string) => {
    try {
      if (!('caches' in window)) return;
      const cache = await caches.open(AUDIO_CACHE_NAME);
      const cached = await cache.match(url);
      if (!cached) {
        const resp = await fetch(url);
        if (resp.ok) await cache.put(url, resp);
      }
    } catch { /* ignore cache errors */ }
  }, []);

  // Get audio URL from cache or network
  const getAudioUrl = useCallback(async (url: string): Promise<string> => {
    try {
      if (!('caches' in window)) return url;
      const cache = await caches.open(AUDIO_CACHE_NAME);
      const cached = await cache.match(url);
      if (cached) {
        const blob = await cached.blob();
        return URL.createObjectURL(blob);
      }
    } catch { /* fall through to network */ }
    return url;
  }, []);

  // Prefetch next verses to eliminate gaps
  const preloadAudioRef = useRef<HTMLAudioElement | null>(null);
  const prefetchNext = useCallback((currentIdx: number) => {
    const playlist = playlistRef.current;
    // Preload next verse with a hidden Audio element for instant playback
    const next = playlist[currentIdx + 1];
    if (next?.audioUrl) {
      if (!preloadAudioRef.current) preloadAudioRef.current = new Audio();
      preloadAudioRef.current.src = next.audioUrl;
      preloadAudioRef.current.preload = 'auto';
      preloadAudioRef.current.load();
      cacheAudio(next.audioUrl);
    }
    // Also cache the verse after that
    const next2 = playlist[currentIdx + 2];
    if (next2?.audioUrl) cacheAudio(next2.audioUrl);
  }, [cacheAudio]);

  const surahNameRef = useRef(surahName);
  useEffect(() => { surahNameRef.current = surahName; }, [surahName]);

  const reciterNameRef = useRef(reciterName);
  useEffect(() => { reciterNameRef.current = reciterName; }, [reciterName]);

  // Update Media Session metadata
  const updateMediaSession = useCallback((verseKey: string) => {
    if (!('mediaSession' in navigator)) return;
    const [surah, verse] = verseKey.split(':');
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
    const token = ++loadTokenRef.current;
    const audio = getOrCreateAudio();

    setState({ status: 'loading', activeVerseKey: verse.verseKey });
    updateMediaSession(verse.verseKey);

    // Try cache first for gapless playback, fall back to network
    getAudioUrl(verse.audioUrl).then((resolvedUrl) => {
      if (loadTokenRef.current !== token) return;
      audio.src = resolvedUrl;
      audio.playbackRate = playbackRateRef.current;
      audio.load();

      const tryPlay = () => {
        if (loadTokenRef.current !== token) return;
        audio.play().then(() => {
          if (loadTokenRef.current !== token) return;
          setState({ status: 'playing', activeVerseKey: verse.verseKey });
          prefetchNext(idx);
        }).catch((err) => {
          if (loadTokenRef.current !== token) return;
          if (err.name === 'NotAllowedError') {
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
        audio.addEventListener('canplay', () => {
          if (loadTokenRef.current !== token) return;
          tryPlay();
        }, { once: true });
      }
    });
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
    if (pauseTimerRef.current) { clearTimeout(pauseTimerRef.current); pauseTimerRef.current = null; }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }
    setState({ status: 'idle', activeVerseKey: null });
  }, []);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
      }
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
