import React, { useState, useEffect, useRef, useCallback, memo } from 'react';
import { fetchPageVerses, fetchPageWords } from '../api/quran';
import type { PageVerse, WordInfo, SurahMeta } from '../api/quran';
import { ReciteFab } from './ReciteFab';

interface FlowingTextProps {
  initialPage: number;
  surahs: SurahMeta[];
  activeSurahName?: string;
  selectedVerseKey?: string | null;
  reciteHideVerses?: boolean;
  getWordHighlight?: (verseKey: string, position: number) => string | undefined;
  getWordAccuracyColor?: (verseKey: string, position: number) => string | undefined;
  getWordTranslation?: (verseKey: string, position: number) => string | undefined;
  getBookmarkColor?: (verseKey: string) => string | undefined;
  onPageChange: (page: number) => void;
  onVerseSelect?: (verseKey: string) => void;
  onVerseLongPress?: (verseKey: string) => void;
  onToggleSidebar?: (tab?: 'surah' | 'juz') => void;
  onPlay?: () => void;
  onPause?: () => void;
  onReciteStart?: () => void;
  onReciteStop?: () => void;
  onFabModeChange?: (mode: 'play' | 'recite') => void;
  audioPlaying?: boolean;
  reciting?: boolean;
  reciteConnecting?: boolean;
}

interface FlowingPageData {
  page: number;
  verses: PageVerse[];
}

const BOOKMARK_COLORS: Record<string, string> = {
  blue: '#3b82f6',
  green: '#10b981',
  gold: '#f59e0b',
  red: '#ef4444',
};

// Strip Quranic annotation marks not supported by KFGQPC font (renders as black dots)
// U+06D6-U+06ED: Small high/low marks, pause signs, sajdah marks
const UNSUPPORTED_MARKS_RE = /[\u06D6-\u06ED]/g;
function cleanText(text: string): string {
  return text.replace(UNSUPPORTED_MARKS_RE, '');
}

// Fetch verses with words for a page
async function fetchFlowingPage(page: number, signal: AbortSignal): Promise<PageVerse[]> {
  const [verses, wordsMap] = await Promise.all([
    fetchPageVerses(page, signal),
    fetchPageWords(page, signal),
  ]);
  return verses.map(v => ({
    ...v,
    words: wordsMap[v.verseKey] ?? undefined,
  }));
}

// Surah header component
function SurahHeader({ surah }: { surah: SurahMeta }) {
  return (
    <div className="text-center py-3 my-1" data-surah={surah.number}>
      <div
        className="text-teal-700 dark:text-teal-400"
        style={{ fontFamily: '"KFGQPC Uthmanic Script HAFS", serif', fontSize: '0.9em', lineHeight: 1.6 }}
      >
        ╪│┘ê╪▒╪⌐ {surah.name.replace(/^╪│┘Å┘ê╪▒┘Ä╪⌐┘Å\s*/, '')}
      </div>
    </div>
  );
}

// Bismillah component
function Bismillah() {
  return (
    <p
      className="text-center py-2 text-teal-700 dark:text-teal-400"
      style={{ fontFamily: '"KFGQPC Uthmanic Script HAFS", "Amiri Quran", serif', fontSize: '0.85em', lineHeight: 2 }}
    >
      ╪¿┘É╪│┘Æ┘à┘É ┘▒┘ä┘ä┘Ä┘æ┘ç┘É ┘▒┘ä╪▒┘Ä┘æ╪¡┘Æ┘à┘Ä┘Ç┘░┘å┘É ┘▒┘ä╪▒┘Ä┘æ╪¡┘É┘è┘à┘É
    </p>
  );
}

