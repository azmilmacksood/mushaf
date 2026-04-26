import { useEffect, useRef, useCallback } from 'react';
import { MushafPageImage } from './MushafPageImage';
import type { VerseBounds } from '../api/quran';

const TOTAL_PAGES = 604;

interface MushafViewerProps {
  currentPage: number;
  verseBounds: VerseBounds[];
  onPageChange: (page: number) => void;
  onVerseSelect: (verseKey: string) => void;
  disableKeyboard?: boolean;
}

export function MushafViewer({
  currentPage,
  verseBounds,
  onPageChange,
  onVerseSelect,
  disableKeyboard,
}: MushafViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const touchStartX = useRef<number | null>(null);

  const goPrev = useCallback(() => onPageChange(Math.max(1, currentPage - 1)), [currentPage, onPageChange]);
  const goNext = useCallback(() => onPageChange(Math.min(TOTAL_PAGES, currentPage + 1)), [currentPage, onPageChange]);

  // Keyboard: ArrowRight = prev page (towards Fatiha), ArrowLeft = next page (towards Naas) — RTL
  useEffect(() => {
    if (disableKeyboard) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') goPrev();
      else if (e.key === 'ArrowLeft') goNext();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [goPrev, goNext, disableKeyboard]);

  // Swipe: right-to-left = next page (towards Naas), left-to-right = prev page (towards Fatiha) — RTL
  const onTouchStart = useCallback((e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  }, []);

  const onTouchEnd = useCallback((e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(dx) < 50) return;
    if (dx > 0) goPrev();  // swipe right = go towards Fatiha (lower page)
    else goNext();          // swipe left = go towards Naas (higher page)
  }, [goPrev, goNext]);

  return (
    <div
      ref={containerRef}
      className="flex flex-col items-center h-full py-1 px-1 sm:py-2 sm:px-4 touch-none"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <div className="flex-1 min-h-0 flex items-center justify-center w-full gap-2">
        {/* Next page arrow — left side (towards Naas, higher page numbers) */}
        <button
          onClick={goNext}
          disabled={currentPage >= TOTAL_PAGES}
          className="hidden sm:block shrink-0 mb-2 p-1.5 rounded-full bg-white/80 border border-gray-200 shadow-sm disabled:opacity-20 hover:bg-purple-50 hover:border-purple-300 transition-colors"
          title="Next page (←)"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5 text-gray-600">
            <path fillRule="evenodd" d="M11.78 5.22a.75.75 0 010 1.06L8.06 10l3.72 3.72a.75.75 0 11-1.06 1.06l-4.25-4.25a.75.75 0 010-1.06l4.25-4.25a.75.75 0 011.06 0z" clipRule="evenodd" />
          </svg>
        </button>

        <MushafPageImage
          pageNumber={currentPage}
          verseBounds={verseBounds}
          onVerseSelect={onVerseSelect}
        />

        {/* Previous page arrow — right side (towards Fatiha, lower page numbers) */}
        <button
          onClick={goPrev}
          disabled={currentPage <= 1}
          className="hidden sm:block shrink-0 mb-2 p-1.5 rounded-full bg-white/80 border border-gray-200 shadow-sm disabled:opacity-20 hover:bg-purple-50 hover:border-purple-300 transition-colors"
          title="Previous page (→)"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5 text-gray-600">
            <path fillRule="evenodd" d="M8.22 5.22a.75.75 0 011.06 0l4.25 4.25a.75.75 0 010 1.06l-4.25 4.25a.75.75 0 01-1.06-1.06L11.94 10 8.22 6.28a.75.75 0 010-1.06z" clipRule="evenodd" />
          </svg>
        </button>
      </div>
    </div>
  );
}
