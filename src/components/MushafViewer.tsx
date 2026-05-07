import { useEffect, useRef, useCallback } from 'react';
import { MushafPageImage } from './MushafPageImage';
import { MushafFontPage } from './MushafFontPage';
import type { VerseBounds, QcfWordData } from '../api/quran';
import type { WordLocation } from '../hooks/useWordHighlight';

const TOTAL_PAGES = 604;

export type MushafRenderMode = 'image' | 'font';

interface MushafViewerProps {
  currentPage: number;
  verseBounds: VerseBounds[];
  fullscreen: boolean;
  dualPage: boolean;
  renderMode: MushafRenderMode;
  pageWords: QcfWordData[];
  activeWord: WordLocation | null;
  activeVerseKey: string | null;
  selectedVerseKey: string | null;
  onPageChange: (page: number) => void;
  onVerseSelect: (verseKey: string) => void;
  onWordClick?: (word: QcfWordData) => void;
  onToggleFullscreen: () => void;
  onToggleDualPage: () => void;
  onToggleRenderMode: () => void;
}

export function MushafViewer({
  currentPage,
  verseBounds,
  fullscreen,
  dualPage,
  renderMode,
  pageWords,
  activeWord,
  activeVerseKey,
  selectedVerseKey,
  onPageChange,
  onVerseSelect,
  onWordClick,
  onToggleFullscreen,
  onToggleDualPage,
  onToggleRenderMode,
}: MushafViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  // In dual-page mode, navigate by 2 pages at a time
  const step = dualPage ? 2 : 1;
  const goPrev = useCallback(() => onPageChange(Math.max(1, currentPage - step)), [currentPage, onPageChange, step]);
  const goNext = useCallback(() => onPageChange(Math.min(TOTAL_PAGES, currentPage + step)), [currentPage, onPageChange, step]);

  // The second page (right side in RTL = lower page number, left side = higher page number)
  // In a physical Mushaf, left page is even, right page is odd (RTL spread)
  const secondPage = currentPage < TOTAL_PAGES ? currentPage + 1 : null;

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

    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx > 0) goNext();
      else goPrev();
    }
  }, [goPrev, goNext]);

  return (
    <div
      ref={containerRef}
      className="flex flex-col items-center h-full py-1 px-1 sm:py-2 sm:px-4"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <div className="flex-1 min-h-0 flex items-center justify-center w-full gap-2">
        {/* Next page arrow — left side (towards Naas) */}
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

        {/* Pages — RTL: higher page on left, lower (current) on right */}
        <div className={`${dualPage ? 'flex items-center gap-1' : 'w-full h-full'}`} dir="rtl">
          {renderMode === 'font' ? (
            <MushafFontPage
              pageNumber={currentPage}
              words={pageWords}
              activeWord={activeWord}
              activeVerseKey={activeVerseKey}
              selectedVerseKey={selectedVerseKey}
              onWordClick={onWordClick}
            />
          ) : (
            <>
              <MushafPageImage
                pageNumber={currentPage}
                verseBounds={verseBounds}
                onVerseSelect={onVerseSelect}
              />
              {dualPage && secondPage && (
                <MushafPageImage
                  pageNumber={secondPage}
                  verseBounds={[]}
                  onVerseSelect={onVerseSelect}
                />
              )}
            </>
          )}
        </div>

        {/* Previous page arrow — right side (towards Fatiha) */}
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

      {/* Toolbar: render mode + dual-page toggle + fullscreen — fixed bottom right */}
      <div className="fixed bottom-4 right-4 z-50 flex items-center gap-1">
        {/* Render mode toggle (Image / Font) */}
        <button
          onClick={onToggleRenderMode}
          className="w-7 h-7 rounded bg-white/80 border border-gray-200 shadow-sm hover:bg-purple-50 hover:border-purple-300 transition-colors text-xs font-bold text-gray-600 flex items-center justify-center"
          title={renderMode === 'font' ? 'Switch to image mode' : 'Switch to font mode (word-by-word)'}
        >
          {renderMode === 'font' ? '🖼' : 'ف'}
        </button>

        {/* Single/Dual page toggle */}
        <button
          onClick={onToggleDualPage}
          className="w-7 h-7 rounded bg-white/80 border border-gray-200 shadow-sm hover:bg-purple-50 hover:border-purple-300 transition-colors text-xs font-bold text-gray-600 flex items-center justify-center"
          title={dualPage ? 'Single page view' : 'Two-page spread'}
        >
          {dualPage ? 'Ⅰ' : 'Ⅱ'}
        </button>

        {/* Fullscreen toggle */}
        <button
          onClick={onToggleFullscreen}
          className="w-7 h-7 rounded bg-white/80 border border-gray-200 shadow-sm hover:bg-purple-50 hover:border-purple-300 transition-colors flex items-center justify-center"
          title={fullscreen ? 'Exit fullscreen (Esc)' : 'Fullscreen Mushaf'}
        >
          {fullscreen ? (
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 text-gray-600">
              <path fillRule="evenodd" d="M3.28 2.22a.75.75 0 00-1.06 1.06L5.44 6.5H2.75a.75.75 0 000 1.5h4.5A.75.75 0 008 7.25v-4.5a.75.75 0 00-1.5 0v2.69L3.28 2.22zM16.72 2.22a.75.75 0 010 1.06L13.56 6.5h2.69a.75.75 0 010 1.5h-4.5A.75.75 0 0111 7.25v-4.5a.75.75 0 011.5 0v2.69l3.22-3.22a.75.75 0 011.06 0zM3.28 17.78a.75.75 0 001.06 0L7.5 14.56v2.69a.75.75 0 001.5 0v-4.5a.75.75 0 00-.75-.75h-4.5a.75.75 0 000 1.5h2.69l-3.22 3.22a.75.75 0 000 1.06zM16.72 17.78a.75.75 0 01-1.06 0L12.5 14.56v2.69a.75.75 0 01-1.5 0v-4.5a.75.75 0 01.75-.75h4.5a.75.75 0 010 1.5h-2.69l3.22 3.22a.75.75 0 010 1.06z" clipRule="evenodd" />
            </svg>
          ) : (
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 text-gray-600">
              <path d="M13.28 7.78l3.22-3.22v2.69a.75.75 0 001.5 0v-4.5a.75.75 0 00-.75-.75h-4.5a.75.75 0 000 1.5h2.69l-3.22 3.22a.75.75 0 001.06 1.06zM2 17.25v-4.5a.75.75 0 011.5 0v2.69l3.22-3.22a.75.75 0 011.06 1.06L4.56 16.5h2.69a.75.75 0 010 1.5h-4.5a.75.75 0 01-.75-.75zM2 2.75v4.5a.75.75 0 001.5 0V4.56l3.22 3.22a.75.75 0 001.06-1.06L4.56 3.5h2.69a.75.75 0 000-1.5h-4.5a.75.75 0 00-.75.75zM18 17.25v-4.5a.75.75 0 00-1.5 0v2.69l-3.22-3.22a.75.75 0 00-1.06 1.06l3.22 3.22h-2.69a.75.75 0 000 1.5h4.5a.75.75 0 00.75-.75z" />
            </svg>
          )}
        </button>
      </div>
    </div>
  );
}