// Single word span
const FlowingWord = memo(function FlowingWord({
  word,
  verseKey,
  highlight,
  accuracyColor,
  reciteHideVerses,
  showTooltip,
  wordTranslation,
}: {
  word: WordInfo;
  verseKey: string;
  highlight?: string;
  accuracyColor?: string;
  reciteHideVerses?: boolean;
  showTooltip?: boolean;
  wordTranslation?: string;
}) {
  const isEnd = word.charType === 'end';

  if (isEnd) {
    return (
      <span
        data-verse={verseKey}
        data-pos={word.position}
        className="inline mx-0.5"
        style={{ fontFamily: '"KFGQPC Uthmanic Script HAFS", serif', fontSize: '0.85em' }}
      >
        {word.textUthmani}
      </span>
    );
  }

  let color: string | undefined;
  if (reciteHideVerses && !highlight) {
    color = 'transparent';
  } else if (highlight === 'correct' || highlight === 'stuck' || highlight === 'playing') {
    color = '#10b981';
  } else if (highlight === 'revealed') {
    color = accuracyColor ?? '#9ca3af';
  }

  return (
    <span
      data-verse={verseKey}
      data-pos={word.position}
      className="relative inline"
      style={{
        color,
        transition: reciteHideVerses ? undefined : 'color 0.3s',
        animation: highlight === 'stuck' ? 'blink 0.6s ease-in-out infinite' : undefined,
      }}
    >
      {showTooltip && wordTranslation && (
        <span
          className="absolute bottom-full left-1/2 -translate-x-1/2 whitespace-nowrap text-center pointer-events-none z-10"
          style={{
            fontSize: '11px',
            fontFamily: 'system-ui, -apple-system, sans-serif',
            color: '#fff',
            backgroundColor: 'rgba(16, 185, 129, 0.92)',
            padding: '2px 8px',
            borderRadius: '4px',
            lineHeight: 1.3,
            fontWeight: 500,
            boxShadow: '0 2px 6px rgba(0,0,0,0.15)',
            marginBottom: '2px',
          }}
        >
          {wordTranslation}
        </span>
      )}
      {cleanText(word.textUthmani)}{' '}
    </span>
  );
});

// Verse line with words
const FlowingVerse = memo(function FlowingVerse({
  verse,
  getWordHighlight,
  getWordAccuracyColor,
  getWordTranslation,
  bookmarkColor,
  reciteHideVerses,
  isSelected,
  selectedWordPos,
}: {
  verse: PageVerse;
  getWordHighlight?: (verseKey: string, position: number) => string | undefined;
  getWordAccuracyColor?: (verseKey: string, position: number) => string | undefined;
  getWordTranslation?: (verseKey: string, position: number) => string | undefined;
  bookmarkColor?: string;
  reciteHideVerses?: boolean;
  isSelected?: boolean;
  selectedWordPos?: number | null;
}) {
  if (!verse.words || verse.words.length === 0) {
    return (
      <span
        data-verse={verse.verseKey}
        className={isSelected ? 'text-emerald-600 dark:text-emerald-400' : ''}
        style={{ color: reciteHideVerses ? 'transparent' : undefined }}
      >
        {cleanText(verse.textUthmani)}
        {' '}
        <span className="text-lg text-emerald-600 dark:text-emerald-400">∩┤┐{verse.verseNumber}∩┤╛</span>
        {' '}
      </span>
    );
  }

  return (
    <span className={isSelected ? 'text-emerald-600 dark:text-emerald-400' : ''}>
      {verse.words.map(word => (
        <FlowingWord
          key={`${verse.verseKey}:${word.position}`}
          word={word}
          verseKey={verse.verseKey}
          highlight={getWordHighlight?.(verse.verseKey, word.position)}
          accuracyColor={getWordAccuracyColor?.(verse.verseKey, word.position)}
          reciteHideVerses={reciteHideVerses}
          showTooltip={isSelected && selectedWordPos === word.position}
          wordTranslation={getWordTranslation?.(verse.verseKey, word.position)}
        />
      ))}
      {bookmarkColor && (
        <span
          className="inline-block w-2 h-2 rounded-full mx-1 align-middle"
          style={{ backgroundColor: BOOKMARK_COLORS[bookmarkColor] ?? bookmarkColor }}
        />
      )}
    </span>
  );
});

