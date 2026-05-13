import { useMemo, useRef, useCallback, useLayoutEffect } from 'react';
import { groupWordsByLine } from '../api/quran';
import { useQcfFont } from '../hooks/useQcfFont';
import { QcfWord } from './QcfWord';
import { BismillahSvg } from './BismillahSvg';
import { BOOKMARK_COLORS } from '../hooks/useBookmarks';
import type { QcfWordData } from '../api/quran';
import type { BookmarkColor } from '../hooks/useBookmarks';

interface MushafFontPageProps {
  pageNumber: number;
  words: QcfWordData[];
  activeVerseKey: string | null;
  selectedVerseKey: string | null;
  isBookmarked?: (verseKey: string) => boolean;
  getBookmarkColor?: (verseKey: string) => string | undefined;
  onVerseSelect?: (verseKey: string) => void;
  onVerseLongPress?: (verseKey: string) => void;
  /** Surah number that starts on the next page with a combined header */
  nextPageSurahStart?: number;
}

const LINES_PER_PAGE = 15;

// Pages where ALL lines should be center-aligned (Al-Fatiha, Al-Baqarah opener)
const CENTER_ALIGNED_PAGES = new Set([1, 2]);

// Specific lines on specific pages that should be center-aligned (partial/last ayah lines)
// Matches quran.com's pageUtils.ts CENTER_ALIGNED_PAGE_LINES
const CENTER_ALIGNED_PAGE_LINES: Record<number, number[]> = {
  255: [2],       // Ar-Ra'd last ayah
  528: [9],       // Al-Qalam last ayah
  534: [6],       // Ar-Rahman last ayah
  545: [6],       // Al-Mujadila last ayah
  586: [1],       // 'Abasa last ayah
  593: [2],       // Al-Ghashiyah last ayah
  594: [5],       // Al-Fajr last ayah
  600: [10],      // Al-'Adiyat last ayah
  602: [5, 15],   // Quraysh last, Al-Kawthar last
  603: [10, 15],  // An-Nasr last, Al-Masad last
  604: [4, 9, 14, 15], // Al-Ikhlas, Al-Falaq, An-Nas last ayahs
};

function isCenterAlignedLine(pageNumber: number, lineNumber: number): boolean {
  if (CENTER_ALIGNED_PAGES.has(pageNumber)) return true;
  return CENTER_ALIGNED_PAGE_LINES[pageNumber]?.includes(lineNumber) ?? false;
}

/** Group consecutive words by verse key */
function groupByVerse(words: QcfWordData[]): { verseKey: string; words: QcfWordData[] }[] {
  const groups: { verseKey: string; words: QcfWordData[] }[] = [];
  for (const w of words) {
    const last = groups[groups.length - 1];
    if (last && last.verseKey === w.verseKey) {
      last.words.push(w);
    } else {
      groups.push({ verseKey: w.verseKey, words: [w] });
    }
  }
  return groups;
}

/**
 * Renders a single Mushaf page using QCF v2 fonts.
 * Words are grouped by line_number to reconstruct the exact Mushaf layout.
 * No custom surah headers — empty lines are left empty as in the original Mushaf.
 */
