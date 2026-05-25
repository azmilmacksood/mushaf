import { useState, useEffect, useCallback, useRef } from 'react';
import { ReciteFab } from './ReciteFab';
import type { BookmarkColor } from '../hooks/useBookmarks';
import { BOOKMARK_COLORS } from '../hooks/useBookmarks';

interface Qcf4Word {
  code: number;
  char: string;
  font: string;
  text: string;
  type: 'word' | 'end' | 'surah_header' | 'bismillah' | 'quarter';
  verse_key?: string;
  position?: number;
  sura?: number;
}

interface Qcf4Line {
  line: number;
  words: Qcf4Word[];
}

interface Qcf4Page {
  page: number;
  font: string;
  lines: Qcf4Line[];
}

type FontMap = Record<string, string>;

let fontMapData: FontMap | null = null;
let fontMapPromise: Promise<FontMap> | null = null;
const loadedFonts = new Set<string>();

async function loadFontMap(): Promise<FontMap> {
  if (fontMapData) return fontMapData;
  if (fontMapPromise) return fontMapPromise;
  fontMapPromise = fetch('/data/qcf4/font-map.json')
    .then(r => r.json())
    .then((data: FontMap) => { fontMapData = data; return data; });
  return fontMapPromise;
}

async function ensureFontLoaded(fontName: string): Promise<void> {
  if (loadedFonts.has(fontName)) return;
  const fileName = fontName === 'QCF4_QBSML' ? `${fontName}.woff2` : `${fontName}_W.woff2`;
  const url = `/fonts/qcf4/${fileName}`;
  const face = new FontFace(fontName, `url(${url})`, { display: 'swap' });
  await face.load();
  document.fonts.add(face);
  loadedFonts.add(fontName);
}

const TOTAL_PAGES = 604;
const WINDOW_SIZE = 10;
const pageCache = new Map<number, Qcf4Page>();

async function loadPageData(pageNum: number): Promise<Qcf4Page> {
  if (pageCache.has(pageNum)) return pageCache.get(pageNum)!;
  const padded = String(pageNum).padStart(3, '0');
  const resp = await fetch(`/data/qcf4/pages/${padded}.json`);
  const data: Qcf4Page = await resp.json();
  pageCache.set(pageNum, data);
  return data;
}

async function loadPageRange(start: number, end: number): Promise<Qcf4Page[]> {
  const promises: Promise<Qcf4Page>[] = [];
  for (let i = start; i <= end; i++) {
    promises.push(loadPageData(i));
  }
  return Promise.all(promises);
}

