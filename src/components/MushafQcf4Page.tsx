import { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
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
  const face = new FontFace(qcf4Family(fontName), `url(${qcf4FontUrl(fontName)})`, { display: 'swap' });
  await face.load();
  document.fonts.add(face);
  loadedFonts.add(fontName);
}

// QCF v4 pages are typeset so the densest line of every page is ~16.4em wide, and each
// word glyph already carries its own side bearings. Because word spans never shrink
// (flex-shrink: 0), a justified line can only ever open gaps up, never overlap — so the
// single requirement is that the line's natural ink width fits the column. We therefore
// size the page purely by fitting, rather than guessing a font size from the viewport.
//
// Vertical companion constraint: glyph ink runs taller than the 1.45em line box (stacked
// harakat), so lines need ~2.15em of pitch to clear each other. Measured from a printed
// mushaf rendering at 2.15.
const MIN_LINE_PITCH_EM = 2.15;
// Shave a hair off the width fit to absorb sub-pixel rounding, so a line that fits
// mathematically can never be clipped by a fraction of a pixel.
const WIDTH_FIT_SAFETY = 0.998;
// Lines the typesetting filled edge to edge measure 0.96–1.00 of the column once the
// page is fitted; a surah's closing line, a bismillah or a surah header measures 0.20–0.84.
// Anything at or above this fill is justified, the rest is centred like a printed mushaf.
const JUSTIFY_MIN_FILL = 0.9;
// Never shrink a page below this fraction of its natural size.
const MIN_PAGE_SCALE = 0.5;

const pageCache = new Map<number, Qcf4Page>();

async function loadPageData(pageNumber: number): Promise<Qcf4Page> {
  if (pageCache.has(pageNumber)) return pageCache.get(pageNumber)!;
  const padded = String(pageNumber).padStart(3, '0');
  const res = await fetch(`/data/qcf4/pages/${padded}.json`);
  if (!res.ok) throw new Error(`Failed to load page ${pageNumber}`);
  const data: Qcf4Page = await res.json();
  pageCache.set(pageNumber, data);
  return data;
}

interface MushafQcf4PageProps {
  pageNumber: number;
  activeVerseKey: string | null;
  selectedVerseKey: string | null;
  verseGlowActive?: boolean;
  interactionsEnabled?: boolean;
  reciteHideVerses?: boolean;
  getBookmarkColor?: (verseKey: string) => BookmarkColor | undefined;
  getWordHighlight?: (verseKey: string, position: number) => string | undefined;
  getWordAccuracyColor?: (verseKey: string, position: number) => string | undefined;
  getWordTranslation?: (verseKey: string, position: number) => string | undefined;
  onVerseSelect?: (verseKey: string) => void;
  onVerseLongPress?: (verseKey: string) => void;
}

