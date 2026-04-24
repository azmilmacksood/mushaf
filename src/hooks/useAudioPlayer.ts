import { useState, useRef, useCallback, useEffect } from 'react';
import type { ChapterAudio } from '../api/quran';
import type { DisplayToken } from '../context/RecitationContext';

export type AudioStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error';

interface UseAudioPlayerOptions {
  chapterAudio: ChapterAudio | null;
  tokens: DisplayToken[];
  onHighlightWord: (recitationIndex: number) => void;
}

/**
 * Build a flat timeline: for each recitable word, the audio start/end in ms.
 * Maps verse_key + word_position → recitationIndex via the tokens array.
 */
function buildTimeline(
  chapterAudio: ChapterAudio,
  tokens: DisplayToken[]
) {
  // Build lookup: "surah:verse" → { wordPosition → recitationIndex }
  const lookup = new Map<string, Map<number, number>>();
  for (const token of tokens) {
    if (token.recitationIndex === null) continue;
    const key = token.verseKey;
    if (!lookup.has(key)) lookup.set(key, new Map());
    lookup.get(key)!.set(token.wordPosition, token.recitationIndex);
  }

  const timeline: { recitationIndex: number; startMs: number; endMs: number }[] = [];
  for (const vt of chapterAudio.verseTimings) {
    const verseLookup = lookup.get(vt.verseKey);
    if (!verseLookup) continue;
    for (const seg of vt.segments) {
      const ri = verseLookup.get(seg.wordPosition);
      if (ri !== undefined) {
        timeline.push({ recitationIndex: ri, startMs: seg.startMs, endMs: seg.endMs });
      }
    }
  }
  // Sort by start time
  timeline.sort((a, b) => a.startMs - b.startMs);
  return timeline;
}

export function useAudioPlayer({
  chapterAudio,
  tokens,
  onHighlightWord,
}: UseAudioPlayerOptions) {
  const [status, setStatus] = useState<AudioStatus>('idle');
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [activeVerseKey, setActiveVerseKey] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number>(0);
  const lastRevealedRef = useRef(-1);
  const timelineRef = useRef<ReturnType<typeof buildTimeline>>([]);

  // Rebuild timeline when data changes
  useEffect(() => {
    if (chapterAudio && tokens.length > 0) {
      timelineRef.current = buildTimeline(chapterAudio, tokens);
    }
  }, [chapterAudio, tokens]);

  const tick = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || audio.paused) return;

    const ms = audio.currentTime * 1000;
    setCurrentTimeMs(ms);

    // Determine current verse from verse timings
    if (chapterAudio) {
      for (let i = chapterAudio.verseTimings.length - 1; i >= 0; i--) {
        const vt = chapterAudio.verseTimings[i];
        if (ms >= vt.timestampFrom) {
          setActiveVerseKey(vt.verseKey);
          break;
        }
      }
    }

    const timeline = timelineRef.current;
    for (let i = timeline.length - 1; i >= 0; i--) {
      if (ms >= timeline[i].startMs && timeline[i].recitationIndex > lastRevealedRef.current) {
        for (let j = lastRevealedRef.current + 1; j <= timeline[i].recitationIndex; j++) {
          onHighlightWord(j);
        }
        lastRevealedRef.current = timeline[i].recitationIndex;
        break;
      }
    }

    rafRef.current = requestAnimationFrame(tick);
  }, [onHighlightWord, chapterAudio]);

  const play = useCallback(() => {
    if (!chapterAudio) return;

    if (audioRef.current && status === 'paused') {
      audioRef.current.play();
      setStatus('playing');
      rafRef.current = requestAnimationFrame(tick);
      return;
    }

    // Create new audio element
    const audio = new Audio(chapterAudio.audioUrl);
    audioRef.current = audio;
    lastRevealedRef.current = -1;
    setStatus('loading');

    audio.addEventListener('canplay', () => {
      audio.play();
      setStatus('playing');
      rafRef.current = requestAnimationFrame(tick);
    }, { once: true });

    audio.addEventListener('ended', () => {
      setStatus('ended');
      cancelAnimationFrame(rafRef.current);
    });

    audio.addEventListener('error', () => {
      setStatus('error');
      cancelAnimationFrame(rafRef.current);
    });

    audio.load();
  }, [chapterAudio, status, tick]);

  const pause = useCallback(() => {
    audioRef.current?.pause();
    setStatus('paused');
    cancelAnimationFrame(rafRef.current);
  }, []);

  const stop = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current = null;
    }
    lastRevealedRef.current = -1;
    setCurrentTimeMs(0);
    setStatus('idle');
  }, []);

  const seekToVerse = useCallback((verseKey: string) => {
    if (!chapterAudio || !audioRef.current) return;
    const vt = chapterAudio.verseTimings.find(v => v.verseKey === verseKey);
    if (vt) {
      audioRef.current.currentTime = vt.timestampFrom / 1000;
      // Reset last revealed to just before this verse's first word
      const timeline = timelineRef.current;
      const firstInVerse = timeline.find(t => t.startMs >= vt.timestampFrom);
      if (firstInVerse) {
        lastRevealedRef.current = firstInVerse.recitationIndex - 1;
      }
    }
  }, [chapterAudio]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      cancelAnimationFrame(rafRef.current);
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
    };
  }, []);

  return { status, currentTimeMs, activeVerseKey, play, pause, stop, seekToVerse };
}
