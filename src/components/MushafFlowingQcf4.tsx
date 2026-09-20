import { useState, useEffect, useCallback, useRef, memo } from 'react';
import { flushSync } from 'react-dom';
import { ReciteButton, ReciteFab } from './ReciteFab';
import type { BookmarkColor } from '../hooks/useBookmarks';
import { BOOKMARK_COLORS } from '../hooks/useBookmarks';
import { qcf4Family, qcf4FontUrl } from '../utils/qcf4Fonts';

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
  try {
    const face = new FontFace(qcf4Family(fontName), `url(${qcf4FontUrl(fontName)})`, { display: 'swap' });
    await face.load();
    document.fonts.add(face);
    loadedFonts.add(fontName);
  } catch {
    // Font load failed — leave it unmarked so a later render can retry.
  }
}

const TOTAL_PAGES = 604;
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
  navVersion?: number;
  activeVerseKey?: string | null;
  activeSurahName?: string;
  selectedVerseKey: string | null;
  verseGlowActive?: boolean;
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
  onVisiblePagesChange?: (pages: number[]) => void;
  onOpenStudy?: () => void;
  audioPlaying?: boolean;
  reciting?: boolean;
  reciteConnecting?: boolean;
  reciteEnabled?: boolean;
  alwaysHighlightNavigationLabels?: boolean;
}

