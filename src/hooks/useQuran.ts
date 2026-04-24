import { useState, useEffect } from 'react';
import { fetchSurahList, fetchChapterAudio } from '../api/quran';
import type { SurahMeta, ChapterAudio } from '../api/quran';

export function useSurahList() {
  const [surahs, setSurahs] = useState<SurahMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchSurahList()
      .then(setSurahs)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  return { surahs, loading, error };
}

const audioCache = new Map<number, ChapterAudio>();

export function useChapterAudio(chapterNumber: number | null) {
  const [chapterAudio, setChapterAudio] = useState<ChapterAudio | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (chapterNumber === null) return;
    if (audioCache.has(chapterNumber)) {
      setChapterAudio(audioCache.get(chapterNumber)!);
      return;
    }
    setLoading(true);
    setError(null);
    fetchChapterAudio(chapterNumber)
      .then((d) => {
        audioCache.set(chapterNumber, d);
        setChapterAudio(d);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [chapterNumber]);

  return { chapterAudio, loading, error };
}

