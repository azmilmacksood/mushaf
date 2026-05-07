import { useMemo, useRef, useCallback } from 'react';
import { groupWordsByLine } from '../api/quran';
import { useQcfFont } from '../hooks/useQcfFont';
import { QcfWord } from './QcfWord';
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
  // Detect partial lines: lines where content doesn't fill the full width
  // (last text line before an empty line = end of surah, or last text line on page)
  const partialLines = useMemo(() => {
    const partial = new Set<number>();
    for (let i = 1; i <= LINES_PER_PAGE; i++) {
      const hasContent = lines.has(i) && (lines.get(i)?.length ?? 0) > 0;
      if (!hasContent) continue;
      const nextHasContent = i < LINES_PER_PAGE && lines.has(i + 1) && (lines.get(i + 1)?.length ?? 0) > 0;
      if (!nextHasContent) {
        partial.add(i);
      }
    }
    return partial;
  }, [lines]);
  const fontReady = pageNumbers.every(isPageFontLoaded);

  return (
    <div
      className={[
        'mushaf-font-page',
        isCenteredPage ? 'mushaf-font-page--centered' : '',
      ].filter(Boolean).join(' ')}
      data-page={pageNumber}
      style={{ visibility: fontReady ? 'visible' : 'hidden' }}
    >
      <div className="mushaf-font-page__lines">
        {lineNumbers.map((lineNum) => {
          const lineWords = lines.get(lineNum);

          if (!lineWords || lineWords.length === 0) {
            return (
              <div key={lineNum} className="mushaf-font-page__line mushaf-font-page__line--empty" />
            );
          }

          const verseGroups = groupByVerse(lineWords);

          return (
            <div
              key={lineNum}
              className={`mushaf-font-page__line${partialLines.has(lineNum) ? ' mushaf-font-page__line--partial' : ''}`}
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
          );
        })}
      </div>
    </div>
  );
}
