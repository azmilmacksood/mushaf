import { useEffect, useRef, useState } from 'react';
import { getQcfFontUrl, getQcfFontFaceName } from '../api/quran';

/**
 * Lazily loads QCF v2 font(s) for the given page numbers via the FontFace API.
 * Tracks which fonts are loaded so components can render glyphs vs fallback.
 */
export function useQcfFont(pageNumbers: number[]) {
  const [loadedPages, setLoadedPages] = useState<Set<number>>(new Set());
  const loadingRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    for (const pageNumber of pageNumbers) {
      if (loadedPages.has(pageNumber) || loadingRef.current.has(pageNumber)) continue;
      loadingRef.current.add(pageNumber);

      const fontName = getQcfFontFaceName(pageNumber);
      const fontUrl = getQcfFontUrl(pageNumber);

      // Check if already available in document
      if (document.fonts.check(`16px "${fontName}"`)) {
        setLoadedPages((prev) => new Set(prev).add(pageNumber)); // eslint-disable-line react-hooks/set-state-in-effect
        loadingRef.current.delete(pageNumber);
        continue;
      }

      const fontFace = new FontFace(
        fontName,
        `url('${fontUrl}') format('woff2')`,
        { display: 'block' },
      );

      document.fonts.add(fontFace);
      fontFace.load().then(() => {
        setLoadedPages((prev) => new Set(prev).add(pageNumber));
        loadingRef.current.delete(pageNumber);
      }).catch((err) => {
        console.warn(`Failed to load QCF font for page ${pageNumber}:`, err);
        loadingRef.current.delete(pageNumber);
      });
    }
  }, [pageNumbers, loadedPages]);

  return {
    isPageFontLoaded: (page: number) => loadedPages.has(page),
    loadedPages,
  };
}
