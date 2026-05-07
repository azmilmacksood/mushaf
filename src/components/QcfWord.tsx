import { memo, useCallback } from 'react';
import { getQcfFontFaceName } from '../api/quran';
import type { QcfWordData } from '../api/quran';

interface QcfWordProps {
  word: QcfWordData;
  isFontLoaded: boolean;
  isHighlighted: boolean;
  isVerseHighlighted: boolean;
  onClick?: (word: QcfWordData) => void;
}

/**
 * Renders a single Quranic word using QCF v2 font glyph.
 * Falls back to plain Uthmani text while font is loading.
 */
export const QcfWord = memo(function QcfWord({
  word,
  isFontLoaded,
  isHighlighted,
  isVerseHighlighted,
  onClick,
}: QcfWordProps) {
  const handleClick = useCallback(() => {
    onClick?.(word);
  }, [word, onClick]);

  const fontFamily = isFontLoaded ? getQcfFontFaceName(word.pageNumber) : undefined;

  // For 'end' type (verse number markers), render differently
  const isEndMarker = word.charType === 'end';

  return (
    <span
      className={[
        'qcf-word',
        isHighlighted ? 'qcf-word--active' : '',
        isVerseHighlighted ? 'qcf-word--verse-active' : '',
        isEndMarker ? 'qcf-word--end-marker' : '',
        !isFontLoaded ? 'qcf-word--fallback' : '',
      ].filter(Boolean).join(' ')}
      style={fontFamily ? { fontFamily: `"${fontFamily}"` } : undefined}
      data-word-location={`${word.verseKey}:${word.position}`}
      data-verse-key={word.verseKey}
      onClick={handleClick}
      role="button"
      tabIndex={-1}
      title={word.translation || word.textUthmani}
    >
      {isFontLoaded ? word.codeV2 : word.textUthmani}
    </span>
  );
});
