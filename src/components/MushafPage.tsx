import type { DisplayToken } from '../context/RecitationContext';
import { WordToken } from './WordToken';

const LINES_PER_PAGE = 15;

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
  // Build the full 15-line grid; empty slots stay empty
  const lineSlots: (DisplayToken[] | null)[] = [];
  for (let i = 1; i <= LINES_PER_PAGE; i++) {
    lineSlots.push(lines.get(i) ?? null);
  }

  return (
    <div className="mushaf-page mx-auto my-6 bg-amber-50 border border-amber-800/30 shadow-lg">
      {/* Decorative top border */}
      <div className="h-1.5 bg-gradient-to-r from-amber-800/20 via-amber-800/40 to-amber-800/20" />

      {/* Page header */}
      <div className="flex items-center justify-between px-4 py-1.5 border-b border-amber-800/15">
        <span className="text-[10px] text-amber-800/50 font-sans">{pageNumber}</span>
        {surahName && (
          <span className="text-xs font-arabic text-amber-800/70">{surahName}</span>
        )}
        <span className="text-[10px] text-amber-800/50 font-sans">Page {pageNumber}</span>
      </div>

      {/* 15-line Mushaf grid */}
      <div className="mushaf-lines" dir="rtl">
        {lineSlots.map((tokens, idx) => (
          <div key={idx} className="mushaf-line">
            {tokens
              ? tokens.map((token, i) => (
                  <WordToken
                    key={i}
                    token={token}
                    isActive={token.recitationIndex === activeRecitationIndex}
                    isFontLoaded={isFontLoaded}
                    onClick={() =>
                      token.recitationIndex !== null && onWordClick(token.recitationIndex)
                    }
                  />
                ))
              : null}
          </div>
        ))}
      </div>

      {/* Decorative bottom border */}
      <div className="h-1.5 bg-gradient-to-r from-amber-800/20 via-amber-800/40 to-amber-800/20" />
    </div>
  );
}
