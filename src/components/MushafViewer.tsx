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
  verseGlowActive?: boolean;
  activeSurahName?: string;
  swipeDirection?: SwipeDirection;
  getBookmarkColor?: (verseKey: string) => BookmarkColor | undefined;
  getWordHighlight?: (verseKey: string, position: number) => string | undefined;
  isPwa?: boolean;
  onPageChange: (page: number) => void;
  onVerseSelect: (verseKey: string) => void;
  onVerseLongPress?: (verseKey: string) => void;
  onToggleFullscreen: () => void;
  onToggleSidebar?: (tab?: 'surah' | 'juz') => void;
}

export function MushafViewer({
  currentPage,
  fullscreen,
  activeVerseKey,
  selectedVerseKey,
  verseGlowActive = false,
  activeSurahName,
  swipeDirection = 'horizontal',
  getBookmarkColor,
  getWordHighlight,
  isPwa = false,
  onPageChange,
  onVerseSelect,
  onVerseLongPress,
  onToggleFullscreen,
  onToggleSidebar,
}: MushafViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const isPanning = useRef(false);
  const panStart = useRef({ x: 0, y: 0, offsetX: 0, offsetY: 0 });
  const [labelsActive, setLabelsActive] = useState(false);
  const labelsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Detect phone-landscape: landscape orientation with limited height
  const [isPhoneLandscape, setIsPhoneLandscape] = useState(() =>
    window.matchMedia('(orientation: landscape) and (max-height: 500px)').matches
  );
  const [pageTransition, setPageTransition] = useState<'none' | 'slide-left' | 'slide-right'>('none');
  useEffect(() => {
    const mq = window.matchMedia('(orientation: landscape) and (max-height: 500px)');
    const handler = (e: MediaQueryListEvent) => setIsPhoneLandscape(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const showLabels = useCallback(() => {
    setLabelsActive(true);
    if (labelsTimerRef.current) clearTimeout(labelsTimerRef.current);
    labelsTimerRef.current = setTimeout(() => setLabelsActive(false), 3000);
  }, []);
  const [browserZoomed, setBrowserZoomed] = useState(false);

  // Detect browser/PWA pinch-zoom
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => setBrowserZoomed(vv.scale > 1.05);
    vv.addEventListener('resize', onResize);
    onResize();
    return () => vv.removeEventListener('resize', onResize);
  }, []);

  const isZoomed = zoom > 1 || browserZoomed;

  // Touch pinch-to-zoom (for all mobile — handles cases where native pinch is unreliable)
  const pinchStartDist = useRef<number | null>(null);
  const pinchStartZoom = useRef(1);
  const wasPinching = useRef(false);
  const isMobile = 'ontouchstart' in window;

  useEffect(() => {
    if (!isMobile) return; // Only on touch devices
    const el = containerRef.current;
    if (!el) return;

    const getDistance = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        pinchStartDist.current = getDistance(e.touches[0], e.touches[1]);
        pinchStartZoom.current = zoom;
        wasPinching.current = true;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStartDist.current != null) {
        e.preventDefault();
        const dist = getDistance(e.touches[0], e.touches[1]);
        const scale = dist / pinchStartDist.current;
        const newZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, pinchStartZoom.current * scale));
        setZoom(newZoom);
        if (newZoom === 1) setPanOffset({ x: 0, y: 0 });
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinchStartDist.current = null;
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd);
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
    };
  }, [zoom, isMobile]);

  // Reset zoom when page changes; scroll to top only for non-landscape explicit navigation
  const landscapeScrollingRef = useRef(false); // true when scroll-driven page update
  useEffect(() => {
    setZoom(1);
    setPanOffset({ x: 0, y: 0 });
    if (scrollContainerRef.current && !isPhoneLandscape && !landscapeScrollingRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
    landscapeScrollingRef.current = false;
  }, [currentPage, isPhoneLandscape]);

  // Continuous scroll in phone landscape
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const setPageRef = useCallback((page: number, el: HTMLDivElement | null) => {
    if (el) pageRefs.current.set(page, el);
    else pageRefs.current.delete(page);
  }, []);

  const LANDSCAPE_BUFFER = 6;
  const landscapeRangeRef = useRef({ start: Math.max(1, currentPage - LANDSCAPE_BUFFER), end: Math.min(TOTAL_PAGES, currentPage + LANDSCAPE_BUFFER) });
  const [landscapeRange, setLandscapeRange] = useState(landscapeRangeRef.current);
  const pendingScrollFixRef = useRef<number>(0); // scroll compensation needed after prepend

  // Reset range only on explicit navigation (sidebar click, not scroll)
  useEffect(() => {
    if (landscapeScrollingRef.current) return;
    if (!isPhoneLandscape) return;
    const newRange = {
      start: Math.max(1, currentPage - LANDSCAPE_BUFFER),
      end: Math.min(TOTAL_PAGES, currentPage + LANDSCAPE_BUFFER),
    };
    landscapeRangeRef.current = newRange;
    setLandscapeRange(newRange);
  }, [currentPage, isPhoneLandscape]);

  // Apply scroll compensation after DOM updates from prepending pages
  useEffect(() => {
    if (pendingScrollFixRef.current > 0 && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop += pendingScrollFixRef.current;
      pendingScrollFixRef.current = 0;
    }
  }, [landscapeRange]);

  const landscapePages = isPhoneLandscape
    ? Array.from({ length: landscapeRange.end - landscapeRange.start + 1 }, (_, i) => landscapeRange.start + i)
    : [currentPage];

  // Scroll-based page tracking for landscape continuous scroll
  useEffect(() => {
    if (!isPhoneLandscape) return;
    const scrollEl = scrollContainerRef.current;
    if (!scrollEl) return;

    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        if (!scrollEl) return;

        // Update visible page for header labels
        const scrollMid = scrollEl.scrollTop + scrollEl.clientHeight / 2;
        let closestPage = currentPage;
        let closestDist = Infinity;
        pageRefs.current.forEach((el, page) => {
          const elMid = el.offsetTop + el.offsetHeight / 2;
          const dist = Math.abs(scrollMid - elMid);
          if (dist < closestDist) {
            closestDist = dist;
            closestPage = page;
          }
        });
        if (closestPage !== currentPage) {
          landscapeScrollingRef.current = true;
          onPageChange(closestPage);
        }

        // Expand buffer when near edges
        const nearBottom = scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 300;
        const nearTop = scrollEl.scrollTop <= 300;
        const range = landscapeRangeRef.current;

        if (nearBottom && range.end < TOTAL_PAGES) {
          const newEnd = Math.min(TOTAL_PAGES, range.end + 3);
          if (newEnd !== range.end) {
            landscapeRangeRef.current = { ...range, end: newEnd };
            setLandscapeRange(landscapeRangeRef.current);
          }
        }
        if (nearTop && range.start > 1) {
          const newStart = Math.max(1, range.start - 3);
          if (newStart !== range.start) {
            // Calculate scroll compensation before DOM update
            const pagesAdded = range.start - newStart;
            const refPage = pageRefs.current.get(range.start);
            const avgHeight = refPage ? refPage.offsetHeight : 300;
            pendingScrollFixRef.current = avgHeight * pagesAdded;
            landscapeRangeRef.current = { ...range, start: newStart };
            setLandscapeRange(landscapeRangeRef.current);
          }
        }
      });
    };

    scrollEl.addEventListener('scroll', onScroll, { passive: true });
    return () => scrollEl.removeEventListener('scroll', onScroll);
  }, [isPhoneLandscape, currentPage, onPageChange]);

  // Clear page transition animation after it plays
  useEffect(() => {
    if (pageTransition === 'none') return;
    const timer = setTimeout(() => setPageTransition('none'), 300);
    return () => clearTimeout(timer);
  }, [pageTransition]);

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
    if (!isZoomed) return;
    isPanning.current = true;
    panStart.current = { x: e.clientX, y: e.clientY, offsetX: panOffset.x, offsetY: panOffset.y };
    // Only capture mouse pointers — capturing touch blocks browser pinch-zoom
    if (e.pointerType === 'mouse') {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    }
  }, [isZoomed, panOffset]);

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

  // Click-zone navigation: desktop (fine pointer) or direct tap on nav zone
  const handleClickNav = useCallback((e: React.MouseEvent) => {
    if (isZoomed) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, a, [role="button"]')) return;
    const navZone = target.closest('[data-nav-zone]');
    if (!navZone) return;
    const zone = navZone.getAttribute('data-nav-zone');
    if (zone === 'prev') goPrev();
    else if (zone === 'next') goNext();
  }, [goPrev, goNext, isZoomed]);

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
    if (isZoomed || e.touches.length > 1) return;
    // Skip if this touch-start immediately follows a pinch
    if (wasPinching.current) return;
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, [isZoomed]);

  const onTouchEnd = useCallback((e: React.TouchEvent) => {
    lastTouchTime.current = Date.now();
    // If a pinch just ended, clear the flag and skip swipe detection
    if (wasPinching.current) {
      wasPinching.current = false;
      touchStartRef.current = null;
      return;
    }
    if (!touchStartRef.current) return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    // In phone landscape: block all swipe navigation (continuous scroll handles it)
    if (isPhoneLandscape) {
      // Simple tap
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
        const target = e.target as HTMLElement;
        if (!target.closest('[data-corner-btn], [data-nav-zone]')) {
          showLabels();
        }
      }
      return;
    }

    if (swipeDirection === 'vertical') {
      if (Math.abs(dy) > 50 && Math.abs(dy) > Math.abs(dx) * 1.5) {
        if (dy < 0) goNext();
        else goPrev();
        return;
      }
    }
    // Horizontal swipe navigates pages
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx > 0) goNext();
      else goPrev();
      return;
    }

    // Simple tap (no swipe) — toggle label active state
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
      const target = e.target as HTMLElement;
      if (!target.closest('[data-corner-btn], [data-nav-zone]')) {
        showLabels();
      }
    }
  }, [goPrev, goNext, swipeDirection, isPhoneLandscape, showLabels]);

  // Mouse drag swipe for desktop (when not zoomed)
  const mouseSwipeStart = useRef<{ x: number; y: number } | null>(null);
  // Track touch activity to suppress synthetic mouse events from touch
  const lastTouchTime = useRef(0);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (isZoomed) return;
    // Skip synthetic mouse events fired after touch (within 500ms)
    if (Date.now() - lastTouchTime.current < 500) return;
    // Don't start swipe on nav zones or buttons
    const target = e.target as HTMLElement;
    if (target.closest('[data-nav-zone], button, a, [role="button"]')) return;
    mouseSwipeStart.current = { x: e.clientX, y: e.clientY };
  }, [isZoomed]);

  const handleMouseUp = useCallback((e: React.MouseEvent) => {
    if (!mouseSwipeStart.current) return;
    const dx = e.clientX - mouseSwipeStart.current.x;
    const dy = e.clientY - mouseSwipeStart.current.y;
    mouseSwipeStart.current = null;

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

    // Simple click (no drag) — toggle label active state
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
      const target = e.target as HTMLElement;
      if (!target.closest('[data-corner-btn], [data-nav-zone]')) {
        showLabels();
      }
    }
  }, [goPrev, goNext, swipeDirection, showLabels]);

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
      className={`flex flex-col items-center h-full relative bg-stone-100 dark:bg-stone-900 ${zoom > 1 ? 'touch-none' : ''}`}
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
      {/* Top labels — outside mushaf area */}
      <div className="flex items-center justify-between px-1 pt-1 leading-none shrink-0 w-full">
        <button
          data-corner-btn
          onClick={(e) => {
            e.stopPropagation();
            onToggleSidebar?.('surah');
          }}
          className={[
            'flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium transition-all duration-500 ease-in-out cursor-pointer active:scale-95',
            labelsActive
              ? verseGlowActive
                ? 'bg-emerald-500/30 dark:bg-emerald-500/35 backdrop-blur-sm text-emerald-600 dark:text-emerald-300 shadow-[0_0_8px_rgba(16,185,129,0.4)] hover:bg-emerald-500/35 dark:hover:bg-emerald-500/40'
                : 'bg-emerald-500/25 dark:bg-emerald-500/30 backdrop-blur-sm text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/35 dark:hover:bg-emerald-500/40'
              : 'bg-transparent text-gray-500 dark:text-gray-400',
          ].join(' ')}
        >
          <span>{activeSurahName ?? ''}</span>
          <svg xmlns="http://www.w3.org/2000/svg" className={`w-3 h-3 transition-opacity duration-500 ease-in-out ${labelsActive ? 'opacity-60' : 'opacity-0'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        <button
          data-corner-btn
          onClick={(e) => {
            e.stopPropagation();
            onToggleSidebar?.('juz');
          }}
          className={[
            'flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium transition-all duration-500 ease-in-out cursor-pointer active:scale-95',
            labelsActive
              ? verseGlowActive
                ? 'bg-emerald-500/30 dark:bg-emerald-500/35 backdrop-blur-sm text-emerald-600 dark:text-emerald-300 shadow-[0_0_8px_rgba(16,185,129,0.4)] hover:bg-emerald-500/35 dark:hover:bg-emerald-500/40'
                : 'bg-emerald-500/25 dark:bg-emerald-500/30 backdrop-blur-sm text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/35 dark:hover:bg-emerald-500/40'
              : 'bg-transparent text-gray-500 dark:text-gray-400',
          ].join(' ')}
        >
          <span>Juz {juzNumber}</span>
          <svg xmlns="http://www.w3.org/2000/svg" className={`w-3 h-3 transition-opacity duration-500 ease-in-out ${labelsActive ? 'opacity-60' : 'opacity-0'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
      </div>

      <div ref={scrollContainerRef} className={`flex-1 min-h-0 flex ${isPhoneLandscape ? 'flex-col items-stretch' : 'items-center'} justify-center w-full ${isPhoneLandscape ? 'overflow-y-auto overflow-x-hidden scrollbar-hide' : 'overflow-hidden'} relative`}>
        {/* Desktop navigation zones — visible on xl+ screens */}
        {!isZoomed && !isPhoneLandscape && currentPage < TOTAL_PAGES && (
          <div
            data-nav-zone="next"
            className="hidden md:flex absolute left-0 top-0 bottom-0 w-12 items-center justify-center z-10 opacity-20 hover:opacity-70 transition-opacity cursor-pointer bg-gradient-to-r from-black/5 dark:from-white/5 to-transparent"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 text-gray-400 dark:text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
          </div>
        )}
        {!isZoomed && !isPhoneLandscape && currentPage > 1 && (
          <div
            data-nav-zone="prev"
            className="hidden md:flex absolute right-0 top-0 bottom-0 w-12 items-center justify-center z-10 opacity-20 hover:opacity-70 transition-opacity cursor-pointer bg-gradient-to-l from-black/5 dark:from-white/5 to-transparent"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 text-gray-400 dark:text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </div>
        )}
        {/* Mushaf pages — continuous scroll in landscape, single page otherwise */}
        {isPhoneLandscape ? (
          // Continuous scroll: render buffered pages stacked vertically
          landscapePages.map(pageNum => (
            <div
              key={pageNum}
              ref={(el) => setPageRef(pageNum, el)}
              className="w-full shrink-0"
            >
              <div
                className="mushaf-font-page__container w-full"
                dir="rtl"
              >
                <MushafQcf4Page
                  pageNumber={pageNum}
                  activeVerseKey={activeVerseKey}
                  selectedVerseKey={null}
                  verseGlowActive={verseGlowActive}
                  interactionsEnabled={false}
                  landscapeScroll={true}
                  getBookmarkColor={getBookmarkColor}
                  getWordHighlight={getWordHighlight}
                  onVerseSelect={() => {}}
                  onVerseLongPress={undefined}
                />
              </div>
            </div>
          ))
        ) : (
        <div
          className="h-full w-full md:w-auto md:[aspect-ratio:3/5]"
          style={{
            flexShrink: 0,
            overflow: 'hidden',
            minWidth: 0,
            animation: pageTransition !== 'none' ? `${pageTransition === 'slide-left' ? 'slideInFromBottom' : 'slideInFromTop'} 0.3s ease-out` : undefined,
          }}
        >
          <div
            className="mushaf-font-page__container w-full h-full"
            dir="rtl"
            style={{
              transform: zoom > 1 ? `scale(${zoom}) translate(${panOffset.x / zoom}px, ${panOffset.y / zoom}px)` : undefined,
              transformOrigin: 'center center',
              transition: zoom === 1 ? 'transform 0.2s ease' : undefined,
            }}
          >
          <MushafQcf4Page
            pageNumber={currentPage}
            activeVerseKey={activeVerseKey}
            selectedVerseKey={selectedVerseKey}
            verseGlowActive={verseGlowActive}
            interactionsEnabled={!isZoomed}
            landscapeScroll={false}
            getBookmarkColor={getBookmarkColor}
            getWordHighlight={getWordHighlight}
            onVerseSelect={onVerseSelect}
            onVerseLongPress={onVerseLongPress}
          />
        </div>
        </div>
        )}
        {/* Zoom level indicator */}
        {zoom > 1 && (
          <div className="absolute top-3 right-3 z-20 px-2 py-1 rounded-md bg-black/60 text-white text-xs font-medium pointer-events-none">
            {zoom.toFixed(1)}×
          </div>
        )}
      </div>

      {/* Bottom labels — outside mushaf area */}
      <div className="flex items-center justify-between px-1 pb-1 leading-none shrink-0 w-full" style={isPwa ? undefined : { paddingBottom: 'max(4px, env(safe-area-inset-bottom, 4px))' }}>
        <span className="text-xs text-gray-500 dark:text-gray-400">{juzFraction}/8</span>
        <span className="text-xs text-gray-500 dark:text-gray-400">Page {currentPage}</span>
      </div>

    </div>
  );
}
