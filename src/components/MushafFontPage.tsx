import { useMemo, useRef, useCallback } from 'react';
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
}

const LINES_PER_PAGE = 15;

// Surah 9 (At-Tawbah) has no Bismillah
const NO_BISMILLAH_SURAH = 9;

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

/** Detect which surahs start on this page by finding verse X:1 */
function detectSurahStarts(words: QcfWordData[]): { surahNumber: number; lineNumber: number }[] {
  const starts: { surahNumber: number; lineNumber: number }[] = [];
  const seen = new Set<number>();
  for (const w of words) {
    const [surah, ayah] = w.verseKey.split(':').map(Number);
    if (ayah === 1 && w.position === 1 && !seen.has(surah)) {
      seen.add(surah);
      starts.push({ surahNumber: surah, lineNumber: w.lineNumber });
    }
  }
  return starts;
}

/** Surah header component with decorative name and bismillah */
function SurahHeader({ surahNumber }: { surahNumber: number }) {
  // Format surah number as 3-digit string for the surahnames font
  const surahCode = String(surahNumber).padStart(3, '0');
  const showBismillah = surahNumber !== NO_BISMILLAH_SURAH && surahNumber !== 1;

  return (
    <div className="mushaf-font-page__surah-header">
      <span className="surah-header__name">{surahCode}</span>
      {showBismillah && (
        <div className="surah-header__bismillah">
          <BismillahSvg />
        </div>
      )}
    </div>
  );
}

/**
 * Renders a single Mushaf page using QCF v2 fonts.
 * Words are grouped by line_number to reconstruct the exact Mushaf layout.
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

  // Filter words to only those belonging to this page (API may include spill-over words from next page)
  const pageWords = useMemo(
    () => words.filter((w) => w.pageNumber === pageNumber),
    [words, pageNumber],
  );

  const lines = useMemo(() => groupWordsByLine(pageWords), [pageWords]);

  const lineNumbers = useMemo(() => {
    const nums: number[] = [];
    for (let i = 1; i <= LINES_PER_PAGE; i++) nums.push(i);
    return nums;
  }, []);

  const surahStarts = useMemo(() => detectSurahStarts(pageWords), [pageWords]);

  // Map: lineNumber → surahNumber (surah header appears BEFORE the first text line of that surah)
  const surahHeaderBeforeLine = useMemo(() => {
    const map = new Map<number, number>();
    for (const s of surahStarts) {
      map.set(s.lineNumber, s.surahNumber);
    }
    return map;
  }, [surahStarts]);

  // Identify which lines are "consumed" by a surah header
  // Empty lines immediately preceding the surah's first text line are header space
  const headerLines = useMemo(() => {
    const consumed = new Set<number>();
    for (const s of surahStarts) {
      // Lines before s.lineNumber that are empty belong to the header
      for (let l = s.lineNumber - 1; l >= 1; l--) {
        if (!lines.has(l) || lines.get(l)!.length === 0) {
          consumed.add(l);
        } else {
          break;
        }
      }
    }
    return consumed;
  }, [surahStarts, lines]);

  const isCenteredPage = pageNumber === 1 || pageNumber === 2;
  const fontReady = pageNumbers.every(isPageFontLoaded);

  return (
    <div
      className={`mushaf-font-page${isCenteredPage ? ' mushaf-font-page--centered' : ''}`}
      data-page={pageNumber}
      style={{ visibility: fontReady ? 'visible' : 'hidden' }}
    >
      <div className="mushaf-font-page__lines">
        {lineNumbers.map((lineNum) => {
          // Skip lines consumed by surah header
          if (headerLines.has(lineNum)) return null;

          const surahNumber = surahHeaderBeforeLine.get(lineNum);
          const lineWords = lines.get(lineNum);

          if (!lineWords || lineWords.length === 0) {
            return (
              <div key={lineNum}>
                {surahNumber && <SurahHeader surahNumber={surahNumber} />}
                <div className="mushaf-font-page__line mushaf-font-page__line--empty" />
              </div>
            );
          }

          const verseGroups = groupByVerse(lineWords);

          return (
            <div key={lineNum}>
              {surahNumber && <SurahHeader surahNumber={surahNumber} />}
              <div className="mushaf-font-page__line" data-line={lineNum}>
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
                      style={bookmarked && !isHighlighted && bmHex ? { '--bm-color': bmHex } as React.CSSProperties : undefined}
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
            </div>
          );
        })}
      </div>
    </div>
  );
}