export function MushafFontPage({
  pageNumber,
  words,
  activeVerseKey,
  selectedVerseKey,
  isBookmarked,
  getBookmarkColor,
  onVerseSelect,
  onVerseLongPress,
  nextPageSurahStart,
}: MushafFontPageProps) {
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggered = useRef(false);

  const startLongPress = useCallback((verseKey: string) => {
    longPressTriggered.current = false;
    longPressTimer.current = setTimeout(() => {
      longPressTriggered.current = true;
      onVerseLongPress?.(verseKey);
    }, 500);
  }, [onVerseLongPress]);

  const cancelLongPress = useCallback(() => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }, []);

  const pageNumbers = useMemo(() => {
    const pages = new Set(words.map((w) => w.pageNumber));
    return Array.from(pages);
  }, [words]);

  const { isPageFontLoaded } = useQcfFont(pageNumbers);

  const lines = useMemo(() => groupWordsByLine(words), [words]);

  const lineNumbers = useMemo(() => {
    const nums: number[] = [];
    for (let i = 1; i <= LINES_PER_PAGE; i++) nums.push(i);
    return nums;
  }, []);

  const isCenteredPage = pageNumber === 1 || pageNumber === 2;

  // Detect surah header positions: empty line pairs before verse X:1
  const surahHeaders = useMemo(() => {
    const headers = new Map<number, number>(); // lineNum → surah number (for surah name line)
    const bismillahLines = new Set<number>(); // lineNum (for bismillah line)
    const combinedHeaders = new Map<number, number>(); // lineNum → surah (both name+bismillah on one line)
    for (let i = 1; i <= LINES_PER_PAGE; i++) {
      if (lines.has(i) && (lines.get(i)?.length ?? 0) > 0) continue;
      // Empty line — check if next line or line after is the start of a surah (X:1)
      const nextLineWords = lines.get(i + 1);
      const lineAfterWords = lines.get(i + 2);
      if (!nextLineWords || nextLineWords.length === 0) {
        // Two consecutive empty lines: i = surah name, i+1 = bismillah
        if (lineAfterWords && lineAfterWords.length > 0) {
          const firstVerse = lineAfterWords[0].verseKey;
          const [surah, verse] = firstVerse.split(':').map(Number);
          if (verse === 1) {
            headers.set(i, surah);
            if (surah !== 9 && surah !== 1) {
              bismillahLines.add(i + 1);
            }
          }
        }
      } else {
        // Single empty line before content starting with X:1
        // This means the header spans across pages — show both name+bismillah here
        const firstVerse = nextLineWords[0].verseKey;
        const [surah, verse] = firstVerse.split(':').map(Number);
        if (verse === 1 && !bismillahLines.has(i)) {
          combinedHeaders.set(i, surah);
        }
      }
    }
    return { headers, bismillahLines, combinedHeaders };
  }, [lines]);

  const fontReady = words.length > 0 && pageNumbers.every(isPageFontLoaded);
  const linesContainerRef = useRef<HTMLDivElement>(null);

  // Scale lines that overflow their container width
  useLayoutEffect(() => {
    if (!fontReady || !linesContainerRef.current) return;
    const container = linesContainerRef.current;
    const lineEls = container.querySelectorAll<HTMLElement>('.mushaf-font-page__line');
    for (const el of lineEls) {
      // Reset any previous scale
      el.style.transform = '';
      el.style.transformOrigin = '';
      const containerWidth = el.clientWidth;
      const contentWidth = el.scrollWidth;
      if (contentWidth > containerWidth && containerWidth > 0) {
        const scale = containerWidth / contentWidth;
        el.style.transform = `scaleX(${scale})`;
        el.style.transformOrigin = 'right center';
      }
    }
  }, [fontReady, lines]);

  return (
    <div
      className={[
        'mushaf-font-page',
        isCenteredPage ? 'mushaf-font-page--centered' : '',
      ].filter(Boolean).join(' ')}
      data-page={pageNumber}
      style={{ visibility: fontReady ? 'visible' : 'hidden' }}
    >
      {!fontReady && (
        <div className="absolute inset-0 flex items-center justify-center z-10" style={{ visibility: 'visible' }}>
          <div className="w-6 h-6 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
        </div>
      )}
      <div className="mushaf-font-page__lines" ref={linesContainerRef}>
        {lineNumbers.map((lineNum) => {
          const lineWords = lines.get(lineNum);

          if (!lineWords || lineWords.length === 0) {
            const surahNum = surahHeaders.headers.get(lineNum);
            const combinedSurah = surahHeaders.combinedHeaders.get(lineNum);
            if (combinedSurah) {
              // Combined header: show surah name for Tawbah (no bismillah), bismillah for others
              if (combinedSurah === 9) {
                return (
                  <div key={lineNum} className="mushaf-font-page__line mushaf-font-page__line--surah-name">
                    <span className="surah-name-glyph" style={{ fontFamily: 'surahnames', direction: 'ltr' }}>
                      <span>{String(combinedSurah).padStart(3, '0')}</span>
                      <span>surah</span>
                    </span>
                  </div>
                );
              }
              if (combinedSurah === 1) {
                return (
                  <div key={lineNum} className="mushaf-font-page__line mushaf-font-page__line--empty" />
                );
              }
              return (
                <div key={lineNum} className="mushaf-font-page__line mushaf-font-page__line--bismillah">
                  <BismillahSvg />
                </div>
              );
            }
            if (surahNum) {
              // Surah name line: render decorative surah name banner
              return (
                <div key={lineNum} className="mushaf-font-page__line mushaf-font-page__line--surah-name">
                  <span className="surah-name-glyph" style={{ fontFamily: 'surahnames', direction: 'ltr' }}>
                    <span>{String(surahNum).padStart(3, '0')}</span>
                    <span>surah</span>
                  </span>
                </div>
              );
            }
            if (surahHeaders.bismillahLines.has(lineNum)) {
              return (
                <div key={lineNum} className="mushaf-font-page__line mushaf-font-page__line--bismillah">
                  <BismillahSvg />
                </div>
              );
            }
            // Empty line at end of page — if next page starts a new surah, show its name here
            if (nextPageSurahStart && lineNum === LINES_PER_PAGE) {
              return (
                <div key={lineNum} className="mushaf-font-page__line mushaf-font-page__line--surah-name">
                  <span className="surah-name-glyph" style={{ fontFamily: 'surahnames', direction: 'ltr' }}>
                    <span>{String(nextPageSurahStart).padStart(3, '0')}</span>
                    <span>surah</span>
                  </span>
                </div>
              );
            }
            return (
              <div key={lineNum} className="mushaf-font-page__line mushaf-font-page__line--empty" />
            );
          }

          const verseGroups = groupByVerse(lineWords);

          return (
            <div
              key={lineNum}
              className={[
                'mushaf-font-page__line',
                isCenterAlignedLine(pageNumber, lineNum) ? 'mushaf-font-page__line--center-aligned' : '',
              ].filter(Boolean).join(' ')}
              data-line={lineNum}
            >
              {verseGroups.map((group) => {
                const isHighlighted =
                  activeVerseKey === group.verseKey || selectedVerseKey === group.verseKey;
                const bookmarked = isBookmarked?.(group.verseKey);
                const bmColor = getBookmarkColor?.(group.verseKey) as BookmarkColor | undefined;
                const bmHex = bmColor ? BOOKMARK_COLORS[bmColor].hex : undefined;

                return (
                  <span
                    key={`${group.verseKey}:${group.words[0].position}`}
                    className={[
                      'qcf-verse-group',
                      isHighlighted ? 'qcf-verse-group--active' : '',
                      bookmarked && !isHighlighted ? 'qcf-verse-group--bookmarked' : '',
                    ].join(' ')}
                    style={bookmarked && bmHex ? { '--bm-color': bmHex } as React.CSSProperties : undefined}
                    onTouchStart={() => startLongPress(group.verseKey)}
                    onTouchEnd={cancelLongPress}
                    onTouchMove={cancelLongPress}
                    onDoubleClick={() => {
                      onVerseSelect?.(group.verseKey);
                      onVerseLongPress?.(group.verseKey);
                    }}
                  >
                    {group.words.map((word) => (
                      <QcfWord
                        key={`${word.verseKey}:${word.position}`}
                        word={word}
                        isFontLoaded={isPageFontLoaded(word.pageNumber)}
                        isVerseHighlighted={false}
                        onVerseSelect={onVerseSelect}
                      />
                    ))}
                  </span>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
