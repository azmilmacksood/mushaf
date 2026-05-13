import { useState, useEffect, useRef, useCallback } from 'react';
import { getQcfFontUrl, getQcfFontFaceName } from '../api/quran';
import { loadMushafLayout, getStaticPageWords } from '../data/mushafLayout';
import type { QcfWordData } from '../api/quran';

const TOTAL_PAGES = 604;

// Module-level cache shared across renders
const pageCache = new Map<number, QcfWordData[]>();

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
 * Uses static layout (fai9al7dad + ayahinfo) as primary source — no API dependency.
 * Preloads adjacent page fonts.
 */
export function usePageQcfData(pageNumber: number) {
  const [words, setWords] = useState<QcfWordData[]>(() => pageCache.get(pageNumber) ?? []);
  const [loading, setLoading] = useState(!pageCache.has(pageNumber));
  const layoutLoadedRef = useRef(false);

  const getPageWords = useCallback((page: number): QcfWordData[] | null => {
    if (pageCache.has(page)) return pageCache.get(page)!;
    const staticWords = getStaticPageWords(page);
    if (staticWords) {
      pageCache.set(page, staticWords);
      return staticWords;
    }
    return null;
  }, []);

  useEffect(() => {
    // If cached, use immediately
    const cached = getPageWords(pageNumber);
    if (cached) {
      setWords(cached);
      setLoading(false);
      // Prefetch adjacent fonts
      preloadPageFont(pageNumber - 1);
      preloadPageFont(pageNumber + 1);
      return;
    }

    // Need to load the static layout first
    setLoading(true);
    setWords([]);

    loadMushafLayout().then(() => {
      layoutLoadedRef.current = true;
      const data = getPageWords(pageNumber);
      if (data) {
        setWords(data);
        // Prefetch adjacent fonts
        preloadPageFont(pageNumber - 1);
        preloadPageFont(pageNumber + 1);
      }
      setLoading(false);
    }).catch((e) => {
      console.error('Failed to load mushaf layout:', e);
      setLoading(false);
    });
  }, [pageNumber, getPageWords]);

  return { words, loading };
}