// Surah start pages for local surah name lookup
const SURAH_PAGE_MAP: [number, string][] = [
  [1,'Al-Fatihah'],[2,'Al-Baqarah'],[50,'Ali \'Imran'],[77,'An-Nisa'],[106,'Al-Ma\'idah'],
  [128,'Al-An\'am'],[151,'Al-A\'raf'],[177,'Al-Anfal'],[187,'At-Tawbah'],[208,'Yunus'],
  [221,'Hud'],[235,'Yusuf'],[249,'Ar-Ra\'d'],[255,'Ibrahim'],[262,'Al-Hijr'],
  [267,'An-Nahl'],[282,'Al-Isra'],[293,'Al-Kahf'],[305,'Maryam'],[312,'Taha'],
  [322,'Al-Anbiya'],[332,'Al-Hajj'],[342,'Al-Mu\'minun'],[350,'An-Nur'],[359,'Al-Furqan'],
  [367,'Ash-Shu\'ara'],[377,'An-Naml'],[385,'Al-Qasas'],[396,'Al-Ankabut'],[404,'Ar-Rum'],
  [411,'Luqman'],[415,'As-Sajdah'],[418,'Al-Ahzab'],[428,'Saba'],[434,'Fatir'],
  [440,'Ya-Sin'],[446,'As-Saffat'],[453,'Sad'],[458,'Az-Zumar'],[467,'Ghafir'],
  [477,'Fussilat'],[483,'Ash-Shura'],[489,'Az-Zukhruf'],[496,'Ad-Dukhan'],[499,'Al-Jathiyah'],
  [502,'Al-Ahqaf'],[507,'Muhammad'],[511,'Al-Fath'],[515,'Al-Hujurat'],[518,'Qaf'],
  [520,'Adh-Dhariyat'],[523,'At-Tur'],[526,'An-Najm'],[528,'Al-Qamar'],[531,'Ar-Rahman'],
  [534,'Al-Waqi\'ah'],[537,'Al-Hadid'],[542,'Al-Mujadila'],[545,'Al-Hashr'],[548,'Al-Mumtahanah'],
  [551,'As-Saf'],[553,'Al-Jumu\'ah'],[554,'Al-Munafiqun'],[556,'At-Taghabun'],[558,'At-Talaq'],
  [560,'At-Tahrim'],[562,'Al-Mulk'],[564,'Al-Qalam'],[566,'Al-Haqqah'],[568,'Al-Ma\'arij'],
  [570,'Nuh'],[572,'Al-Jinn'],[574,'Al-Muzzammil'],[575,'Al-Muddaththir'],[577,'Al-Qiyamah'],
  [578,'Al-Insan'],[580,'Al-Mursalat'],[582,'An-Naba'],[583,'An-Nazi\'at'],[585,'Abasa'],
  [586,'At-Takwir'],[587,'Al-Infitar'],[587,'Al-Mutaffifin'],[589,'Al-Inshiqaq'],[590,'Al-Buruj'],
  [591,'At-Tariq'],[591,'Al-A\'la'],[592,'Al-Ghashiyah'],[593,'Al-Fajr'],[594,'Al-Balad'],
  [595,'Ash-Shams'],[595,'Al-Lail'],[596,'Ad-Duhaa'],[596,'Ash-Sharh'],[596,'At-Tin'],
  [597,'Al-Alaq'],[597,'Al-Qadr'],[598,'Al-Bayyinah'],[599,'Az-Zalzalah'],[599,'Al-Adiyat'],
  [600,'Al-Qari\'ah'],[600,'At-Takathur'],[600,'Al-Asr'],[601,'Al-Humazah'],[601,'Al-Fil'],
  [601,'Quraysh'],[602,'Al-Ma\'un'],[602,'Al-Kawthar'],[603,'Al-Kafirun'],[603,'An-Nasr'],
  [603,'Al-Masad'],[604,'Al-Ikhlas'],[604,'Al-Falaq'],[604,'An-Nas'],
];

function getSurahNameForPage(page: number): string {
  let name = SURAH_PAGE_MAP[0][1];
  for (const [startPage, surahName] of SURAH_PAGE_MAP) {
    if (page >= startPage) name = surahName;
    else break;
  }
  return name;
}

interface MushafFlowingQcf4Props {
  initialPage: number;
  activeSurahName?: string;
  selectedVerseKey: string | null;
  reciteHideVerses?: boolean;
  getBookmarkColor?: (verseKey: string) => BookmarkColor | undefined;
  getWordHighlight?: (verseKey: string, position: number) => string | undefined;
  getWordAccuracyColor?: (verseKey: string, position: number) => string | undefined;
  getWordTranslation?: (verseKey: string, position: number) => string | undefined;
  onPageChange: (page: number) => void;
  onVerseSelect: (verseKey: string) => void;
  onVerseLongPress?: (verseKey: string) => void;
  onToggleSidebar?: (tab?: 'surah' | 'juz') => void;
  onPlay?: () => void;
  onPause?: () => void;
  onReciteStart?: () => void;
  onReciteStop?: () => void;
  onFabModeChange?: (mode: 'play' | 'recite') => void;
  onRevealNextWord?: () => void;
  onVisiblePagesChange?: (pages: number[]) => void;
  audioPlaying?: boolean;
  reciting?: boolean;
  reciteConnecting?: boolean;
  reciteMode?: boolean;
}

