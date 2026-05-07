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
  isBookmarked?: (verseKey: string) => boolean;
  getBookmarkColor?: (verseKey: string) => string | undefined;
  onPageChange: (page: number) => void;
  onVerseSelect: (verseKey: string) => void;
  onVerseLongPress?: (verseKey: string) => void;
  onToggleFullscreen: () => void;
  onSwipeDown?: () => void;
  onSwipeUp?: () => void;
}

export function MushafViewer({
  currentPage,
  fullscreen,
  pageWords,
  activeVerseKey,
  selectedVerseKey,
  isBookmarked,
  getBookmarkColor,
  onPageChange,
  onVerseSelect,
  onVerseLongPress,
  onToggleFullscreen,
  onSwipeDown,
  onSwipeUp,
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
    const startY = touchStartRef.current.y;
    const viewportH = window.innerHeight;
    touchStartRef.current = null;

    // Horizontal swipe — page navigation
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx > 0) goNext();
      else goPrev();
      return;
    }

    // Vertical swipe — panel triggers (mobile only)
    if (Math.abs(dy) > 60 && Math.abs(dy) > Math.abs(dx) * 1.5) {
      if (dy > 0 && startY < viewportH * 0.3 && onSwipeDown) {
        onSwipeDown();
      } else if (dy < 0 && startY > viewportH * 0.7 && onSwipeUp) {
        onSwipeUp();
      }
    }
  }, [goPrev, goNext, onSwipeDown, onSwipeUp]);

  return (
    <div
      ref={containerRef}
      className="flex flex-col items-center h-full py-1 px-0 sm:py-2 sm:px-4"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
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
    </div>
  );
}
