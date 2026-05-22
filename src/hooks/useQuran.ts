import { useState, useEffect, useRef } from 'react';
import { fetchSurahList, fetchPageVerses, fetchPageTranslation, fetchPageAudio, fetchPageWords } from '../api/quran';
import type { SurahMeta, PageVerse } from '../api/quran';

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
 * Prefetches the next page for instant transitions.
 */

// Simple cache for prefetched pages
const pageCache = new Map<string, PageVerse[]>();

function getCacheKey(page: number, translationId: number, reciterId: number) {
  return `${page}:${translationId}:${reciterId}`;
}

async function fetchPageData(
  page: number,
  translationId: number,
  reciterId: number,
  signal: AbortSignal,
): Promise<PageVerse[]> {
  const [vList, tList, audioMap, wordsMap] = await Promise.all([
    fetchPageVerses(page, signal),
    fetchPageTranslation(page, translationId, signal),
    fetchPageAudio(page, reciterId, signal),
    fetchPageWords(page, signal),
  ]);
  return vList.map((v, i) => ({
    ...v,
    translation: tList[i] ?? '',
    audioUrl: audioMap[v.verseKey] ?? undefined,
    words: wordsMap[v.verseKey] ?? undefined,
  }));
}

export function usePageData(
  page: number,
  translationId: number,
  reciterId: number,
) {
  const [verses, setVerses] = useState<PageVerse[]>([]);
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    const cacheKey = getCacheKey(page, translationId, reciterId);
    const cached = pageCache.get(cacheKey);

    if (cached) {
      // Instant load from prefetch cache
      setVerses(cached);
      setLoading(false);
      pageCache.delete(cacheKey);
    } else {
      setLoading(true);
      fetchPageData(page, translationId, reciterId, ctrl.signal)
        .then((merged) => {
          if (ctrl.signal.aborted) return;
          setVerses(merged);
        })
        .catch((e) => {
          if (e instanceof DOMException && e.name === 'AbortError') return;
          console.error('usePageData error:', e);
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setLoading(false);
        });
    }

    // Prefetch next page in the background
    const nextPage = page + 1;
    if (nextPage <= 604) {
      const nextKey = getCacheKey(nextPage, translationId, reciterId);
      if (!pageCache.has(nextKey)) {
        const prefetchCtrl = new AbortController();
        fetchPageData(nextPage, translationId, reciterId, prefetchCtrl.signal)
          .then((merged) => {
            pageCache.set(nextKey, merged);
          })
          .catch(() => { /* ignore prefetch errors */ });
        // Abort prefetch if main page changes
        ctrl.signal.addEventListener('abort', () => prefetchCtrl.abort());
      }
    }

    return () => ctrl.abort();
  }, [page, translationId, reciterId]);

  return { verses, loading };
}
