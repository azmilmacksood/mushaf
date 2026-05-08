import { useState, useEffect, useRef } from 'react';
import { fetchPageQcfWords } from '../api/quran';
import type { QcfWordData } from '../api/quran';

/**
 * Fetches QCF word data for a given Mushaf page.
 * Handles cancellation on page change.
 */
export function usePageQcfData(pageNumber: number) {
  const [words, setWords] = useState<QcfWordData[]>([]);
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setLoading(true); // eslint-disable-line react-hooks/set-state-in-effect
    setWords([]); // Clear old page data immediately to prevent flash
    fetchPageQcfWords(pageNumber, ctrl.signal)
      .then((data) => {
        if (!ctrl.signal.aborted) {
          setWords(data);
        }
      })
      .catch((e) => {
        if (e instanceof DOMException && e.name === 'AbortError') return;
        console.error('usePageQcfData error:', e);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });

    return () => ctrl.abort();
  }, [pageNumber]);

  return { words, loading };
}
