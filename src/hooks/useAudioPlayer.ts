import { useState, useRef, useCallback, useEffect } from 'react';
import type { ChapterAudio } from '../api/quran';

export type AudioStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error';

export function useAudioPlayer(chapterAudio: ChapterAudio | null) {
  const [status, setStatus] = useState<AudioStatus>('idle');
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const play = useCallback(() => {
    if (!chapterAudio) return;

    if (audioRef.current && status === 'paused') {
      audioRef.current.play();
      setStatus('playing');
      return;
    }

    const audio = new Audio(chapterAudio.audioUrl);
    audioRef.current = audio;
    setStatus('loading');

    audio.addEventListener('canplay', () => {
      audio.play();
      setStatus('playing');
    }, { once: true });

    audio.addEventListener('ended', () => setStatus('ended'));
    audio.addEventListener('error', () => setStatus('error'));

    audio.load();
  }, [chapterAudio, status]);

  const pause = useCallback(() => {
    audioRef.current?.pause();
    setStatus('paused');
  }, []);

  const stop = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current = null;
    }
    setStatus('idle');
  }, []);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
    };
  }, []);

  return { status, play, pause, stop };
}
