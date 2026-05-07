import { useMemo } from 'react';
import { groupWordsByLine } from '../api/quran';
import { useQcfFont } from '../hooks/useQcfFont';
import { QcfWord } from './QcfWord';
import type { QcfWordData } from '../api/quran';

interface MushafFontPageProps {
  pageNumber: number;
  words: QcfWordData[];
  activeVerseKey: string | null;
  selectedVerseKey: string | null;
  onVerseSelect?: (verseKey: string) => void;
}

const LINES_PER_PAGE = 15;

/**
 * Renders a single Mushaf page using QCF v2 fonts.
 * Words are grouped by line_number to reconstruct the exact Mushaf layout.
 */
export function MushafFontPage({
  pageNumber,
  words,
  activeVerseKey,
  selectedVerseKey,
  onVerseSelect,
}: MushafFontPageProps) {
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

  return (
    <div className="mushaf-font-page" data-page={pageNumber}>
      <div className="mushaf-font-page__lines">
        {lineNumbers.map((lineNum) => {
          const lineWords = lines.get(lineNum);
          if (!lineWords || lineWords.length === 0) {
            return <div key={lineNum} className="mushaf-font-page__line mushaf-font-page__line--empty" />;
          }

          return (
            <div key={lineNum} className="mushaf-font-page__line" data-line={lineNum}>
              {lineWords.map((word, idx) => {
                const isVerseHighlighted =
                  activeVerseKey === word.verseKey || selectedVerseKey === word.verseKey;
                // Check if adjacent words (prev/next) are also highlighted for merging
                const prevHighlighted = idx > 0 &&
                  (activeVerseKey === lineWords[idx - 1].verseKey || selectedVerseKey === lineWords[idx - 1].verseKey);
                const nextHighlighted = idx < lineWords.length - 1 &&
                  (activeVerseKey === lineWords[idx + 1].verseKey || selectedVerseKey === lineWords[idx + 1].verseKey);

                return (
                  <QcfWord
                    key={`${word.verseKey}:${word.position}`}
                    word={word}
                    isFontLoaded={isPageFontLoaded(word.pageNumber)}
                    isVerseHighlighted={isVerseHighlighted}
                    mergeLeft={isVerseHighlighted && prevHighlighted}
                    mergeRight={isVerseHighlighted && nextHighlighted}
                    onVerseSelect={onVerseSelect}
                  />
                );
              })}
            </div>
          );
        })}
      </div>

      <div className="mushaf-font-page__footer">
        <span className="mushaf-font-page__page-number">{pageNumber}</span>
      </div>
    </div>
  );
}
