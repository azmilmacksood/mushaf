import { useState, useEffect, useRef } from 'react';
import { fetchSurahList, fetchPageVerses, fetchPageTranslation, fetchPageAudio, fetchPageVerseBounds, fetchPageWords } from '../api/quran';
import type { SurahMeta, PageVerse, VerseBounds } from '../api/quran';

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

/**
 * Fetches verses + translation + audio for a page, joined by position.
 * Cancels in-flight requests on page/translation/reciter change.
 */
export function usePageData(
  page: number,
  translationId: number,
  reciterId: number,
) {
  const [verses, setVerses] = useState<PageVerse[]>([]);
  const [verseBounds, setVerseBounds] = useState<VerseBounds[]>([]);
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setLoading(true);
    Promise.all([
      fetchPageVerses(page, ctrl.signal),
      fetchPageTranslation(page, translationId, ctrl.signal),
      fetchPageAudio(page, reciterId, ctrl.signal),
      fetchPageVerseBounds(page, ctrl.signal),
      fetchPageWords(page, ctrl.signal),
    ])
      .then(([vList, tList, audioMap, bounds, wordsMap]) => {
        if (ctrl.signal.aborted) return;
        const merged = vList.map((v, i) => ({
          ...v,
          translation: tList[i] ?? '',
          audioUrl: audioMap[v.verseKey] ?? undefined,
          words: wordsMap[v.verseKey] ?? undefined,
        }));
        setVerses(merged);
        setVerseBounds(bounds);
      })
      .catch((e) => {
        if (e instanceof DOMException && e.name === 'AbortError') return;
        console.error('usePageData error:', e);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });

    return () => ctrl.abort();
  }, [page, translationId, reciterId]);

  return { verses, verseBounds, loading };
}
