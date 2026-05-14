import { useEffect, useRef, useCallback, useState } from 'react';
import { MushafQcf4Page } from './MushafQcf4Page';
import type { SwipeDirection } from '../hooks/useSettings';
import type { BookmarkColor } from '../hooks/useBookmarks';

const TOTAL_PAGES = 604;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

interface MushafViewerProps {
  currentPage: number;
  fullscreen: boolean;
  activeVerseKey: string | null;
  selectedVerseKey: string | null;
  activeSurahName?: string;
  swipeDirection?: SwipeDirection;
  getBookmarkColor?: (verseKey: string) => BookmarkColor | undefined;
  onPageChange: (page: number) => void;
  onVerseSelect: (verseKey: string) => void;
  onVerseLongPress?: (verseKey: string) => void;
  onToggleFullscreen: () => void;
  onToggleSidebar?: () => void;
}

export function MushafViewer({
  currentPage,
  fullscreen,
  activeVerseKey,
  selectedVerseKey,
  activeSurahName,
  swipeDirection = 'horizontal',
  getBookmarkColor,
  onPageChange,
  onVerseSelect,
  onVerseLongPress,
  onToggleFullscreen,
  onToggleSidebar,
}: MushafViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const isPanning = useRef(false);
  const panStart = useRef({ x: 0, y: 0, offsetX: 0, offsetY: 0 });
  const [labelsActive, setLabelsActive] = useState(false);
  const labelsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset zoom when page changes
  useEffect(() => {
    setZoom(1);
    setPanOffset({ x: 0, y: 0 });
  }, [currentPage]);

  // Ctrl+Wheel zoom on desktop
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom(z => {
        const newZ = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z - e.deltaY * 0.005));
        if (newZ === 1) setPanOffset({ x: 0, y: 0 });
        return newZ;
      });
    };
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, []);

  // Pointer drag to pan when zoomed (works for both mouse and touch)
  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    if (zoom <= 1) return;
    isPanning.current = true;
    panStart.current = { x: e.clientX, y: e.clientY, offsetX: panOffset.x, offsetY: panOffset.y };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }, [zoom, panOffset]);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (!isPanning.current) return;
    const dx = e.clientX - panStart.current.x;
    const dy = e.clientY - panStart.current.y;
    setPanOffset({ x: panStart.current.offsetX + dx, y: panStart.current.offsetY + dy });
  }, []);

  const handlePointerUp = useCallback(() => {
    isPanning.current = false;
  }, []);

  const goPrev = useCallback(() => onPageChange(Math.max(1, currentPage - 1)), [currentPage, onPageChange]);
  const goNext = useCallback(() => onPageChange(Math.min(TOTAL_PAGES, currentPage + 1)), [currentPage, onPageChange]);

  // Click-zone navigation: only on desktop (fine pointer), outside mushaf content
  const handleClickNav = useCallback((e: React.MouseEvent) => {
    if (zoom > 1) return;
    // Only fire on desktop (mouse) devices
    if (!window.matchMedia('(pointer: fine)').matches) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, a, [role="button"]')) return;
    // Only respond to clicks on the nav zone elements themselves
    if (!target.closest('[data-nav-zone]')) return;
    const zone = target.closest('[data-nav-zone]')?.getAttribute('data-nav-zone');
    if (zone === 'prev') goPrev();
    else if (zone === 'next') goNext();
  }, [goPrev, goNext, zoom]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      if (e.key === 'Escape') {
        if (zoom > 1) {
          setZoom(1);
          setPanOffset({ x: 0, y: 0 });
          return;
        }
        if (fullscreen) {
          onToggleFullscreen();
          return;
        }
      }

      // Arrow up/down pan when zoomed
      if (zoom > 1) {
        const PAN_STEP = 60;
        if (e.key === 'ArrowUp') { setPanOffset(p => ({ ...p, y: p.y + PAN_STEP })); return; }
        if (e.key === 'ArrowDown') { setPanOffset(p => ({ ...p, y: p.y - PAN_STEP })); return; }
      }

      if (e.key === 'ArrowRight') goPrev();
      else if (e.key === 'ArrowLeft') goNext();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [goPrev, goNext, fullscreen, onToggleFullscreen, zoom]);

  // Touch swipe for page navigation
  const onTouchStart = useCallback((e: React.TouchEvent) => {
    if (zoom > 1) return;
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, [zoom]);

  const onTouchEnd = useCallback((e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    if (swipeDirection === 'vertical') {
      if (Math.abs(dy) > 50 && Math.abs(dy) > Math.abs(dx) * 1.5) {
        if (dy < 0) goNext();
        else goPrev();
        return;
      }
    } else {
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        if (dx > 0) goNext();
        else goPrev();
        return;
      }
    }
  }, [goPrev, goNext, swipeDirection]);

  // Mouse drag swipe for desktop (when not zoomed)
  const mouseSwipeStart = useRef<{ x: number; y: number } | null>(null);
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (zoom > 1) return;
    // Don't start swipe on nav zones or buttons
    const target = e.target as HTMLElement;
    if (target.closest('[data-nav-zone], button, a, [role="button"]')) return;
    mouseSwipeStart.current = { x: e.clientX, y: e.clientY };
  }, [zoom]);

  const handleMouseUp = useCallback((e: React.MouseEvent) => {
    if (!mouseSwipeStart.current) return;
    const dx = e.clientX - mouseSwipeStart.current.x;
    const dy = e.clientY - mouseSwipeStart.current.y;
    mouseSwipeStart.current = null;

    if (swipeDirection === 'vertical') {
      if (Math.abs(dy) > 50 && Math.abs(dy) > Math.abs(dx) * 1.5) {
        if (dy < 0) goNext();
        else goPrev();
      }
    } else {
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        if (dx > 0) goNext();
        else goPrev();
      }
    }
  }, [goPrev, goNext, swipeDirection]);

  // Compute juz and hizb fraction from page number
  const JUZ_START_PAGES = [1,22,42,62,82,102,121,142,162,182,201,222,242,262,282,302,322,332,362,382,402,422,442,462,482,502,522,542,562,582];
  const juzNumber = (() => {
    for (let j = JUZ_START_PAGES.length; j >= 1; j--) {
      if (currentPage >= JUZ_START_PAGES[j - 1]) return j;
    }
    return 1;
  })();

  const juzFraction = (() => {
    const juzStart = JUZ_START_PAGES[juzNumber - 1];
    const juzEnd = (juzNumber < 30 ? JUZ_START_PAGES[juzNumber] : TOTAL_PAGES + 1) - 1;
    const juzPages = juzEnd - juzStart + 1;
    const pagesIn = currentPage - juzStart;
    const eighth = Math.floor((pagesIn / juzPages) * 8) + 1;
    return Math.min(eighth, 8);
  })();

  return (
    <div
      ref={containerRef}
      className={`flex flex-col items-center h-full relative bg-stone-100 dark:bg-stone-900 ${zoom > 1 ? 'touch-none' : 'touch-pinch-zoom'}`}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onClick={handleClickNav}
      onMouseDown={handleMouseDown}
      onMouseUp={handleMouseUp}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      style={{ cursor: zoom > 1 ? 'grab' : undefined }}
    >
      <div className="flex-1 min-h-0 flex items-center justify-center w-full overflow-hidden relative">
        {/* Page info corners — tap to activate, tap again or timeout to deactivate */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            if (labelsActive) {
              onToggleSidebar?.();
              setLabelsActive(false);
              if (labelsTimerRef.current) clearTimeout(labelsTimerRef.current);
            } else {
              setLabelsActive(true);
              if (labelsTimerRef.current) clearTimeout(labelsTimerRef.current);
              labelsTimerRef.current = setTimeout(() => setLabelsActive(false), 3000);
            }
          }}
          className={[
            'absolute top-2 left-3 z-10 flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium transition-all cursor-pointer',
            labelsActive
              ? 'bg-black/5 dark:bg-white/10 backdrop-blur-sm text-gray-700 dark:text-gray-200 hover:bg-emerald-500/15 hover:text-emerald-700 dark:hover:text-emerald-300 active:scale-95'
              : 'bg-transparent text-gray-500 dark:text-gray-400',
          ].join(' ')}
        >
          <span>Surah {activeSurahName ?? ''}</span>
          {labelsActive && (
            <svg xmlns="http://www.w3.org/2000/svg" className="w-3 h-3 opacity-60" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          )}
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            if (labelsActive) {
              onToggleSidebar?.();
              setLabelsActive(false);
              if (labelsTimerRef.current) clearTimeout(labelsTimerRef.current);
            } else {
              setLabelsActive(true);
              if (labelsTimerRef.current) clearTimeout(labelsTimerRef.current);
              labelsTimerRef.current = setTimeout(() => setLabelsActive(false), 3000);
            }
          }}
          className={[
            'absolute top-2 right-3 z-10 flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium transition-all cursor-pointer',
            labelsActive
              ? 'bg-black/5 dark:bg-white/10 backdrop-blur-sm text-gray-700 dark:text-gray-200 hover:bg-emerald-500/15 hover:text-emerald-700 dark:hover:text-emerald-300 active:scale-95'
              : 'bg-transparent text-gray-500 dark:text-gray-400',
          ].join(' ')}
        >
          <span>Juz {juzNumber}</span>
          {labelsActive && (
            <svg xmlns="http://www.w3.org/2000/svg" className="w-3 h-3 opacity-60" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          )}
        </button>
        <div className="absolute bottom-2 left-3 z-10 text-xs text-gray-500 dark:text-gray-400 pointer-events-none">
          {juzFraction}/8
        </div>
        <div className="absolute bottom-2 right-3 z-10 text-xs text-gray-500 dark:text-gray-400 pointer-events-none">
          {currentPage}
        </div>
        {/* Desktop navigation zones — visible on md+ screens */}
        {zoom <= 1 && currentPage < TOTAL_PAGES && (
          <div
            data-nav-zone="next"
            className="hidden md:flex absolute left-0 top-0 bottom-0 w-12 items-center justify-center z-10 opacity-20 hover:opacity-70 transition-opacity cursor-pointer bg-gradient-to-r from-black/5 dark:from-white/5 to-transparent"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 text-gray-400 dark:text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
          </div>
        )}
        {zoom <= 1 && currentPage > 1 && (
          <div
            data-nav-zone="prev"
            className="hidden md:flex absolute right-0 top-0 bottom-0 w-12 items-center justify-center z-10 opacity-20 hover:opacity-70 transition-opacity cursor-pointer bg-gradient-to-l from-black/5 dark:from-white/5 to-transparent"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 text-gray-400 dark:text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </div>
        )}
        {/* Mushaf page with zoom transform */}
        <div
          className="mushaf-font-page__container flex-1 min-w-0 h-full"
          dir="rtl"
          style={{
            transform: zoom > 1 ? `scale(${zoom}) translate(${panOffset.x / zoom}px, ${panOffset.y / zoom}px)` : undefined,
            transformOrigin: 'center center',
            transition: zoom === 1 ? 'transform 0.2s ease' : undefined,
            maxHeight: '100%',
          }}
        >
          <MushafQcf4Page
            pageNumber={currentPage}
            activeVerseKey={activeVerseKey}
            selectedVerseKey={selectedVerseKey}
            getBookmarkColor={getBookmarkColor}
            onVerseSelect={onVerseSelect}
            onVerseLongPress={onVerseLongPress}
          />
        </div>
        {/* Zoom level indicator */}
        {zoom > 1 && (
          <div className="absolute top-3 right-3 z-20 px-2 py-1 rounded-md bg-black/60 text-white text-xs font-medium pointer-events-none">
            {zoom.toFixed(1)}×
          </div>
        )}
      </div>

    </div>
  );
}
