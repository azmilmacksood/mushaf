import { useMemo, useCallback } from 'react';
import { groupWordsByLine } from '../api/quran';
import { useQcfFont } from '../hooks/useQcfFont';
import { QcfWord } from './QcfWord';
import type { QcfWordData } from '../api/quran';
import type { WordLocation } from '../hooks/useWordHighlight';

interface MushafFontPageProps {
  pageNumber: number;
  words: QcfWordData[];
  activeWord: WordLocation | null;
  activeVerseKey: string | null;
  selectedVerseKey: string | null;
  onWordClick?: (word: QcfWordData) => void;
}

const LINES_PER_PAGE = 15;

/**
 * Renders a single Mushaf page using QCF v2 fonts.
 * Words are grouped by line_number to reconstruct the exact Mushaf layout.
 */
export function MushafFontPage({
  pageNumber,
  words,
  activeWord,
  activeVerseKey,
  selectedVerseKey,
  onWordClick,
}: MushafFontPageProps) {
  // Determine which pages we need fonts for (usually just one)
  const pageNumbers = useMemo(() => {
    const pages = new Set(words.map((w) => w.pageNumber));
    return Array.from(pages);
  }, [words]);

  const { isPageFontLoaded } = useQcfFont(pageNumbers);

  // Group words by line
  const lines = useMemo(() => groupWordsByLine(words), [words]);

  // Build line numbers array (1 to 15 for a standard Madani page)
  const lineNumbers = useMemo(() => {
    const nums: number[] = [];
    for (let i = 1; i <= LINES_PER_PAGE; i++) nums.push(i);
    return nums;
  }, []);

  const handleWordClick = useCallback((word: QcfWordData) => {
    onWordClick?.(word);
  }, [onWordClick]);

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
              {lineWords.map((word) => {
                const isWordHighlighted = activeWord
                  ? activeWord.verseKey === word.verseKey && activeWord.wordPosition === word.position
                  : false;
                const isVerseHighlighted =
                  activeVerseKey === word.verseKey || selectedVerseKey === word.verseKey;

                return (
                  <QcfWord
                    key={`${word.verseKey}:${word.position}`}
                    word={word}
                    isFontLoaded={isPageFontLoaded(word.pageNumber)}
                    isHighlighted={isWordHighlighted}
                    isVerseHighlighted={isVerseHighlighted}
                    onClick={handleWordClick}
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
