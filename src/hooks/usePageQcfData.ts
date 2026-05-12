import { useState, useEffect, useRef, useCallback } from 'react';
import { fetchPageQcfWords, getQcfFontUrl, getQcfFontFaceName } from '../api/quran';
import type { QcfWordData } from '../api/quran';

const TOTAL_PAGES = 604;

// Module-level cache shared across renders
const pageCache = new Map<number, QcfWordData[]>();
const prefetchingPages = new Set<number>();

/** Eagerly preload QCF font for a given page. Returns a promise that resolves when loaded. */
export function preloadPageFont(page: number): Promise<void> {
  if (page < 1 || page > TOTAL_PAGES) return Promise.resolve();
  const fontName = getQcfFontFaceName(page);
  const existing = Array.from(document.fonts).find(f => f.family === fontName);
  if (existing) return existing.load().then(() => {}).catch(() => {});
  const fontFace = new FontFace(fontName, `url('${getQcfFontUrl(page)}') format('woff2')`, { display: 'block' });
  document.fonts.add(fontFace);
  return fontFace.load().then(() => {}).catch(() => {});
}

/**
 * Fetches QCF word data for a given Mushaf page.
 * Caches results and preloads adjacent pages (+1, -1) data and fonts.
 * Passes module cache to fetchPageQcfWords so adjacent page data
 * extracted from the same API responses is cached automatically.
 */
export function usePageQcfData(pageNumber: number) {
  const [words, setWords] = useState<QcfWordData[]>(() => pageCache.get(pageNumber) ?? []);
  const [loading, setLoading] = useState(!pageCache.has(pageNumber));
  const abortRef = useRef<AbortController | null>(null);

  const prefetchPage = useCallback((page: number) => {
    if (page < 1 || page > TOTAL_PAGES) return;
    if (pageCache.has(page) || prefetchingPages.has(page)) return;
    prefetchingPages.add(page);

    // Prefetch data (pass cache so adjacent data is auto-stored)
    fetchPageQcfWords(page, undefined, pageCache)
      .then((data) => {
        pageCache.set(page, data);
        prefetchingPages.delete(page);
      })
      .catch(() => {
        prefetchingPages.delete(page);
      });

    // Prefetch font
    preloadPageFont(page);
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
    fetchPageQcfWords(pageNumber, ctrl.signal, pageCache)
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
