import type { DisplayToken } from '../context/RecitationContext';
import { WordToken } from './WordToken';

const LINES_PER_PAGE = 15;

export type MushafLineType =
  | { kind: 'words'; tokens: DisplayToken[] }
  | { kind: 'bismillah' }
  | { kind: 'surahHeader'; surahName: string }
  | { kind: 'surahBismillah'; surahName: string } // combined header + Bismillah (1 line)
  | { kind: 'empty' };

interface MushafPageProps {
  pageNumber: number;
  lineSlots: MushafLineType[];
  activeRecitationIndex: number;
  selectedChapter: number;
  onWordClick: (recitationIndex: number) => void;
  surahName?: string;
  isFontLoaded: boolean;
}

export function MushafPage({
  pageNumber,
  lineSlots,
  activeRecitationIndex,
  selectedChapter,
  onWordClick,
  surahName,
  isFontLoaded,
}: MushafPageProps) {
  // Pad to 15 lines
  const slots: MushafLineType[] = [...lineSlots];
  while (slots.length < LINES_PER_PAGE) slots.push({ kind: 'empty' });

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
        {slots.map((slot, idx) => {
          if (slot.kind === 'empty') {
            return <div key={idx} className="mushaf-line" />;
          }

          if (slot.kind === 'surahHeader') {
            return (
              <div key={idx} className="mushaf-line mushaf-surah-header">
                <div className="surah-header-frame">
                  <span className="surah-header-ornament">❦</span>
                  <span className="surah-header-name">{slot.surahName}</span>
                  <span className="surah-header-ornament">❦</span>
                </div>
              </div>
            );
          }

          if (slot.kind === 'surahBismillah') {
            return (
              <div key={idx} className="mushaf-line mushaf-surah-bismillah-combined">
                <div className="surah-bismillah-combined-inner">
                  <div className="surah-header-frame">
                    <span className="surah-header-ornament">❦</span>
                    <span className="surah-header-name">{slot.surahName}</span>
                    <span className="surah-header-ornament">❦</span>
                  </div>
                  <span className="bismillah-inline">بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ</span>
                </div>
              </div>
            );
          }

          if (slot.kind === 'bismillah') {
            return (
              <div key={idx} className="mushaf-line mushaf-bismillah">
                <span className="bismillah-text">بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ</span>
              </div>
            );
          }

          // kind === 'words'
          return (
            <div key={idx} className="mushaf-line">
              {slot.tokens.map((token, i) => (
                <WordToken
                  key={i}
                  token={token}
                  isActive={token.recitationIndex === activeRecitationIndex}
                  isFontLoaded={isFontLoaded}
                  isFillIn={token.chapterNumber !== selectedChapter}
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
      <div className="h-1.5 bg-gradient-to-r from-amber-800/20 via-amber-800/40 to-amber-800/20" />
    </div>
  );
}
