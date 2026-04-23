import { useState, useEffect } from 'react';
import { fetchSurahList, fetchSurah } from '../api/quran';
import type { SurahMeta, SurahData } from '../api/quran';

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