export function MushafQcf4Page({
  pageNumber,
  activeVerseKey,
  selectedVerseKey,
  verseGlowActive = false,
  interactionsEnabled = true,
  reciteHideVerses = true,
  getBookmarkColor,
  getWordHighlight,
  getWordAccuracyColor,
  getWordTranslation,
  onVerseSelect,
  onVerseLongPress,
}: MushafQcf4PageProps) {
  const [pageData, setPageData] = useState<Qcf4Page | null>(null);
  const [fontsReady, setFontsReady] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [browserZoomed, setBrowserZoomed] = useState(false);

  // Detect browser/PWA pinch-zoom via visualViewport
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => setBrowserZoomed(vv.scale > 1.05);
    vv.addEventListener('resize', onResize);
    onResize();
    return () => vv.removeEventListener('resize', onResize);
  }, []);

  const effectiveInteractions = interactionsEnabled && !browserZoomed;

  useEffect(() => {
    let cancelled = false;
    setFontsReady(false);

    (async () => {
      const [page] = await Promise.all([loadPageData(pageNumber), loadFontMap()]);
      if (cancelled) return;

      // Load the page's main font and the BSML header font
      const fontsToLoad = new Set<string>();
      fontsToLoad.add(page.font);
      for (const line of page.lines) {
        for (const word of line.words) {
          fontsToLoad.add(word.font);
        }
      }
      await Promise.all([...fontsToLoad].map(f => ensureFontLoaded(f)));
      if (cancelled) return;

      setPageData(page);
      setFontsReady(true);
    })();

    return () => { cancelled = true; };
  }, [pageNumber]);

  const highlightKey = activeVerseKey || (verseGlowActive ? selectedVerseKey : null);

  const handleWordClick = useCallback((verseKey: string | undefined) => {
    if (verseKey && onVerseSelect) {
      onVerseSelect(verseKey);
    }
  }, [onVerseSelect]);

  const handleWordLongPress = useCallback((verseKey: string | undefined) => {
    if (verseKey && onVerseLongPress) {
      onVerseLongPress(verseKey);
    }
  }, [onVerseLongPress]);

  // Preload adjacent page fonts
  useEffect(() => {
    const preload = async (pn: number) => {
      if (pn < 1 || pn > 604) return;
      const page = await loadPageData(pn);
      await ensureFontLoaded(page.font);
    };
    preload(pageNumber + 1);
    preload(pageNumber - 1);
  }, [pageNumber]);

  // Size the page so its widest line exactly fills the column.
  //
  // Lines are `justify-content: space-between` flex rows whose words never shrink, so a
  // line can only ever open its gaps wider — words can never overlap. That means the one
  // thing we must guarantee is that a line's natural ink width fits the column, and the
  // largest font size satisfying that is the *best* size, not merely a safe one. The page
  // is scaled as a whole (never per line) so every line stays the same size, which is how
  // a printed mushaf is typeset.
  const appliedScaleRef = useRef(1);
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el || !pageData || !fontsReady) return;

    let disposed = false;
    const range = document.createRange();

    const fit = () => {
      if (disposed) return;
      const current = appliedScaleRef.current;
      const lines = Array.from(el.querySelectorAll<HTMLElement>('.mushaf-qcf4-line'));
      if (lines.length === 0) return;

      let ratio = Infinity;
      let widthRatio = Infinity;
      let fontPx = 0;
      const measured: { line: HTMLElement; ink: number; available: number }[] = [];
      for (const line of lines) {
        const available = line.clientWidth;
        const words = Array.from(line.children) as HTMLElement[];
        if (!available || words.length === 0) continue;

        let natural = 0;
        for (const word of words) {
          const glyph = word.querySelector<HTMLElement>('.mushaf-qcf4-word');
          if (glyph) {
            // Surah headers and the bismillah are full-width blocks, so neither the
            // wrapper nor scrollWidth describes the glyph. A range over the text node
            // measures the ink itself, which is what actually has to fit.
            range.selectNodeContents(glyph);
            natural += range.getBoundingClientRect().width;
            if (!fontPx) fontPx = parseFloat(getComputedStyle(glyph).fontSize) || 0;
          } else {
            natural += word.getBoundingClientRect().width;
          }
        }
        if (natural <= 0) continue;
        measured.push({ line, ink: natural, available });

        // Widths scale linearly with font size, so the scale that makes this line fit
        // exactly is (available / natural) relative to the scale in effect right now.
        ratio = Math.min(ratio, (available * WIDTH_FIT_SAFETY) / natural);
      }
      if (!Number.isFinite(ratio)) return;
      widthRatio = ratio;

      // Filling the width must not let stacked harakat collide between lines.
      if (fontPx > 0 && el.clientHeight > 0) {
        const maxFontPx = el.clientHeight / (lines.length * MIN_LINE_PITCH_EM);
        ratio = Math.min(ratio, maxFontPx / fontPx);
      }

      const next = Math.max(MIN_PAGE_SCALE, current * ratio);
      if (Math.abs(next - current) >= 0.002) {
        appliedScaleRef.current = next;
        el.style.setProperty('--qcf4-page-scale', String(next));
      }

      // A mushaf justifies every line that the typesetting filled edge to edge, and
      // centres only the genuinely short ones (a surah's closing line, a bismillah,
      // a surah header). Ink scales linearly with the font, so the fill each line
      // will have at the scale we just applied is known without re-measuring.
      //
      // When the page is short enough that the line-pitch guard caps the font below
      // the width-optimal size -- iOS Safari, whose toolbars leave far less height
      // than a standalone/PWA window -- every line shrinks by the same factor and a
      // raw fill would put the whole page under the threshold, centring lines that
      // the typesetting had actually filled. Judge each line against the width it
      // would have reached had height not been the binding constraint, so the test
      // means the same thing at any viewport height.
      const applied = appliedScaleRef.current / current;
      const heightLimit = widthRatio > 0 ? Math.min(1, applied / widthRatio) : 1;
      for (const m of measured) {
        const fill = (m.ink * applied) / m.available / heightLimit;
        m.line.style.justifyContent = fill >= JUSTIFY_MIN_FILL ? 'space-between' : 'center';
      }
    };

    // Reset to natural size for the new page before measuring.
    appliedScaleRef.current = 1;
    el.style.setProperty('--qcf4-page-scale', '1');
    fit();

    const observer = new ResizeObserver(() => fit());
    observer.observe(el);
    document.fonts.ready.then(() => fit());

    return () => { disposed = true; observer.disconnect(); };
  }, [pageData, fontsReady]);

  if (!pageData || !fontsReady) {
    return (
      <div className="flex items-center justify-center w-full h-full">
        <div className="w-6 h-6 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // Pages with fewer lines (e.g. Al-Fatiha = 7 lines) get stretched on tall screens
  // Use 'center' for short pages, 'space-evenly' for full 15-line pages
  const lineCount = pageData.lines.length;
  // Pages with only a handful of lines (1–2) sit centred as a block; a full 15-line
  // page spreads its lines down the sheet, including the short-surah pages of Juz 30.
  const isShortPage = lineCount < 12;

  return (
    <div
      ref={containerRef}
      className="mushaf-qcf4-page text-black dark:text-white"
      dir="rtl"
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: isShortPage ? 'center' : 'space-evenly',
        gap: isShortPage ? '4px' : undefined,
        padding: '4px 4px 4px 0',
        boxSizing: 'border-box',
        overflowY: 'hidden',
        overflowX: 'hidden',
        containerType: 'size' as unknown as string,
      } as React.CSSProperties}
    >
      {pageData.lines.map((line) => {
        const hasSpecial = line.words.some(w => w.type === 'surah_header' || w.type === 'bismillah');
        // Every other line starts out justified; the fit effect below re-centres the
        // ones that measure too short to justify. Word counts and page-number ranges
        // used to decide this, which wrongly centred plenty of full-width lines.
        const centered = hasSpecial;
        return (
          <MushafLine
            key={line.line}
            line={line}
            centered={centered}
            highlightKey={highlightKey}
            interactionsEnabled={effectiveInteractions}
            reciteHideVerses={reciteHideVerses}
            getBookmarkColor={getBookmarkColor}
            getWordHighlight={getWordHighlight}
            getWordAccuracyColor={getWordAccuracyColor}
            getWordTranslation={getWordTranslation}
            onWordClick={handleWordClick}
            onWordLongPress={handleWordLongPress}
          />
        );
      })}
    </div>
  );
}

