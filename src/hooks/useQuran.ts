import { useState, useEffect } from 'react';
import { fetchSurahList, fetchSurah, fetchChapterAudio, fetchPageCoords } from '../api/quran';
import type { SurahMeta, SurahData, ChapterAudio, AyahCoord } from '../api/quran';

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

// ── Page coordinate data (ayah bounding boxes) ─────────────────────────────

const coordCache = new Map<number, AyahCoord[]>();

export function usePageCoords(pageNumber: number | null) {
  const [coords, setCoords] = useState<AyahCoord[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (pageNumber === null) return;
    if (coordCache.has(pageNumber)) {
      setCoords(coordCache.get(pageNumber)!);
      return;
    }
    setLoading(true);
    fetchPageCoords(pageNumber)
      .then((data) => {
        coordCache.set(pageNumber, data);
        setCoords(data);
      })
      .catch(() => setCoords([]))
      .finally(() => setLoading(false));
  }, [pageNumber]);

  return { coords, loading };
}