export function MushafFlowingQcf4({
  initialPage,
  navVersion = 0,
  activeVerseKey = null,
  activeSurahName,
  selectedVerseKey,
  verseGlowActive = false,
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
  onVisiblePagesChange,
  onOpenStudy,
  audioPlaying = false,
  reciting = false,
  reciteConnecting = false,
  reciteEnabled = false,
  alwaysHighlightNavigationLabels = false,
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
  const windowStartRef = useRef(0);
  const windowEndRef = useRef(0);
  const [loading, setLoading] = useState(true);
  const [labelsActive, setLabelsActive] = useState(false);
  const [fontSize, setFontSize] = useState(() => {
    try { const v = localStorage.getItem('flowingFontSize'); if (v) return parseFloat(v) || 1.6; } catch { /* ignore */ }
    return 1.6;
  });
  const [displaySurahName, setDisplaySurahName] = useState(activeSurahName ?? '');
  const labelsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigationLabelsActive = alwaysHighlightNavigationLabels || labelsActive;
  const containerRef = useRef<HTMLDivElement>(null);
  const currentVisiblePage = useRef(initialPage);
  const pinchStartDist = useRef<number | null>(null);
  const pinchStartFontSize = useRef(fontSize);
  const loadingMore = useRef(false);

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
  const resizingRef = useRef(false);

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

    let resizeTimer: ReturnType<typeof setTimeout> | null = null;

    const handleResize = () => {
      // Debounce: only act after resize events stop for 300ms
      resizingRef.current = true;
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        resizingRef.current = false;
        const verseKey = topVisibleVerseRef.current;
        if (!verseKey) return;
        const target = el.querySelector(`[data-verse-key="${verseKey}"]`) as HTMLElement | null;
        if (target) {
          el.scrollTop = target.offsetTop - 20;
        }
      }, 300);
    };

    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      if (resizeTimer) clearTimeout(resizeTimer);
    };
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
  const navTargetPage = useRef(initialPage);
  const navTargetVerseKey = useRef(selectedVerseKey);
  useEffect(() => {
    let cancelled = false;
    const targetPage = initialPage;
    navTargetPage.current = targetPage;
    navTargetVerseKey.current = selectedVerseKey;

    // Reset everything on navigation
    setPages([]);
    setLoading(true);
    loadingMore.current = false;

    // Load target page ± 2 (up to 5 pages centered on target)
    const start = Math.max(1, targetPage - 2);
    const end = Math.min(TOTAL_PAGES, targetPage + 2);
    windowStartRef.current = start;
    windowEndRef.current = end;

    (async () => {
      const loaded = await loadPages(start, end);
      if (cancelled) return;
      setPages(loaded);
      setLoading(false);

      // Scroll to target after React commits
      setTimeout(() => {
        if (cancelled) return;
        const el = containerRef.current;
        if (!el) return;
        const verseKey = navTargetVerseKey.current;
        let scrollEl: Element | null = null;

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

        navScrollTime.current = Date.now();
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

  // ─── Scroll handler: track visible page + load more pages ────────────────────
  const handleScroll = useCallback(() => {
    const el = containerRef.current;
    if (!el || loadingMore.current) return;

    updateTopVisibleVerse();

    // Suppress all expansion during resize/orientation change
    if (resizingRef.current) return;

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

    // Suppress expansion for 2s after navigation
    if (Date.now() - navScrollTime.current < 2000) return;

    // Near bottom → append pages
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 1500 && windowEndRef.current < TOTAL_PAGES) {
      loadingMore.current = true;
      const wEnd = windowEndRef.current;
      const nextEnd = Math.min(TOTAL_PAGES, wEnd + 3);
      (async () => {
        const newPages = await loadPages(wEnd + 1, nextEnd);
        windowEndRef.current = nextEnd;
        setPages(prev => {
          const existing = new Set(prev.map(p => p.page));
          return [...prev, ...newPages.filter(p => !existing.has(p.page))];
        });
        loadingMore.current = false;
      })();
    }

    // Near top → prepend pages
    if (el.scrollTop < 1500 && windowStartRef.current > 1) {
      loadingMore.current = true;
      const wStart = windowStartRef.current;
      const newStart = Math.max(1, wStart - 3);
      (async () => {
        const newPages = await loadPages(newStart, wStart - 1);
        const prevScrollHeight = el.scrollHeight;
        windowStartRef.current = newStart;
        // Use flushSync so DOM updates and scroll correction happen in same frame
        flushSync(() => {
          setPages(prev => {
            const existing = new Set(prev.map(p => p.page));
            return [...newPages.filter(p => !existing.has(p.page)), ...prev];
          });
        });
        const addedHeight = el.scrollHeight - prevScrollHeight;
        if (addedHeight > 0) {
          el.scrollTop += addedHeight;
        }
        loadingMore.current = false;
      })();
    }
  }, [onPageChange, onVisiblePagesChange]); // eslint-disable-line react-hooks/exhaustive-deps

  const interactionsEnabled = !reciting;

  // Only show verse selection highlight while glow is active (fades after timeout)
  const effectiveSelectedVerseKey = verseGlowActive ? selectedVerseKey : null;

  // Verse-by-verse playback has no active word marker, so keep its active verse
  // centered as playback advances through the flowing reader.
  useEffect(() => {
    if (!audioPlaying || !activeVerseKey) return;
    const container = containerRef.current;
    const verse = container?.querySelector(`[data-verse-key="${activeVerseKey}"]`) as HTMLElement | null;
    if (!container || !verse) return;

    const containerRect = container.getBoundingClientRect();
    const verseRect = verse.getBoundingClientRect();
    const topBoundary = containerRect.top + containerRect.height * 0.25;
    const bottomBoundary = containerRect.bottom - containerRect.height * 0.25;
    if (verseRect.top >= topBoundary && verseRect.bottom <= bottomBoundary) return;

    const offset = verseRect.top - containerRect.top + container.scrollTop
      - (containerRect.height / 2) + (verseRect.height / 2);
    container.scrollTo({ top: Math.max(0, offset), behavior: 'smooth' });
  }, [activeVerseKey, audioPlaying, pages]);

  // Auto-scroll: when playing word moves to a new line, show tooltip first then scroll smoothly
  const lastPlayingTop = useRef<number>(-9999);
  const scrollAnimRef = useRef<number | null>(null);
  const scrollDelayRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!audioPlaying && !reciting) {
      lastPlayingTop.current = -9999;
      if (scrollAnimRef.current) { cancelAnimationFrame(scrollAnimRef.current); scrollAnimRef.current = null; }
      if (scrollDelayRef.current) { clearTimeout(scrollDelayRef.current); scrollDelayRef.current = null; }
      return;
    }
    // Suppress auto-scroll for 1.5s after navigation
    if (Date.now() - navScrollTime.current < 1500) return;
    const el = containerRef.current;
    if (!el) return;
    const playingEl = el.querySelector('[data-playing="true"]') as HTMLElement | null;
    if (!playingEl) return;

    // Detect line change: word's top position relative to container scroll
    // Use the parent span (position:relative wrapper) to get the actual line position
    const wrapper = playingEl.parentElement;
    if (!wrapper) return;
    const wordAbsoluteTop = wrapper.getBoundingClientRect().top + el.scrollTop;
    // Same line if within 5px (accounts for sub-pixel rendering)
    if (Math.abs(wordAbsoluteTop - lastPlayingTop.current) < 5) return;
    lastPlayingTop.current = wordAbsoluteTop;

    // Cancel any in-progress animation/delay
    if (scrollAnimRef.current) { cancelAnimationFrame(scrollAnimRef.current); scrollAnimRef.current = null; }
    if (scrollDelayRef.current) { clearTimeout(scrollDelayRef.current); scrollDelayRef.current = null; }

    // Short delay: let tooltip appear on the new line first
    scrollDelayRef.current = setTimeout(() => {
      const containerRect = el.getBoundingClientRect();
      const wordRect = (wrapper).getBoundingClientRect();
      const wordCenter = wordRect.top + wordRect.height / 2;
      const containerCenter = containerRect.top + containerRect.height / 2;
      const totalOffset = wordCenter - containerCenter;

      // Only scroll if word is not already near center
      if (Math.abs(totalOffset) < 30) return;

      // Smooth linear scroll over ~1200ms — gentle constant speed
      const duration = 1200;
      const startTime = performance.now();
      const startScroll = el.scrollTop;
      const animate = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(elapsed / duration, 1);
        el.scrollTop = startScroll + totalOffset * progress;
        if (progress < 1) {
          scrollAnimRef.current = requestAnimationFrame(animate);
        } else {
          scrollAnimRef.current = null;
        }
      };
      scrollAnimRef.current = requestAnimationFrame(animate);
    }, 300);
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
      <div className="relative z-20 h-6 shrink-0 w-full leading-none">
        <button
          type="button"
          data-corner-btn
          aria-label={`Open Surah selection${displaySurahName ? `, current Surah ${displaySurahName}` : ''}`}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); onToggleSidebar?.('surah'); }}
          className="group absolute left-0 top-0 z-10 flex h-12 w-[45%] touch-manipulation items-start justify-start px-1 pt-1 cursor-pointer"
        >
          <span
            className={[
              'flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium transition-all duration-500 ease-in-out group-active:scale-95',
              navigationLabelsActive
                ? alwaysHighlightNavigationLabels
                  ? 'bg-emerald-500/30 dark:bg-emerald-500/35 backdrop-blur-sm text-emerald-600 dark:text-emerald-300 shadow-[0_0_8px_rgba(16,185,129,0.4)] group-hover:bg-emerald-500/35 dark:group-hover:bg-emerald-500/40'
                  : 'bg-emerald-500/25 dark:bg-emerald-500/30 backdrop-blur-sm text-emerald-700 dark:text-emerald-300 group-hover:bg-emerald-500/35 dark:group-hover:bg-emerald-500/40'
                : 'bg-transparent text-gray-500 dark:text-gray-400',
            ].join(' ')}
            data-navigation-label-highlighted={navigationLabelsActive}
          >
            <span>{displaySurahName}</span>
            <svg xmlns="http://www.w3.org/2000/svg" className={`w-3 h-3 transition-opacity duration-500 ease-in-out ${navigationLabelsActive ? 'opacity-60' : 'opacity-0'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          </span>
        </button>
        <button
          type="button"
          data-corner-btn
          aria-label={`Open Juz selection, current Juz ${juzNumber}`}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); onToggleSidebar?.('juz'); }}
          className="group absolute right-0 top-0 z-10 flex h-12 w-[45%] touch-manipulation items-start justify-end px-1 pt-1 cursor-pointer"
        >
          <span
            className={[
              'flex flex-row-reverse items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium transition-all duration-500 ease-in-out group-active:scale-95',
              navigationLabelsActive
                ? alwaysHighlightNavigationLabels
                  ? 'bg-emerald-500/30 dark:bg-emerald-500/35 backdrop-blur-sm text-emerald-600 dark:text-emerald-300 shadow-[0_0_8px_rgba(16,185,129,0.4)] group-hover:bg-emerald-500/35 dark:group-hover:bg-emerald-500/40'
                  : 'bg-emerald-500/25 dark:bg-emerald-500/30 backdrop-blur-sm text-emerald-700 dark:text-emerald-300 group-hover:bg-emerald-500/35 dark:group-hover:bg-emerald-500/40'
                : 'bg-transparent text-gray-500 dark:text-gray-400',
            ].join(' ')}
            data-navigation-label-highlighted={navigationLabelsActive}
          >
            <span>Juz {juzNumber}</span>
            <svg xmlns="http://www.w3.org/2000/svg" className={`w-3 h-3 transition-opacity duration-500 ease-in-out ${navigationLabelsActive ? 'opacity-60' : 'opacity-0'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          </span>
        </button>
      </div>

      {/* Scrollable flowing content */}
      <div
        ref={containerRef}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-6 pb-16 select-none scrollbar-hide"
        dir="rtl"
        onScroll={handleScroll}
        onClick={showLabels}
        style={{ wordBreak: 'break-word', textAlign: 'justify', textAlignLast: 'center', unicodeBidi: 'bidi-override', overscrollBehavior: 'contain', touchAction: 'pan-y' }}
      >
        {pages.map(page => (
          <span key={page.page} data-page={page.page} className="flowing-page">
            {page.lines.map(line =>
              line.words.map((word, idx) => {
                // Skip quarter markers (hizb ornaments) — not rendered in flowing mode
                if (word.type === 'quarter') return null;

                const isSpecial = word.type === 'surah_header' || word.type === 'bismillah';
                if (isSpecial) {
                  return (
                    <div key={`${page.page}-${line.line}-${idx}`} data-sura-header={word.type === 'surah_header' ? word.sura : undefined} style={{ display: 'flex', justifyContent: 'center', width: '100%' }}>
                      <FlowingWord
                        word={word}
                        fontSize={fontSize}
                        selectedVerseKey={effectiveSelectedVerseKey}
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
                      selectedVerseKey={effectiveSelectedVerseKey}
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

      {onOpenStudy && (
        <button
          type="button"
          onClick={onOpenStudy}
          className={[
            'fixed bottom-24 right-8 z-40 w-12 h-12 rounded-full border border-gray-200 dark:border-stone-600 bg-white/95 dark:bg-stone-800/95 text-emerald-600 dark:text-emerald-400 shadow-lg backdrop-blur-sm flex items-center justify-center active:scale-95 transition-all duration-500 ease-in-out',
            labelsActive || window.matchMedia('(min-width: 1024px)').matches ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none',
          ].join(' ')}
          aria-label="Open translation, tafsir, and AI study tools"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5A7.47 7.47 0 003 6.5v13A7.47 7.47 0 017.5 18c1.746 0 3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5A7.47 7.47 0 0121 6.5v13A7.47 7.47 0 0016.5 18c-1.746 0-3.332.477-4.5 1.253" />
          </svg>
        </button>
      )}

      {/* FAB */}
      {onPlay && (
        <ReciteFab
          visible={labelsActive || window.matchMedia('(min-width: 1024px)').matches}
          audioPlaying={audioPlaying}
          onPlay={onPlay}
          onStop={onPause ?? (() => {})}
        />
      )}
      {reciteEnabled && onReciteStart && onReciteStop && (
        <ReciteButton
          visible={labelsActive || window.matchMedia('(min-width: 1024px)').matches}
          reciting={reciting}
          connecting={reciteConnecting}
          onStart={onReciteStart}
          onStop={onReciteStop}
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

function FlowingWordInner({ word, fontSize, selectedVerseKey, interactionsEnabled, reciteHideVerses, bookmarkColor, wordHighlight, accuracyColor, wordTranslation, onVerseSelect, onVerseLongPress }: FlowingWordProps) {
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

  // Use RAF loop to keep tooltip positioned correctly during scroll animations
  const tooltipRef = useRef<HTMLSpanElement>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!showTooltip) {
      if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
      return;
    }
    const updatePosition = () => {
      const wordEl = wordRef.current;
      const tipEl = tooltipRef.current;
      if (wordEl && tipEl) {
        const rect = wordEl.getBoundingClientRect();
        tipEl.style.bottom = `${window.innerHeight - rect.top + 2}px`;
        const margin = 80;
        // Reset positioning
        tipEl.style.left = '';
        tipEl.style.right = '';
        tipEl.style.transform = '';
        if (rect.left < margin) {
          tipEl.style.left = `${Math.max(4, rect.left)}px`;
        } else if (rect.right > window.innerWidth - margin) {
          tipEl.style.right = `${Math.max(4, window.innerWidth - rect.right)}px`;
        } else {
          tipEl.style.left = `${rect.left + rect.width / 2}px`;
          tipEl.style.transform = 'translateX(-50%)';
        }
      }
      rafRef.current = requestAnimationFrame(updatePosition);
    };
    rafRef.current = requestAnimationFrame(updatePosition);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [showTooltip]);

  const tooltipBaseStyle: React.CSSProperties = {
    position: 'fixed',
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
        <span ref={tooltipRef} style={tooltipBaseStyle}>
          {wordTranslation}
        </span>
      )}
      <span
        style={{
          fontFamily: `"${qcf4Family(word.font)}"`,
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

const FlowingWord = memo(FlowingWordInner, (prev, next) => {
  // Only re-render when props that affect visual output change
  return (
    prev.word === next.word &&
    prev.fontSize === next.fontSize &&
    prev.interactionsEnabled === next.interactionsEnabled &&
    prev.reciteHideVerses === next.reciteHideVerses &&
    prev.bookmarkColor === next.bookmarkColor &&
    prev.wordHighlight === next.wordHighlight &&
    prev.accuracyColor === next.accuracyColor &&
    prev.wordTranslation === next.wordTranslation &&
    // Only care about selectedVerseKey if this word belongs to the selected or previously-selected verse
    (prev.selectedVerseKey === next.selectedVerseKey ||
      (prev.word.verse_key !== prev.selectedVerseKey && prev.word.verse_key !== next.selectedVerseKey))
  );
});
