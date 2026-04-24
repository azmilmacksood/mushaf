import { useEffect, useRef, useCallback } from 'react';
import { MushafPageImage } from './MushafPageImage';
import type { VerseBounds } from '../api/quran';

const TOTAL_PAGES = 604;

interface MushafViewerProps {
  currentPage: number;
  verseBounds: VerseBounds[];
  selectedVerseKey: string | null;
  onPageChange: (page: number) => void;
  onVerseSelect: (verseKey: string) => void;
}

export function MushafViewer({
  currentPage,
  verseBounds,
  selectedVerseKey,
  onPageChange,
  onVerseSelect,
}: MushafViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const touchStartX = useRef<number | null>(null);

  const goPrev = useCallback(() => onPageChange(Math.max(1, currentPage - 1)), [currentPage, onPageChange]);
  const goNext = useCallback(() => onPageChange(Math.min(TOTAL_PAGES, currentPage + 1)), [currentPage, onPageChange]);

  // Keyboard navigation
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === 'ArrowRight') goNext();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [goPrev, goNext]);

  // Swipe navigation
  const onTouchStart = useCallback((e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  }, []);

  const onTouchEnd = useCallback((e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(dx) < 50) return; // ignore small swipes
    if (dx > 0) goPrev();
    else goNext();
  }, [goPrev, goNext]);

  return (
    <div
      ref={containerRef}
      className="flex flex-col items-center h-full py-1 px-1 sm:py-2 sm:px-4"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <div className="flex-1 min-h-0 flex items-center justify-center w-full">
        <MushafPageImage
          pageNumber={currentPage}
          verseBounds={verseBounds}
          selectedVerseKey={selectedVerseKey}
          onVerseSelect={onVerseSelect}
        />
      </div>

      {/* Page indicator */}
      <span className="text-xs text-gray-400 tabular-nums mt-1 shrink-0">
        {currentPage} / {TOTAL_PAGES}
      </span>
    </div>
  );
}