export function MushafFlowingQcf4({
  initialPage,
  activeSurahName,
  selectedVerseKey,
  reciteHideVerses = false,
  getBookmarkColor,
  getWordHighlight,
  getWordAccuracyColor,
  getWordTranslation,
  onPageChange,
  onVerseSelect,
  onVerseLongPress,
  onToggleSidebar,
  onPlay,
  onPause,
  onReciteStart,
  onReciteStop,
  onFabModeChange,
  onRevealNextWord,
  onVisiblePagesChange,
  audioPlaying = false,
  reciting = false,
  reciteConnecting = false,
  reciteMode = false,
}: MushafFlowingQcf4Props) {
  const [pages, setPages] = useState<Qcf4Page[]>([]);
  const [windowRange, setWindowRange] = useState<{ start: number; end: number }>({ start: 0, end: 0 });
  const [loading, setLoading] = useState(true);
  const [labelsActive, setLabelsActive] = useState(false);
  const [fontSize, setFontSize] = useState(1.6); // rem
  const [displaySurahName, setDisplaySurahName] = useState(activeSurahName ?? '');
  const labelsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const initialScrollDone = useRef(false);
  const currentVisiblePage = useRef(initialPage);
  const lastExternalPage = useRef(initialPage);
  const pinchStartDist = useRef<number | null>(null);
  const pinchStartFontSize = useRef(1.6);
  const lastTapTime = useRef(0);
  const loadingMore = useRef(false);

  const showLabels = useCallback(() => {
    setLabelsActive(true);
    if (labelsTimerRef.current) clearTimeout(labelsTimerRef.current);
    labelsTimerRef.current = setTimeout(() => setLabelsActive(false), 5000);
  }, []);

  // Pinch-to-zoom for font size
  const fontSizeRef = useRef(fontSize);
  fontSizeRef.current = fontSize;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const getDistance = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        el.style.touchAction = 'none';
        pinchStartDist.current = getDistance(e.touches[0], e.touches[1]);
        pinchStartFontSize.current = fontSizeRef.current;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStartDist.current != null) {
        e.preventDefault();
        const dist = getDistance(e.touches[0], e.touches[1]);
        const scale = dist / pinchStartDist.current;
        const newSize = Math.min(4, Math.max(0.8, pinchStartFontSize.current * scale));
        setFontSize(newSize);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2 && pinchStartDist.current != null) {
        pinchStartDist.current = null;
        el.style.touchAction = 'pan-y';
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd);
    el.addEventListener('touchcancel', onTouchEnd);
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [loading]); // re-run when loading finishes and container mounts

  // Helper: load a window of pages individually (cached)
  const loadWindow = useCallback(async (centerPage: number) => {
    await loadFontMap();
    // Center the window on the target page
    const halfWindow = Math.floor(WINDOW_SIZE / 2);
    let start = Math.max(1, centerPage - halfWindow);
    let end = Math.min(TOTAL_PAGES, start + WINDOW_SIZE - 1);
    // Adjust start if end hit the limit
    start = Math.max(1, end - WINDOW_SIZE + 1);

    const windowPages = await loadPageRange(start, end);
    // Load fonts for these pages
    const fontsToLoad = new Set<string>();
    for (const page of windowPages) {
      fontsToLoad.add(page.font);
      for (const line of page.lines) {
        for (const word of line.words) fontsToLoad.add(word.font);
      }
    }
    await Promise.all([...fontsToLoad].map(f => ensureFontLoaded(f)));
    return { windowPages, start, end };
  }, []);

  // Load initial window around initialPage
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const { windowPages, start, end } = await loadWindow(initialPage);
      if (cancelled) return;
      setPages(windowPages);
      setWindowRange({ start, end });
      setLoading(false);
    })();

    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Scroll to initial page after first render
  useEffect(() => {
    if (loading || initialScrollDone.current) return;
    initialScrollDone.current = true;
    const el = containerRef.current;
    if (!el) return;
    const pageEl = el.querySelector(`[data-page="${initialPage}"]`);
    if (pageEl) {
      pageEl.scrollIntoView({ block: 'start' });
    }
    // Report initial visible pages for recitation context
    if (onVisiblePagesChange) {
      const pageEls = el.querySelectorAll('[data-page]');
      const containerRect = el.getBoundingClientRect();
      const visible: number[] = [];
      for (const pe of pageEls) {
        const rect = pe.getBoundingClientRect();
        if (rect.bottom > containerRect.top && rect.top < containerRect.bottom) {
          const pNum = Number(pe.getAttribute('data-page'));
          if (pNum) visible.push(pNum);
        }
      }
      if (visible.length > 0) onVisiblePagesChange(visible);
    }
  }, [loading, initialPage, onVisiblePagesChange]);

  // Track visible page on scroll + expand window as needed
  const handleScroll = useCallback(() => {
    const el = containerRef.current;
    if (!el || loadingMore.current) return;

    // Track visible pages (all pages intersecting the viewport)
    const pageEls = el.querySelectorAll('[data-page]');
    const containerRect = el.getBoundingClientRect();
    const visiblePages: number[] = [];
    for (const pe of pageEls) {
      const rect = pe.getBoundingClientRect();
      if (rect.bottom > containerRect.top && rect.top < containerRect.bottom) {
        const pNum = Number(pe.getAttribute('data-page'));
        if (pNum) visiblePages.push(pNum);
      }
    }

    // Report primary (topmost) visible page
    if (visiblePages.length > 0 && visiblePages[0] !== currentVisiblePage.current) {
      currentVisiblePage.current = visiblePages[0];
      lastExternalPage.current = visiblePages[0];
      setDisplaySurahName(getSurahNameForPage(visiblePages[0]));
      onPageChange(visiblePages[0]);
    }

    // Report all visible pages for recitation context
    if (onVisiblePagesChange && visiblePages.length > 0) {
      onVisiblePagesChange(visiblePages);
    }

    // Expand window at bottom
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 1500 && windowRange.end < TOTAL_PAGES) {
      loadingMore.current = true;
      (async () => {
        const nextEnd = Math.min(TOTAL_PAGES, windowRange.end + WINDOW_SIZE);
        const newPages = await loadPageRange(windowRange.end + 1, nextEnd);
        const fontsToLoad = new Set<string>();
        for (const page of newPages) {
          fontsToLoad.add(page.font);
          for (const line of page.lines) {
            for (const word of line.words) fontsToLoad.add(word.font);
          }
        }
        await Promise.all([...fontsToLoad].map(f => ensureFontLoaded(f)));
        setPages(prev => [...prev, ...newPages]);
        setWindowRange(prev => ({ ...prev, end: nextEnd }));
        loadingMore.current = false;
      })();
    }

    // Expand window at top
    if (el.scrollTop < 1500 && windowRange.start > 1) {
      loadingMore.current = true;
      const prevScrollHeight = el.scrollHeight;
      (async () => {
        const prevStart = Math.max(1, windowRange.start - WINDOW_SIZE);
        const newPages = await loadPageRange(prevStart, windowRange.start - 1);
        const fontsToLoad = new Set<string>();
        for (const page of newPages) {
          fontsToLoad.add(page.font);
          for (const line of page.lines) {
            for (const word of line.words) fontsToLoad.add(word.font);
          }
        }
        await Promise.all([...fontsToLoad].map(f => ensureFontLoaded(f)));
        setPages(prev => [...newPages, ...prev]);
        setWindowRange(prev => ({ ...prev, start: prevStart }));
        // Maintain scroll position
        requestAnimationFrame(() => {
          el.scrollTop += el.scrollHeight - prevScrollHeight;
        });
        loadingMore.current = false;
      })();
    }
  }, [onPageChange, onVisiblePagesChange, windowRange]);

  // Navigate externally (surah/juz selection) — reload window around target
  useEffect(() => {
    if (initialPage === lastExternalPage.current) return;
    lastExternalPage.current = initialPage;

    // If page is already in the window, just scroll to it
    const el = containerRef.current;
    if (el) {
      const pageEl = el.querySelector(`[data-page="${initialPage}"]`);
      if (pageEl) {
        pageEl.scrollIntoView({ block: 'start', behavior: 'smooth' });
        return;
      }
    }

    // Otherwise reload window around target page
    setLoading(true);
    initialScrollDone.current = false;
    (async () => {
      const { windowPages, start, end } = await loadWindow(initialPage);
      setPages(windowPages);
      setWindowRange({ start, end });
      setLoading(false);
    })();
  }, [initialPage, loadWindow]);

  const interactionsEnabled = !reciting;

  // Auto-scroll to keep currently playing word vertically centered
  const lastPlayingEl = useRef<HTMLElement | null>(null);
  const scrollAnimRef = useRef<number | null>(null);
  const scrollDelayRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!audioPlaying && !reciting) {
      lastPlayingEl.current = null;
      if (scrollAnimRef.current) cancelAnimationFrame(scrollAnimRef.current);
      if (scrollDelayRef.current) clearTimeout(scrollDelayRef.current);
      return;
    }
    const el = containerRef.current;
    if (!el) return;
    const playingEl = el.querySelector('[data-playing="true"]') as HTMLElement | null;
    if (!playingEl || playingEl === lastPlayingEl.current) return;
    lastPlayingEl.current = playingEl;

    // Cancel any in-progress animation/delay
    if (scrollAnimRef.current) cancelAnimationFrame(scrollAnimRef.current);
    if (scrollDelayRef.current) clearTimeout(scrollDelayRef.current);

    // Wait 400ms before starting to scroll (let tooltip appear on new word first)
    scrollDelayRef.current = setTimeout(() => {
      const containerRect = el.getBoundingClientRect();
      const wordRect = playingEl.getBoundingClientRect();
      const wordCenter = wordRect.top + wordRect.height / 2;
      const containerCenter = containerRect.top + containerRect.height / 2;
      const totalOffset = wordCenter - containerCenter;

      // Only scroll if word is not already near center
      if (Math.abs(totalOffset) < 20) return;

      // Animate scroll gradually over ~800ms
      const duration = 800;
      const startTime = performance.now();
      const startScroll = el.scrollTop;
      const animate = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(elapsed / duration, 1);
        // Ease-out cubic
        const eased = 1 - Math.pow(1 - progress, 3);
        el.scrollTop = startScroll + totalOffset * eased;
        if (progress < 1) {
          scrollAnimRef.current = requestAnimationFrame(animate);
        }
      };
      scrollAnimRef.current = requestAnimationFrame(animate);
    }, 400);
  });

  // Compute juz number from visible page
  const JUZ_START_PAGES = [1,22,42,62,82,102,121,142,162,182,201,222,242,262,282,302,322,332,362,382,402,422,442,462,482,502,522,542,562,582];
  const juzNumber = (() => {
    const page = currentVisiblePage.current;
    for (let j = JUZ_START_PAGES.length; j >= 1; j--) {
      if (page >= JUZ_START_PAGES[j - 1]) return j;
    }
    return 1;
  })();

  if (loading) {
    return (
      <div className="flex items-center justify-center w-full h-full bg-stone-100 dark:bg-stone-900">
        <div className="w-8 h-8 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-stone-100 dark:bg-stone-900 relative">
      {/* Top labels */}
      <div className="flex items-center justify-between px-1 pt-1 leading-none shrink-0 w-full">
        <button
          onClick={(e) => { e.stopPropagation(); onToggleSidebar?.('surah'); }}
          className={[
            'flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium transition-all duration-500 ease-in-out cursor-pointer active:scale-95',
            labelsActive
              ? 'bg-emerald-500/25 dark:bg-emerald-500/30 backdrop-blur-sm text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/35 dark:hover:bg-emerald-500/40'
              : 'bg-transparent text-gray-500 dark:text-gray-400',
          ].join(' ')}
        >
          <span>{displaySurahName}</span>
          <svg xmlns="http://www.w3.org/2000/svg" className={`w-3 h-3 transition-opacity duration-500 ease-in-out ${labelsActive ? 'opacity-60' : 'opacity-0'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); onToggleSidebar?.('juz'); }}
          className={[
            'flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium transition-all duration-500 ease-in-out cursor-pointer active:scale-95',
            labelsActive
              ? 'bg-emerald-500/25 dark:bg-emerald-500/30 backdrop-blur-sm text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/35 dark:hover:bg-emerald-500/40'
              : 'bg-transparent text-gray-500 dark:text-gray-400',
          ].join(' ')}
        >
          <span>Juz {juzNumber}</span>
          <svg xmlns="http://www.w3.org/2000/svg" className={`w-3 h-3 transition-opacity duration-500 ease-in-out ${labelsActive ? 'opacity-60' : 'opacity-0'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
      </div>

      {/* Scrollable flowing content */}
      <div
        ref={containerRef}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-6 pb-16 select-none scrollbar-hide"
        dir="rtl"
        onScroll={handleScroll}
        onClick={() => {
          const now = Date.now();
          if ((reciting || reciteMode || reciteHideVerses) && onRevealNextWord && now - lastTapTime.current < 400) {
            lastTapTime.current = 0;
            onRevealNextWord();
            return;
          }
          lastTapTime.current = now;
          showLabels();
        }}
        style={{ wordBreak: 'break-word', textAlign: 'justify', textAlignLast: 'right', unicodeBidi: 'bidi-override', overscrollBehavior: 'contain', touchAction: 'pan-y' }}
      >
        {pages.map(page => (
          <span key={page.page} data-page={page.page} className="flowing-page">
            {page.lines.map(line =>
              line.words.map((word, idx) => {
                const isSpecial = word.type === 'surah_header' || word.type === 'bismillah';
                if (isSpecial) {
                  return (
                    <div key={`${page.page}-${line.line}-${idx}`} style={{ display: 'flex', justifyContent: 'center', width: '100%' }}>
                      <FlowingWord
                        word={word}
                        fontSize={fontSize}
                        selectedVerseKey={selectedVerseKey}
                        interactionsEnabled={interactionsEnabled}
                        reciteHideVerses={reciteHideVerses}
                        bookmarkColor={word.verse_key ? getBookmarkColor?.(word.verse_key) : undefined}
                        wordHighlight={word.verse_key && word.position != null ? getWordHighlight?.(word.verse_key, word.position) : undefined}
                        accuracyColor={word.verse_key && word.position != null ? getWordAccuracyColor?.(word.verse_key, word.position) : undefined}
                        wordTranslation={word.verse_key && word.position != null ? getWordTranslation?.(word.verse_key, word.position) : undefined}
                        onVerseSelect={onVerseSelect}
                        onVerseLongPress={onVerseLongPress}
                      />
                    </div>
                  );
                }
                return (
                  <span key={`${page.page}-${line.line}-${idx}`}>
                    <FlowingWord
                      word={word}
                      fontSize={fontSize}
                      selectedVerseKey={selectedVerseKey}
                      interactionsEnabled={interactionsEnabled}
                      reciteHideVerses={reciteHideVerses}
                      bookmarkColor={word.verse_key ? getBookmarkColor?.(word.verse_key) : undefined}
                      wordHighlight={word.verse_key && word.position != null ? getWordHighlight?.(word.verse_key, word.position) : undefined}
                      accuracyColor={word.verse_key && word.position != null ? getWordAccuracyColor?.(word.verse_key, word.position) : undefined}
                      wordTranslation={word.verse_key && word.position != null ? getWordTranslation?.(word.verse_key, word.position) : undefined}
                      onVerseSelect={onVerseSelect}
                      onVerseLongPress={onVerseLongPress}
                    />{' '}
                  </span>
                );
              })
            )}
          </span>
        ))}
      </div>

      {/* FAB */}
      {onPlay && (
        <ReciteFab
          visible={labelsActive}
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

interface FlowingWordProps {
  word: Qcf4Word;
  fontSize: number;
  selectedVerseKey: string | null;
  interactionsEnabled: boolean;
  reciteHideVerses: boolean;
  bookmarkColor?: BookmarkColor;
  wordHighlight?: string;
  accuracyColor?: string;
  wordTranslation?: string;
  onVerseSelect: (verseKey: string) => void;
  onVerseLongPress?: (verseKey: string) => void;
}

function FlowingWord({ word, fontSize, selectedVerseKey, interactionsEnabled, reciteHideVerses, bookmarkColor, wordHighlight, accuracyColor, wordTranslation, onVerseSelect, onVerseLongPress }: FlowingWordProps) {
  const isClickable = word.type === 'word' || word.type === 'end';
  const isHeader = word.type === 'surah_header';
  const isBismillah = word.type === 'bismillah';
  const isDecorative = word.type !== 'word';
  const isHighlighted = !!selectedVerseKey && word.verse_key === selectedVerseKey;
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didLongPress = useRef(false);
  const touchStartPos = useRef<{ x: number; y: number } | null>(null);
  const lastClickTime = useRef(0);

  const cancelLongPress = useCallback(() => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }, []);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (!isClickable || !interactionsEnabled || e.touches.length > 1) return;
    didLongPress.current = false;
    touchStartPos.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    longPressTimer.current = setTimeout(() => {
      didLongPress.current = true;
      if (word.verse_key) onVerseLongPress?.(word.verse_key);
    }, 500);
  }, [isClickable, interactionsEnabled, word.verse_key, onVerseLongPress]);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (!touchStartPos.current) return;
    if (e.touches.length > 1) {
      cancelLongPress();
      touchStartPos.current = null;
      return;
    }
    const dx = e.touches[0].clientX - touchStartPos.current.x;
    const dy = e.touches[0].clientY - touchStartPos.current.y;
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
      cancelLongPress();
      touchStartPos.current = null;
    }
  }, [cancelLongPress]);

  const handleTouchEnd = useCallback(() => {
    cancelLongPress();
    if (!didLongPress.current && touchStartPos.current && isClickable && interactionsEnabled && word.verse_key) {
      if (isHighlighted) {
        onVerseLongPress?.(word.verse_key);
      } else {
        onVerseSelect(word.verse_key);
      }
    }
    touchStartPos.current = null;
  }, [cancelLongPress, isClickable, interactionsEnabled, isHighlighted, word.verse_key, onVerseSelect, onVerseLongPress]);

  const handleClick = useCallback((e: React.MouseEvent) => {
    if (didLongPress.current) { didLongPress.current = false; return; }
    if (!isClickable || !interactionsEnabled || !word.verse_key) return;
    if (e.ctrlKey || e.metaKey) return;

    const now = Date.now();
    if (now - lastClickTime.current < 350) {
      lastClickTime.current = 0;
      onVerseLongPress?.(word.verse_key);
    } else {
      lastClickTime.current = now;
      if (window.matchMedia('(pointer: fine)').matches) {
        if (isHighlighted) {
          onVerseLongPress?.(word.verse_key);
        } else {
          onVerseSelect(word.verse_key);
        }
      }
    }
  }, [isClickable, interactionsEnabled, isHighlighted, word.verse_key, onVerseSelect, onVerseLongPress]);

  const showTooltip = wordHighlight === 'playing' && wordTranslation;

  return (
    <span
      style={{
        position: 'relative',
        display: 'inline-block',
      }}
    >
      {showTooltip && (
        <span
          style={{
            position: 'absolute',
            bottom: '100%',
            left: '50%',
            transform: 'translateX(-50%)',
            whiteSpace: 'nowrap',
            minWidth: '100%',
            textAlign: 'center',
            fontSize: '11px',
            fontFamily: 'system-ui, -apple-system, sans-serif',
            color: '#fff',
            backgroundColor: 'rgba(16, 185, 129, 0.92)',
            padding: '2px 8px',
            borderRadius: '4px',
            pointerEvents: 'none',
            zIndex: 10,
            lineHeight: 1.3,
            fontWeight: 500,
            boxShadow: '0 2px 6px rgba(0,0,0,0.15)',
            marginBottom: '2px',
          }}
        >
          {wordTranslation}
        </span>
      )}
      <span
        style={{
          fontFamily: `"${word.font}"`,
          fontSize: isHeader ? `${fontSize * 1.125}rem` : isBismillah ? `${fontSize * 0.94}rem` : `${fontSize}rem`,
          lineHeight: 2.2,
          display: 'inline-block',
          textAlign: undefined,
          width: undefined,
          margin: isHeader ? '8px 0' : isBismillah ? '4px 0' : undefined,
          cursor: isClickable ? 'pointer' : 'default',
          color: reciteHideVerses && !isDecorative && (!wordHighlight || wordHighlight === 'upcoming' || wordHighlight === 'current') ? 'transparent'
            : wordHighlight === 'correct' ? '#10b981'
            : wordHighlight === 'stuck' ? '#10b981'
            : wordHighlight === 'playing' ? '#10b981'
            : wordHighlight === 'revealed' ? (accuracyColor ?? '#9ca3af')
            : isHighlighted ? '#10b981'
            : bookmarkColor ? BOOKMARK_COLORS[bookmarkColor].hex
            : undefined,
          animation: wordHighlight === 'stuck' ? 'blink 0.6s ease-in-out infinite' : undefined,
          transition: reciteHideVerses ? undefined : 'color 0.3s',
          WebkitUserSelect: 'none',
          userSelect: 'none',
        }}
        className="text-black dark:text-white"
        data-playing={wordHighlight === 'playing' ? 'true' : undefined}
        onClick={handleClick}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onContextMenu={(e) => { if (isClickable) e.preventDefault(); }}
      >
        {word.char}
      </span>
    </span>
  );
}
