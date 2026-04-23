import { useState, useEffect } from 'react';
import { fetchSurahList, fetchSurah, fetchChapterAudio, fetchPageWords } from '../api/quran';
import type { SurahMeta, SurahData, ChapterAudio, PageWord } from '../api/quran';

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

const surahCache = new Map<number, SurahData>();

export function useSurah(number: number | null) {
  const [data, setData] = useState<SurahData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (number === null) return;
    if (surahCache.has(number)) {
      setData(surahCache.get(number)!);
      return;
    }
    setLoading(true);
    setError(null);
    fetchSurah(number)
      .then((d) => {
        surahCache.set(number, d);
        setData(d);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [number]);

  return { data, loading, error };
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

const pageCache = new Map<number, PageWord[]>();

export function usePageWords(pageNumbers: number[]) {
  const [pages, setPages] = useState<Map<number, PageWord[]>>(new Map());
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (pageNumbers.length === 0) return;

    const missing = pageNumbers.filter((p) => !pageCache.has(p));
    if (missing.length === 0) {
      const map = new Map<number, PageWord[]>();
      for (const p of pageNumbers) map.set(p, pageCache.get(p)!);
      setPages(map);
      return;
    }

    setLoading(true);
    Promise.all(missing.map((p) => fetchPageWords(p).then((w) => ({ page: p, words: w }))))
      .then((results) => {
        for (const r of results) pageCache.set(r.page, r.words);
        const map = new Map<number, PageWord[]>();
        for (const p of pageNumbers) map.set(p, pageCache.get(p)!);
        setPages(map);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [pageNumbers.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  return { pages, loading };
}