export function MushafFlowingText({
  initialPage,
  surahs,
  activeSurahName,
  selectedVerseKey,
  reciteHideVerses = false,
  getWordHighlight,
  getWordAccuracyColor,
  getWordTranslation,
  getBookmarkColor,
  onPageChange,
  onVerseSelect,
  onVerseLongPress,
  onToggleSidebar,
  onPlay,
  onPause,
  onReciteStart,
  onReciteStop,
  onFabModeChange,
  audioPlaying = false,
  reciting = false,
  reciteConnecting = false,
}: FlowingTextProps) {
  const [pages, setPages] = useState<FlowingPageData[]>([]);
  const [loadingBottom, setLoadingBottom] = useState(false);
  const [fontSize, setFontSize] = useState(1.5); // rem
  const [selectedWordPos, setSelectedWordPos] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const pinchStartDist = useRef<number | null>(null);
  const lastTapTime = useRef(0);
  const lastTapVerse = useRef<string | null>(null);
  const pinchStartFontSize = useRef(1.5);

  // Pinch zoom support
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const getDistance = (touches: TouchList) => {
      const dx = touches[0].clientX - touches[1].clientX;
      const dy = touches[0].clientY - touches[1].clientY;
      return Math.sqrt(dx * dx + dy * dy);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        pinchStartDist.current = getDistance(e.touches);
        pinchStartFontSize.current = fontSize;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStartDist.current !== null) {
        e.preventDefault();
        const dist = getDistance(e.touches);
        const scale = dist / pinchStartDist.current;
        const newSize = Math.min(4, Math.max(0.8, pinchStartFontSize.current * scale));
        setFontSize(newSize);
      }
    };

    const onTouchEnd = () => {
      pinchStartDist.current = null;
    };

    container.addEventListener('touchstart', onTouchStart, { passive: true });
    container.addEventListener('touchmove', onTouchMove, { passive: false });
    container.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      container.removeEventListener('touchstart', onTouchStart);
      container.removeEventListener('touchmove', onTouchMove);
      container.removeEventListener('touchend', onTouchEnd);
    };
  }, [fontSize]);

  // Load entire Quran and cache in localStorage
  useEffect(() => {
    const ctrl = new AbortController();
    const CACHE_KEY = 'flowing_quran_cache';
    const CACHE_VERSION = '1';

    const loadFromCache = (): FlowingPageData[] | null => {
      try {
        const raw = localStorage.getItem(CACHE_KEY);
        if (!raw) return null;
        const cached = JSON.parse(raw);
        if (cached.version !== CACHE_VERSION) return null;
        return cached.pages as FlowingPageData[];
      } catch { return null; }
    };

    const saveToCache = (allPages: FlowingPageData[]) => {
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ version: CACHE_VERSION, pages: allPages }));
      } catch { /* storage full ΓÇö ignore */ }
    };

    const cached = loadFromCache();
    if (cached && cached.length === 604) {
      setPages(cached);
      setLoadingBottom(false);
      return;
    }

    // Load all 604 pages in batches
    setLoadingBottom(true);
    const TOTAL_PAGES = 604;
    const BATCH_SIZE = 20;

    const loadAllPages = async () => {
      const allPages: FlowingPageData[] = [];

      for (let start = 1; start <= TOTAL_PAGES; start += BATCH_SIZE) {
        if (ctrl.signal.aborted) return;
        const end = Math.min(start + BATCH_SIZE - 1, TOTAL_PAGES);
        const batch = [];
        for (let p = start; p <= end; p++) batch.push(p);

        const results = await Promise.all(
          batch.map(p => fetchFlowingPage(p, ctrl.signal).then(verses => ({ page: p, verses })))
        );
        allPages.push(...results.sort((a, b) => a.page - b.page));

        // Show progress ΓÇö render what we have so far
        if (!ctrl.signal.aborted) {
          setPages([...allPages]);
        }
      }

      if (!ctrl.signal.aborted) {
        setLoadingBottom(false);
        saveToCache(allPages);
      }
    };

    loadAllPages().catch(() => {});

    return () => ctrl.abort();
  }, []);

  // Handle verse/word click ΓÇö single tap selects verse + shows tooltip, double tap opens tafsir
  const handleClick = useCallback((e: React.MouseEvent) => {
    if (reciting) return;
    const target = (e.target as HTMLElement).closest('[data-verse]');
    if (!target) return;
    const verseKey = target.getAttribute('data-verse');
    const wordPos = target.getAttribute('data-pos');
    if (!verseKey) return;

    const now = Date.now();
    const isDoubleTap = now - lastTapTime.current < 400 && lastTapVerse.current === verseKey;
    lastTapTime.current = now;
    lastTapVerse.current = verseKey;

    if (isDoubleTap) {
      // Double-tap: open tafsir
      if (onVerseLongPress) onVerseLongPress(verseKey);
      return;
    }

    // Single tap: select verse and show word tooltip
    if (onVerseSelect) onVerseSelect(verseKey);
    setSelectedWordPos(wordPos ? parseInt(wordPos, 10) : null);
  }, [reciting, onVerseSelect, onVerseLongPress]);

  // Find surah for a verse
  const getSurahForVerse = useCallback((verseKey: string): SurahMeta | undefined => {
    const surahNum = parseInt(verseKey.split(':')[0], 10);
    return surahs.find(s => s.number === surahNum);
  }, [surahs]);

  // Scroll to correct position when page changes (e.g. surah/juz selection)
  const lastScrolledPage = useRef(initialPage);
  useEffect(() => {
    // Don't scroll during audio playback or recitation
    if (audioPlaying || reciting) {
      lastScrolledPage.current = initialPage;
      return;
    }
    if (!containerRef.current || pages.length === 0) return;
    if (initialPage === lastScrolledPage.current) return;
    lastScrolledPage.current = initialPage;

    // Find the surah whose start page matches
    const surah = surahs.find(s => s.pages[0] === initialPage);
    if (surah) {
      const el = containerRef.current.querySelector(`[data-surah="${surah.number}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    // Fallback: find first verse on this page and scroll to it
    const verseEl = containerRef.current.querySelector(`[data-verse^="${initialPage}:"]`);
    if (verseEl) {
      verseEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [initialPage, pages.length, surahs, audioPlaying, reciting]);

  // Compute juz from current page
  const JUZ_START_PAGES = [1,22,42,62,82,102,121,142,162,182,201,222,242,262,282,302,322,332,362,382,402,422,442,462,482,502,522,542,562,582];
  const juzNumber = (() => {
    for (let j = JUZ_START_PAGES.length; j >= 1; j--) {
      if (initialPage >= JUZ_START_PAGES[j - 1]) return j;
    }
    return 1;
  })();

  return (
    <div className="h-full flex flex-col relative">
      {/* Top bar ΓÇö Surah / Juz buttons */}
      <div className="flex items-center justify-between px-2 py-1 shrink-0" dir="ltr">
        <button
          onClick={() => onToggleSidebar?.('surah')}
          className="flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/25 dark:bg-emerald-500/30 backdrop-blur-sm text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/35 dark:hover:bg-emerald-500/40 cursor-pointer active:scale-95"
        >
          <span>{activeSurahName ?? ''}</span>
          <svg xmlns="http://www.w3.org/2000/svg" className="w-3 h-3 opacity-60" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        <button
          onClick={() => onToggleSidebar?.('juz')}
          className="flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/25 dark:bg-emerald-500/30 backdrop-blur-sm text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/35 dark:hover:bg-emerald-500/40 cursor-pointer active:scale-95"
        >
          <span>Juz {juzNumber}</span>
          <svg xmlns="http://www.w3.org/2000/svg" className="w-3 h-3 opacity-60" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
      </div>

      {/* Scrollable Quran text */}
      <div
        ref={containerRef}
        className="flex-1 min-h-0 overflow-y-auto px-2 sm:px-4"
        onClick={handleClick}
        dir="rtl"
        style={{ fontFamily: '"KFGQPC Uthmanic Script HAFS", "Amiri Quran", "Noto Naskh Arabic", serif', fontSize: `${fontSize}rem`, lineHeight: '2.6', textAlign: 'justify' }}
      >
        <div className="w-full">

        {pages.map((pageData) => {
          return (
            <React.Fragment key={pageData.page}>
              {pageData.verses.map(verse => {
                const surahNum = parseInt(verse.verseKey.split(':')[0], 10);
                const verseNum = parseInt(verse.verseKey.split(':')[1], 10);
                const elements: React.ReactNode[] = [];

                // Insert surah header only at the first verse of a surah
                if (verseNum === 1) {
                  const surah = getSurahForVerse(verse.verseKey);
                  if (surah) {
                    elements.push(<SurahHeader key={`header-${surahNum}`} surah={surah} />);
                    if (surahNum !== 1 && surahNum !== 9) {
                      elements.push(<Bismillah key={`bismillah-${surahNum}`} />);
                    }
                  }
                }

                elements.push(
                  <FlowingVerse
                    key={verse.verseKey}
                    verse={verse}
                    getWordHighlight={getWordHighlight}
                    getWordAccuracyColor={getWordAccuracyColor}
                    getWordTranslation={getWordTranslation}
                    bookmarkColor={getBookmarkColor?.(verse.verseKey)}
                    reciteHideVerses={reciteHideVerses}
                    isSelected={selectedVerseKey === verse.verseKey}
                    selectedWordPos={selectedVerseKey === verse.verseKey ? selectedWordPos : null}
                  />
                );

                return elements;
              })}
            </React.Fragment>
          );
        })}

        {loadingBottom && (
          <div className="text-center py-8">
            <div className="inline-block w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-gray-500 mt-2">Loading Quran text...</p>
          </div>
        )}

        <div className="h-20" />
        </div>
      </div>

      {/* FAB ΓÇö Play/Recite */}
      {onPlay && (
        <ReciteFab
          visible={true}
          audioPlaying={audioPlaying}
          reciting={reciting}
          reciteConnecting={reciteConnecting}
          onPlay={onPlay}
          onPause={onPause ?? (() => {})}
          onReciteStart={onReciteStart}
          onReciteStop={onReciteStop}
          onModeChange={onFabModeChange}
        />
      )}
    </div>
  );
}
