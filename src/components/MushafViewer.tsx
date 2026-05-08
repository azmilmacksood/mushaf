import { useEffect, useRef, useCallback } from 'react';
import { MushafFontPage } from './MushafFontPage';
import type { QcfWordData } from '../api/quran';

const TOTAL_PAGES = 604;

interface MushafViewerProps {
  currentPage: number;
  fullscreen: boolean;
  pageWords: QcfWordData[];
  activeVerseKey: string | null;
  selectedVerseKey: string | null;
  activeSurahName?: string;
  isBookmarked?: (verseKey: string) => boolean;
  getBookmarkColor?: (verseKey: string) => string | undefined;
  onPageChange: (page: number) => void;
  onVerseSelect: (verseKey: string) => void;
  onVerseLongPress?: (verseKey: string) => void;
  onToggleFullscreen: () => void;
}

export function MushafViewer({
  currentPage,
  fullscreen,
  pageWords,
  activeVerseKey,
  selectedVerseKey,
  activeSurahName,
  isBookmarked,
  getBookmarkColor,
  onPageChange,
  onVerseSelect,
  onVerseLongPress,
  onToggleFullscreen,
}: MushafViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const goPrev = useCallback(() => onPageChange(Math.max(1, currentPage - 1)), [currentPage, onPageChange]);
  const goNext = useCallback(() => onPageChange(Math.min(TOTAL_PAGES, currentPage + 1)), [currentPage, onPageChange]);

  // Mouse wheel page navigation (desktop)
  const wheelCooldown = useRef(false);
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => {
      if (wheelCooldown.current) return;
      if (Math.abs(e.deltaY) < 30) return;
      e.preventDefault();
      wheelCooldown.current = true;
      if (e.deltaY > 0) goNext();
      else goPrev();
      setTimeout(() => { wheelCooldown.current = false; }, 300);
    };
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, [goPrev, goNext]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      if (e.key === 'Escape' && fullscreen) {
        onToggleFullscreen();
        return;
      }

      if (e.key === 'ArrowRight') goPrev();
      else if (e.key === 'ArrowLeft') goNext();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [goPrev, goNext, fullscreen, onToggleFullscreen]);

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, []);

  const onTouchEnd = useCallback((e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    // Horizontal swipe — page navigation
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx > 0) goNext();
      else goPrev();
      return;
    }
  }, [goPrev, goNext]);

  // Compute juz from page number
  const juzNumber = (() => {
    const JUZ_START_PAGES = [1,22,42,62,82,102,121,142,162,182,201,222,242,262,282,302,322,332,362,382,402,422,442,462,482,502,522,542,562,582];
    for (let j = JUZ_START_PAGES.length; j >= 1; j--) {
      if (currentPage >= JUZ_START_PAGES[j - 1]) return j;
    }
    return 1;
  })();

  return (
    <div
      ref={containerRef}
      className="flex flex-col items-center h-full py-0 px-0 sm:py-2 sm:px-4 relative"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {/* Mobile top info bar */}
      <div className="lg:hidden flex items-center justify-between w-full px-4 py-2 text-xs text-gray-500 dark:text-gray-400 shrink-0">
        <span className="font-medium text-emerald-700 dark:text-emerald-400">{activeSurahName ?? ''}</span>
        <span>Juz {juzNumber}</span>
      </div>

      <div className="flex-1 min-h-0 flex items-center justify-center w-full">
        {/* Mushaf page */}
        <div className="mushaf-font-page__container flex-1 min-w-0" dir="rtl">
          <MushafFontPage
            pageNumber={currentPage}
            words={pageWords}
            activeVerseKey={activeVerseKey}
            selectedVerseKey={selectedVerseKey}
            isBookmarked={isBookmarked}
            getBookmarkColor={getBookmarkColor}
            onVerseSelect={onVerseSelect}
            onVerseLongPress={onVerseLongPress}
          />
        </div>
      </div>

      {/* Mobile bottom navigation */}
      <div className="lg:hidden flex items-center justify-between w-full px-4 py-2 shrink-0">
        <button
          onClick={goNext}
          disabled={currentPage >= TOTAL_PAGES}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/30 rounded-lg disabled:opacity-30 transition-colors"
        >
          <span>▶</span> Next
        </button>
        <span className="text-sm font-semibold text-gray-600 dark:text-gray-300">
          {currentPage} / {TOTAL_PAGES}
        </span>
        <button
          onClick={goPrev}
          disabled={currentPage <= 1}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/30 rounded-lg disabled:opacity-30 transition-colors"
        >
          Prev <span>◀</span>
        </button>
      </div>

    </div>
  );
}
