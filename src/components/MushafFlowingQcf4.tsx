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
  try {
    const face = new FontFace(fontName, `url(${url})`, { display: 'swap' });
    await face.load();
    document.fonts.add(face);
  } catch {
    // Font load failed — continue without it (text may show fallback)
  }
  loadedFonts.add(fontName);
}

const TOTAL_PAGES = 604;
const WINDOW_SIZE = 10;
const pageCache = new Map<number, Qcf4Page>();

// Juz start verses — maps verse_key to juz number (1-30)
const JUZ_START_MAP: Record<string, number> = {
  '1:1':1,'2:142':2,'2:253':3,'3:93':4,'4:24':5,'4:148':6,'5:83':7,'6:111':8,'7:88':9,'8:41':10,
  '9:93':11,'11:6':12,'12:53':13,'15:1':14,'17:1':15,'18:75':16,'21:1':17,'23:1':18,'25:21':19,'27:56':20,
  '29:46':21,'33:31':22,'36:28':23,'39:32':24,'41:47':25,'46:1':26,'51:31':27,'58:1':28,'67:1':29,'78:1':30,
};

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
  navVersion?: number;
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
  navVersion = 0,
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

  // Unlock orientation in flowing mode (MushafViewer locks to portrait)
  useEffect(() => {
    import('@capacitor/screen-orientation').then(({ ScreenOrientation }) => {
      ScreenOrientation.unlock().catch(() => {});
    }).catch(() => {
      // Fallback to web API
      if (screen.orientation?.unlock) {
        screen.orientation.unlock();
      }
    });
  }, []);
  const [windowStart, setWindowStart] = useState(0);
  const [windowEnd, setWindowEnd] = useState(0);
  const [loading, setLoading] = useState(true);
  const [labelsActive, setLabelsActive] = useState(false);
  const [fontSize, setFontSize] = useState(() => {
    try { const v = localStorage.getItem('flowingFontSize'); if (v) return parseFloat(v) || 1.6; } catch { /* ignore */ }
    return 1.6;
  });
  const [displaySurahName, setDisplaySurahName] = useState(activeSurahName ?? '');
  const labelsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const currentVisiblePage = useRef(initialPage);
  const pinchStartDist = useRef<number | null>(null);
  const pinchStartFontSize = useRef(fontSize);
  const lastTapTime = useRef(0);
  const loadingMore = useRef(false);
  const renderedJuzMarkers = useRef(new Set<number>());

  const showLabels = useCallback(() => {
    setLabelsActive(true);
    if (labelsTimerRef.current) clearTimeout(labelsTimerRef.current);
    labelsTimerRef.current = setTimeout(() => setLabelsActive(false), 5000);
  }, []);

  // Sync display surah name with prop from parent
  useEffect(() => {
    if (activeSurahName) setDisplaySurahName(activeSurahName);
  }, [activeSurahName]);

  // Pinch-to-zoom for font size
  const fontSizeRef = useRef(fontSize);
  fontSizeRef.current = fontSize;

  // Persist zoom level
  useEffect(() => {
    try { localStorage.setItem('flowingFontSize', String(fontSize)); } catch { /* ignore */ }
  }, [fontSize]);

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

    // Trackpad pinch-to-zoom (fires wheel with ctrlKey on macOS/Windows)
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) {
        e.preventDefault();
        const delta = -e.deltaY * 0.01;
        setFontSize(prev => Math.min(4, Math.max(0.8, prev + delta)));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      el.removeEventListener('wheel', onWheel);
    };
  }, [loading]); // re-run when loading finishes and container mounts

  // Preserve visible verse across orientation/resize changes
  const topVisibleVerseRef = useRef<string | null>(null);

  // Update top visible verse during scroll (already fires frequently)
  const updateTopVisibleVerse = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const verseEls = el.querySelectorAll('[data-verse-key]');
    const containerTop = el.scrollTop;
    for (const ve of verseEls) {
      const offsetTop = (ve as HTMLElement).offsetTop;
      if (offsetTop >= containerTop - 50) {
        topVisibleVerseRef.current = (ve as HTMLElement).getAttribute('data-verse-key');
        return;
      }
    }
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleResize = () => {
      const verseKey = topVisibleVerseRef.current;
      if (!verseKey) return;
      // After reflow, scroll back to that verse
      setTimeout(() => {
        const target = el.querySelector(`[data-verse-key="${verseKey}"]`) as HTMLElement | null;
        if (target) {
          el.scrollTop = target.offsetTop - 20;
        }
      }, 150);
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [loading]);

  // ─── Page Loading ─────────────────────────────────────────────────────────
  // Load pages [start..end], load their fonts, return them
  async function loadPages(start: number, end: number) {
    await loadFontMap();
    const loaded = await loadPageRange(start, end);
    const fontsToLoad = new Set<string>();
    for (const page of loaded) {
      fontsToLoad.add(page.font);
      for (const line of page.lines) {
        for (const word of line.words) fontsToLoad.add(word.font);
      }
    }
    await Promise.all([...fontsToLoad].map(f => ensureFontLoaded(f)));
    return loaded;
  }

  // ─── Navigation: go to a page ──────────────────────────────────────────────
  // On mount: load window around initialPage
  // On navVersion change: navigate to initialPage (handles same-page re-selection)
  const navTargetPage = useRef(initialPage);
  const navTargetVerseKey = useRef(selectedVerseKey);
  useEffect(() => {
    let cancelled = false;
    const targetPage = initialPage;
    navTargetPage.current = targetPage;
    navTargetVerseKey.current = selectedVerseKey;

    // Clear old pages immediately to prevent showing stale content
    setPages([]);
    renderedJuzMarkers.current = new Set<number>();
    setLoading(true);
    const start = Math.max(1, targetPage - 5);
    const end = Math.min(TOTAL_PAGES, targetPage + WINDOW_SIZE - 1);
    (async () => {
      const loaded = await loadPages(start, end);
      if (cancelled) return;
      setPages(loaded);
      setWindowStart(start);
      setWindowEnd(end);
      setLoading(false);

      // Scroll to target after React commits the new pages to DOM
      setTimeout(() => {
        if (cancelled) return;
        const el = containerRef.current;
        if (!el) return;
        const verseKey = navTargetVerseKey.current;
        let scrollEl: Element | null = null;

        // Try to find the surah header element for the target surah
        if (verseKey) {
          const surahNum = verseKey.split(':')[0];
          scrollEl = el.querySelector(`[data-sura-header="${surahNum}"]`);
          if (!scrollEl) {
            scrollEl = el.querySelector(`[data-verse-key="${verseKey}"]`);
          }
        }

        if (scrollEl) {
          const containerRect = el.getBoundingClientRect();
          const elRect = scrollEl.getBoundingClientRect();
          const offset = elRect.top - containerRect.top + el.scrollTop - (containerRect.height / 2) + (elRect.height / 2);
          el.scrollTop = Math.max(0, offset);
        } else {
          el.scrollTop = 0;
        }

        // Suppress auto-scroll for 2s after nav scroll
        navScrollTime.current = Date.now();

        // Update display
        currentVisiblePage.current = targetPage;
        setDisplaySurahName(getSurahNameForPage(targetPage));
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
      }, 50);
    })();
    return () => { cancelled = true; };
  }, [navVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  const navScrollTime = useRef(0);

  // ─── Scroll handler: track visible page + expand window ────────────────────
  const handleScroll = useCallback(() => {
    const el = containerRef.current;
    if (!el || loadingMore.current) return;

    // Track top visible verse for orientation preservation
    updateTopVisibleVerse();

    // Suppress expansion for 2s after navigation to prevent scroll-position corruption
    const suppressExpand = Date.now() - navScrollTime.current < 2000;

    // Track visible pages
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

    if (visiblePages.length > 0 && visiblePages[0] !== currentVisiblePage.current) {
      currentVisiblePage.current = visiblePages[0];
      setDisplaySurahName(getSurahNameForPage(visiblePages[0]));
      onPageChange(visiblePages[0]);
    }

    if (onVisiblePagesChange && visiblePages.length > 0) {
      onVisiblePagesChange(visiblePages);
    }

    if (suppressExpand) return;

    // Expand at bottom
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 1500 && windowEnd < TOTAL_PAGES) {
      loadingMore.current = true;
      const nextEnd = Math.min(TOTAL_PAGES, windowEnd + WINDOW_SIZE);
      (async () => {
        const newPages = await loadPages(windowEnd + 1, nextEnd);
        setPages(prev => {
          const existing = new Set(prev.map(p => p.page));
          return [...prev, ...newPages.filter(p => !existing.has(p.page))];
        });
        setWindowEnd(nextEnd);
        loadingMore.current = false;
      })();
    }

    // Expand at top
    if (el.scrollTop < 1500 && windowStart > 1) {
      loadingMore.current = true;
      const newStart = Math.max(1, windowStart - WINDOW_SIZE);
      (async () => {
        const newPages = await loadPages(newStart, windowStart - 1);
        const prevScrollHeight = el.scrollHeight;
        const prevScrollTop = el.scrollTop;
        setPages(prev => {
          const existing = new Set(prev.map(p => p.page));
          return [...newPages.filter(p => !existing.has(p.page)), ...prev];
        });
        setWindowStart(newStart);
        // Wait for React to commit DOM, then restore scroll position
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            const addedHeight = el.scrollHeight - prevScrollHeight;
            el.scrollTop = prevScrollTop + addedHeight;
            loadingMore.current = false;
          });
        });
      })();
    }
  }, [onPageChange, onVisiblePagesChange, windowStart, windowEnd]);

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
    // Suppress auto-scroll for 1.5s after navigation to prevent overriding nav scroll
    if (Date.now() - navScrollTime.current < 1500) return;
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
                // Handle quarter/juz markers
                if (word.type === 'quarter') {
                  const juzNum = word.verse_key ? JUZ_START_MAP[word.verse_key] : undefined;
                  if (juzNum) renderedJuzMarkers.current.add(juzNum);
                  const label = juzNum ? `Juz ${juzNum}` : '';
                  return (
                    <div key={`${page.page}-${line.line}-${idx}`} className="w-full flex items-center justify-center gap-3 py-2 my-1" dir="ltr">
                      <div className="flex-1 h-px bg-emerald-300/40 dark:bg-emerald-600/30" />
                      {label && (
                        <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                          {label}
                        </span>
                      )}
                      <span style={{ fontFamily: word.font, fontSize: fontSize * 0.7 }} className="text-emerald-500/60 dark:text-emerald-400/50">
                        {word.char}
                      </span>
                      {label && (
                        <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                          {label}
                        </span>
                      )}
                      <div className="flex-1 h-px bg-emerald-300/40 dark:bg-emerald-600/30" />
                    </div>
                  );
                }

                // Insert standalone juz marker before first word of a juz-start verse
                const juzNum = (word.type === 'word' && word.position === 1 && word.verse_key) ? JUZ_START_MAP[word.verse_key] : undefined;
                const showJuzMarker = juzNum && !renderedJuzMarkers.current.has(juzNum);
                if (showJuzMarker) renderedJuzMarkers.current.add(juzNum);

                const isSpecial = word.type === 'surah_header' || word.type === 'bismillah';
                if (isSpecial) {
                  return (
                    <div key={`${page.page}-${line.line}-${idx}`} data-sura-header={word.type === 'surah_header' ? word.sura : undefined} style={{ display: 'flex', justifyContent: 'center', width: '100%' }}>
                      {showJuzMarker && (
                        <div className="w-full flex items-center justify-center gap-3 py-2 mb-1" dir="ltr">
                          <div className="flex-1 h-px bg-emerald-300/40 dark:bg-emerald-600/30" />
                          <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">Juz {juzNum}</span>
                          <span className="text-emerald-500/60 dark:text-emerald-400/50">❖</span>
                          <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">Juz {juzNum}</span>
                          <div className="flex-1 h-px bg-emerald-300/40 dark:bg-emerald-600/30" />
                        </div>
                      )}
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
                    {showJuzMarker && (
                      <div className="w-full flex items-center justify-center gap-3 py-2 my-1" dir="ltr">
                        <div className="flex-1 h-px bg-emerald-300/40 dark:bg-emerald-600/30" />
                        <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">Juz {juzNum}</span>
                        <span className="text-emerald-500/60 dark:text-emerald-400/50">❖</span>
                        <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">Juz {juzNum}</span>
                        <div className="flex-1 h-px bg-emerald-300/40 dark:bg-emerald-600/30" />
                      </div>
                    )}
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
          visible={labelsActive || window.matchMedia('(min-width: 1024px)').matches}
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
  const wordRef = useRef<HTMLSpanElement>(null);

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

  // Compute tooltip position in fixed coordinates to avoid clipping by overflow containers
  const getTooltipStyle = (): React.CSSProperties => {
    if (!wordRef.current) return { display: 'none' };
    const rect = wordRef.current.getBoundingClientRect();
    const tooltipStyle: React.CSSProperties = {
      position: 'fixed',
      bottom: `${window.innerHeight - rect.top + 2}px`,
      pointerEvents: 'none',
      zIndex: 9999,
      whiteSpace: 'nowrap',
      textAlign: 'center',
      direction: 'ltr',
      fontSize: `${Math.max(11, fontSize * 7)}px`,
      fontFamily: 'system-ui, -apple-system, sans-serif',
      color: '#fff',
      backgroundColor: 'rgba(16, 185, 129, 0.92)',
      padding: '2px 8px',
      borderRadius: '4px',
      lineHeight: 1.3,
      fontWeight: 500,
      boxShadow: '0 2px 6px rgba(0,0,0,0.15)',
    };
    const margin = 80;
    if (rect.left < margin) {
      // Near left edge — align tooltip's left with word's left
      tooltipStyle.left = `${Math.max(4, rect.left)}px`;
    } else if (rect.right > window.innerWidth - margin) {
      // Near right edge — align tooltip's right with word's right
      tooltipStyle.right = `${Math.max(4, window.innerWidth - rect.right)}px`;
    } else {
      // Center tooltip on word
      tooltipStyle.left = `${rect.left + rect.width / 2}px`;
      tooltipStyle.transform = 'translateX(-50%)';
    }
    return tooltipStyle;
  };

  return (
    <span
      ref={wordRef}
      data-verse-key={word.verse_key && word.position === 1 ? word.verse_key : undefined}
      style={{
        position: 'relative',
        display: 'inline-block',
      }}
    >
      {showTooltip && (
        <span style={getTooltipStyle()}>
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