interface MushafLineProps {
  line: Qcf4Line;
  centered: boolean;
  highlightKey: string | null;
  interactionsEnabled: boolean;
  reciteHideVerses: boolean;
  getBookmarkColor?: (verseKey: string) => BookmarkColor | undefined;
  getWordHighlight?: (verseKey: string, position: number) => string | undefined;
  getWordAccuracyColor?: (verseKey: string, position: number) => string | undefined;
  getWordTranslation?: (verseKey: string, position: number) => string | undefined;
  onWordClick: (verseKey: string | undefined) => void;
  onWordLongPress: (verseKey: string | undefined) => void;
}

function MushafLine({ line, centered, highlightKey, interactionsEnabled, reciteHideVerses, getBookmarkColor, getWordHighlight, getWordAccuracyColor, getWordTranslation, onWordClick, onWordLongPress }: MushafLineProps) {
  return (
    <div
      className="mushaf-qcf4-line"
      style={{
        display: 'flex',
        flexDirection: 'row',
        justifyContent: centered ? 'center' : 'space-between',
        alignItems: 'center',
        direction: 'rtl',
        width: '100%',
        flexWrap: 'nowrap',
        gap: 0,
      }}
    >
      {line.words.map((word, idx) => (
        <MushafWord
          key={idx}
          word={word}
          isHighlighted={!!highlightKey && word.verse_key === highlightKey}
          interactionsEnabled={interactionsEnabled}
          reciteHideVerses={reciteHideVerses}
          bookmarkColor={word.verse_key ? getBookmarkColor?.(word.verse_key) : undefined}
          wordHighlight={word.verse_key && word.position != null ? getWordHighlight?.(word.verse_key, word.position) : undefined}
          accuracyColor={word.verse_key && word.position != null ? getWordAccuracyColor?.(word.verse_key, word.position) : undefined}
          wordTranslation={word.verse_key && word.position != null ? getWordTranslation?.(word.verse_key, word.position) : undefined}
          tooltipAlign={idx <= 1 ? 'left' : idx >= line.words.length - 2 ? 'right' : 'center'}
          onClick={onWordClick}
          onLongPress={onWordLongPress}
        />
      ))}
    </div>
  );
}

