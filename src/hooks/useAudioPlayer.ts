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
 * A silent looping audio element ("bridge") keeps the iOS audio session alive
 * during verse transitions, preventing PWA lockscreen suspension.
 */

// Tiny 0.5s silent WAV — keeps iOS audio session alive between verses
const SILENT_WAV = (() => {
  const sr = 8000, dur = 0.5, ch = 1, bps = 16;
  const samples = sr * dur;
  const dataSize = samples * ch * (bps / 8);
  const buf = new ArrayBuffer(44 + dataSize);
  const v = new DataView(buf);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + dataSize, true); w(8, 'WAVE');
  w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
  v.setUint16(22, ch, true); v.setUint32(24, sr, true);
  v.setUint32(28, sr * ch * (bps / 8), true); v.setUint16(32, ch * (bps / 8), true);
  v.setUint16(34, bps, true); w(36, 'data'); v.setUint32(40, dataSize, true);
  // samples are all zero = silence
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return 'data:audio/wav;base64,' + btoa(binary);
})();

export function useVerseAudioPlayer(verses: PageVerse[], onPageEnd?: () => void) {
  const [state, setState] = useState<AudioState>({ status: 'idle', activeVerseKey: null });
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const bridgeRef = useRef<HTMLAudioElement | null>(null);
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

  // Silent looping audio keeps iOS audio session alive during verse transitions
  const startBridge = useCallback(() => {
    if (bridgeRef.current) return;
    try {
      const el = new Audio(SILENT_WAV);
      el.loop = true;
      el.volume = 0.01;
      el.play().catch(() => {});
      bridgeRef.current = el;
    } catch { /* ignore */ }
  }, []);

  const stopBridge = useCallback(() => {
    if (bridgeRef.current) {
      bridgeRef.current.pause();
      bridgeRef.current.removeAttribute('src');
      bridgeRef.current = null;
    }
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
      artist: 'Mushaf Al-Qari',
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
    startBridge();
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
    stopBridge();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }
    setState({ status: 'idle', activeVerseKey: null });
  }, [stopBridge]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
      }
      stopBridge();
    };
  }, [stopBridge]);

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
