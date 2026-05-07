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

/** Groups consecutive words on a line by verse key for continuous highlighting */
function groupByVerse(words: QcfWordData[]): { verseKey: string; words: QcfWordData[] }[] {
  const groups: { verseKey: string; words: QcfWordData[] }[] = [];
  for (const word of words) {
    const last = groups[groups.length - 1];
    if (last && last.verseKey === word.verseKey) {
      last.words.push(word);
    } else {
      groups.push({ verseKey: word.verseKey, words: [word] });
    }
  }
  return groups;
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

          const verseGroups = groupByVerse(lineWords);

          return (
            <div key={lineNum} className="mushaf-font-page__line" data-line={lineNum}>
              {verseGroups.map((group, gi) => {
                const isHighlighted =
                  activeVerseKey === group.verseKey || selectedVerseKey === group.verseKey;

                return (
                  <span
                    key={`${group.verseKey}-${gi}`}
                    className={`mushaf-font-page__verse-group${isHighlighted ? ' mushaf-font-page__verse-group--active' : ''}`}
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

      <div className="mushaf-font-page__footer">
        <span className="mushaf-font-page__page-number">{pageNumber}</span>
      </div>
    </div>
  );
}
