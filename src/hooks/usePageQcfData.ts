import { useState, useEffect, useRef, useCallback } from 'react';
import { fetchPageQcfWords, getQcfFontUrl, getQcfFontFaceName } from '../api/quran';
import type { QcfWordData } from '../api/quran';

const TOTAL_PAGES = 604;

// Module-level cache shared across renders
const pageCache = new Map<number, QcfWordData[]>();
const prefetchingPages = new Set<number>();

/**
 * Fetches QCF word data for a given Mushaf page.
 * Caches results and preloads adjacent pages (+1, -1) data and fonts.
 */
export function usePageQcfData(pageNumber: number) {
  const [words, setWords] = useState<QcfWordData[]>(() => pageCache.get(pageNumber) ?? []);
  const [loading, setLoading] = useState(!pageCache.has(pageNumber));
  const abortRef = useRef<AbortController | null>(null);

  const prefetchPage = useCallback((page: number) => {
    if (page < 1 || page > TOTAL_PAGES) return;
    if (pageCache.has(page) || prefetchingPages.has(page)) return;
    prefetchingPages.add(page);

    // Prefetch data
    fetchPageQcfWords(page)
      .then((data) => {
        pageCache.set(page, data);
        prefetchingPages.delete(page);
      })
      .catch(() => {
        prefetchingPages.delete(page);
      });

    // Prefetch font
    const fontName = getQcfFontFaceName(page);
    const fontUrl = getQcfFontUrl(page);
    // Check if font is already loaded/loading
    const existing = Array.from(document.fonts).find(f => f.family === fontName);
    if (!existing) {
      const fontFace = new FontFace(fontName, `url('${fontUrl}') format('woff2')`, { display: 'block' });
      document.fonts.add(fontFace);
      fontFace.load().catch(() => {});
    }
  }, []);

  useEffect(() => {
    // If cached, use immediately
    if (pageCache.has(pageNumber)) {
      setWords(pageCache.get(pageNumber)!);
      setLoading(false);
      // Still prefetch adjacent
      prefetchPage(pageNumber - 1);
      prefetchPage(pageNumber + 1);
      return;
    }

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setLoading(true);
    setWords([]);
    fetchPageQcfWords(pageNumber, ctrl.signal)
      .then((data) => {
        if (!ctrl.signal.aborted) {
          pageCache.set(pageNumber, data);
          setWords(data);
          // Prefetch adjacent pages
          prefetchPage(pageNumber - 1);
          prefetchPage(pageNumber + 1);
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
  }, [pageNumber, prefetchPage]);

  return { words, loading };
}
