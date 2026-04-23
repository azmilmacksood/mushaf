import { useState, useEffect, useRef } from 'react';

const QCF_FONT_BASE =
  'https://cdn.jsdelivr.net/gh/quran/quran.com-frontend-next@aff1a035/public/fonts/quran/hafs/v2/woff2';

/**
 * Returns the font-family name for a given Mushaf page.
 */
export function getQcfFontFamily(pageNumber: number): string {
  return `p${pageNumber}-v2`;
}

/**
 * Dynamically loads QCF v2 font files for the given page numbers.
 * Returns the set of page numbers whose fonts have been loaded.
 */
export function useQcfFont(pageNumbers: number[]): Set<number> {
  const [loadedPages, setLoadedPages] = useState<Set<number>>(new Set());
  const loadingRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    for (const pageNum of pageNumbers) {
      if (loadedPages.has(pageNum) || loadingRef.current.has(pageNum)) continue;

      loadingRef.current.add(pageNum);
      const fontName = getQcfFontFamily(pageNum);
      const fontFace = new FontFace(
        fontName,
        `url('${QCF_FONT_BASE}/p${pageNum}.woff2') format('woff2')`,
        { display: 'block' }
      );

      document.fonts.add(fontFace);
      fontFace
        .load()
        .then(() => {
          setLoadedPages((prev) => new Set(prev).add(pageNum));
        })
        .catch((err) => {
          console.warn(`Failed to load QCF font for page ${pageNum}:`, err);
        })
        .finally(() => {
          loadingRef.current.delete(pageNum);
        });
    }
  }, [pageNumbers, loadedPages]);

  return loadedPages;
}
