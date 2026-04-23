import type { DisplayToken } from '../context/RecitationContext';
import { WordToken } from './WordToken';

interface MushafPageProps {
  pageNumber: number;
  lines: Map<number, DisplayToken[]>;
  activeRecitationIndex: number;
  onWordClick: (recitationIndex: number) => void;
  surahName?: string;
  isFontLoaded: boolean;
}

export function MushafPage({
  pageNumber,
  lines,
  activeRecitationIndex,
  onWordClick,
  surahName,
  isFontLoaded,
}: MushafPageProps) {
  const sortedLineNumbers = Array.from(lines.keys()).sort((a, b) => a - b);

  return (
    <div className="mushaf-page mx-auto my-6 bg-amber-50 border-2 border-amber-800/30 rounded-sm shadow-lg max-w-2xl">
      {/* Decorative top border */}
      <div className="h-2 bg-gradient-to-r from-amber-800/20 via-amber-800/40 to-amber-800/20" />

      {/* Page header */}
      <div className="flex items-center justify-between px-6 py-2 border-b border-amber-800/20">
        <span className="text-xs text-amber-800/60 font-sans">{pageNumber}</span>
        {surahName && (
          <span className="text-sm font-arabic text-amber-800/80">{surahName}</span>
        )}
        <span className="text-xs text-amber-800/60 font-sans">Page {pageNumber}</span>
      </div>

      {/* Quran lines */}
      <div className="px-6 py-4 min-h-[28rem]" dir="rtl">
        {sortedLineNumbers.map((lineNum) => {
          const tokens = lines.get(lineNum)!;
          return (
            <div
              key={lineNum}
              className="flex justify-between items-baseline leading-[3.6rem]"
            >
              {tokens.map((token, i) => (
                <WordToken
                  key={i}
                  token={token}
                  isActive={token.recitationIndex === activeRecitationIndex}
                  isFontLoaded={isFontLoaded}
                  onClick={() =>
                    token.recitationIndex !== null && onWordClick(token.recitationIndex)
                  }
                />
              ))}
            </div>
          );
        })}
      </div>

      {/* Decorative bottom border */}
      <div className="h-2 bg-gradient-to-r from-amber-800/20 via-amber-800/40 to-amber-800/20" />
    </div>
  );
}
