import type { VerseState } from '../context/RecitationContext';
import { WordToken } from './WordToken';

interface VerseCardProps {
  verse: VerseState;
  verseIdx: number;
  expectedGlobalIndex: number;
  globalIndex: (verseIdx: number, wordIdx: number) => number;
  onWordClick: (globalIndex: number) => void;
}

export function VerseCard({
  verse,
  verseIdx,
  expectedGlobalIndex,
  globalIndex,
  onWordClick,
}: VerseCardProps) {
  return (
    <div className="mb-6 leading-loose" dir="rtl">
      <div className="flex flex-wrap gap-x-1 gap-y-2 items-baseline justify-end font-arabic text-2xl">
        {verse.words.map((word, wordIdx) => {
          const gi = globalIndex(verseIdx, wordIdx);
          return (
            <WordToken
              key={wordIdx}
              arabic={word.arabic}
              revealed={word.revealed}
              isNext={gi === expectedGlobalIndex}
              onClick={() => onWordClick(gi)}
            />
          );
        })}
        {/* Verse number medallion */}
        <span className="inline-flex items-center justify-center w-8 h-8 ml-2 rounded-full bg-emerald-700 text-white text-sm font-sans shrink-0">
          {verse.ayah.numberInSurah}
        </span>
      </div>
    </div>
  );
}