interface MushafWordProps {
  word: Qcf4Word;
  isHighlighted: boolean;
  interactionsEnabled: boolean;
  reciteHideVerses: boolean;
  bookmarkColor?: BookmarkColor;
  wordHighlight?: string;
  accuracyColor?: string;
  wordTranslation?: string;
  tooltipAlign: 'left' | 'center' | 'right';
  onClick: (verseKey: string | undefined) => void;
  onLongPress: (verseKey: string | undefined) => void;
}

function MushafWord({ word, isHighlighted, interactionsEnabled, reciteHideVerses, bookmarkColor, wordHighlight, accuracyColor, wordTranslation, tooltipAlign, onClick, onLongPress }: MushafWordProps) {
  const isClickable = word.type === 'word' || word.type === 'end';
  const isHeader = word.type === 'surah_header';
  const isBismillah = word.type === 'bismillah';
  const isDecorative = word.type !== 'word'; // headers, bismillah, end markers, quarter markers
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didLongPress = useRef(false);
  const touchHandled = useRef(false); // prevents click from firing after touch
  const touchStartPos = useRef<{ x: number; y: number } | null>(null);

  const cancelLongPress = useCallback(() => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }, []);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (!isClickable || !interactionsEnabled) return;
    didLongPress.current = false;
    touchStartPos.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    longPressTimer.current = setTimeout(() => {
      didLongPress.current = true;
      onLongPress(word.verse_key);
    }, 500);
  }, [isClickable, interactionsEnabled, word.verse_key, onLongPress]);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    // Cancel long press if finger moves more than 10px (user is swiping)
    if (!touchStartPos.current) return;
    const dx = e.touches[0].clientX - touchStartPos.current.x;
    const dy = e.touches[0].clientY - touchStartPos.current.y;
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
      cancelLongPress();
      touchStartPos.current = null;
    }
  }, [cancelLongPress]);

  const handleTouchEnd = useCallback(() => {
    cancelLongPress();
    touchHandled.current = true;
    // Single tap on mobile selects verse (only if no long-press fired and finger didn't move)
    if (!didLongPress.current && touchStartPos.current && isClickable && interactionsEnabled) {
      if (isHighlighted) {
        // Already glowing — open tafsir panel
        onLongPress(word.verse_key);
      } else {
        onClick(word.verse_key);
      }
    }
    touchStartPos.current = null;
  }, [cancelLongPress, isClickable, interactionsEnabled, isHighlighted, onClick, onLongPress, word.verse_key]);

  const lastClickTime = useRef(0);

  // Desktop: single-click selects verse, double-click opens tafsir panel
  // Mobile: only long-press works (handled above)
  const handleClick = useCallback((e: React.MouseEvent) => {
    // Skip if this click was triggered by a touch event (mobile webview fires both)
    if (touchHandled.current) {
      touchHandled.current = false;
      return;
    }
    if (didLongPress.current) {
      didLongPress.current = false;
      return;
    }
    if (!isClickable || !interactionsEnabled) return;
    // Ignore clicks during pinch-zoom (ctrl/meta key held = trackpad pinch)
    if (e.ctrlKey || e.metaKey) return;

    const now = Date.now();
    if (now - lastClickTime.current < 350 && isHighlighted) {
      // Double-click on already highlighted verse → open tafsir/bookmark panel
      lastClickTime.current = 0;
      onLongPress(word.verse_key);
    } else {
      lastClickTime.current = now;
      // First click (desktop or mobile): always just highlight
      if (!isHighlighted) {
        onClick(word.verse_key);
      } else {
        // Single click on already highlighted verse on desktop → open tafsir
        // Use a short delay to allow double-click detection
        setTimeout(() => {
          if (lastClickTime.current === now) {
            onLongPress(word.verse_key);
          }
        }, 350);
      }
    }
  }, [isClickable, interactionsEnabled, isHighlighted, word.verse_key, onClick, onLongPress]);

  const showTooltip = wordHighlight === 'playing' && wordTranslation;

  return (
    <span
      style={{
        position: 'relative',
        display: (isHeader || isBismillah) ? 'block' : 'inline-block',
        width: (isHeader || isBismillah) ? '100%' : undefined,
        // Words must keep their natural width. Without this they were squeezed by
        // flex shrinking on dense lines, which made the glyphs overlap ("chopped").
        flexShrink: 0,
        minWidth: 0,
      }}
    >
      {showTooltip && (
        <span
          style={{
            position: 'absolute',
            bottom: '100%',
            left: 0,
            right: 0,
            display: 'flex',
            justifyContent: tooltipAlign === 'right' ? 'flex-end' : tooltipAlign === 'left' ? 'flex-start' : 'center',
            pointerEvents: 'none',
            zIndex: 10,
            marginBottom: '2px',
          }}
        >
          <span
            style={{
              whiteSpace: 'nowrap',
              textAlign: 'center',
              direction: 'ltr',
              fontSize: '11px',
              fontFamily: 'system-ui, -apple-system, sans-serif',
              color: '#fff',
              backgroundColor: 'rgba(16, 185, 129, 0.92)',
              padding: '2px 8px',
              borderRadius: '4px',
              lineHeight: 1.3,
              fontWeight: 500,
              boxShadow: '0 2px 6px rgba(0,0,0,0.15)',
            }}
          >
            {wordTranslation}
          </span>
        </span>
      )}
      <span
        className={`mushaf-qcf4-word${isHighlighted ? ' mushaf-qcf4-word--highlighted' : ''}`}
        style={{
          fontFamily: `"${qcf4Family(word.font)}"`,
          fontSize: isHeader
            ? 'calc(clamp(1.4em, 8cqw, 5em) * var(--qcf4-page-scale, 1))'
            : 'calc(clamp(1.2em, min(8cqw, 8cqh), 5em) * var(--qcf4-page-scale, 1))',
          lineHeight: 1.45,
          display: (isHeader || isBismillah) ? 'block' : 'inline-block',
          textAlign: (isHeader || isBismillah) ? 'center' : undefined,
          width: (isHeader || isBismillah) ? '100%' : undefined,
          margin: isHeader ? '2px 0' : isBismillah ? '2px 0' : undefined,
          padding: 0,
          borderRadius: '3px',
          cursor: isClickable ? 'pointer' : 'default',
          color: reciteHideVerses && !isDecorative && (!wordHighlight || wordHighlight === 'upcoming' || wordHighlight === 'current') ? 'transparent'
            : wordHighlight === 'correct' ? '#10b981'
            : wordHighlight === 'stuck' ? '#10b981'
            : wordHighlight === 'playing' ? '#10b981'
            : wordHighlight === 'revealed' ? (accuracyColor ?? '#9ca3af')
            : (!reciteHideVerses && isHighlighted) ? '#10b981'
            : bookmarkColor ? BOOKMARK_COLORS[bookmarkColor].hex
            : undefined,
          animation: wordHighlight === 'stuck' ? 'blink 0.6s ease-in-out infinite' : undefined,
          transition: reciteHideVerses ? undefined : 'color 0.3s',
          WebkitUserSelect: 'none',
          userSelect: 'none',
        }}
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
