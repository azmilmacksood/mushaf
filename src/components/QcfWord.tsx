import { memo } from 'react';
import { getQcfFontFaceName } from '../api/quran';
import type { QcfWordData } from '../api/quran';

interface QcfWordProps {
  word: QcfWordData;
  isFontLoaded: boolean;
  isVerseHighlighted: boolean;
  mergeLeft?: boolean;
  mergeRight?: boolean;
  onVerseSelect?: (verseKey: string) => void;
}

/**
 * Renders a single Quranic word using QCF v2 font glyph.
 * Falls back to plain Uthmani text while font is loading.
 */
export const QcfWord = memo(function QcfWord({
  word,
  isFontLoaded,
  isVerseHighlighted,
  mergeLeft,
  mergeRight,
  onVerseSelect,
}: QcfWordProps) {
  const fontFamily = isFontLoaded ? getQcfFontFaceName(word.pageNumber) : undefined;
  const isEndMarker = word.charType === 'end';

  return (
    <span
      className={[
        'qcf-word',
        isVerseHighlighted ? 'qcf-word--verse-active' : '',
        mergeLeft ? 'qcf-word--merge-left' : '',
        mergeRight ? 'qcf-word--merge-right' : '',
        isEndMarker ? 'qcf-word--end-marker' : '',
        !isFontLoaded ? 'qcf-word--fallback' : '',
      ].filter(Boolean).join(' ')}
      style={fontFamily ? { fontFamily: `"${fontFamily}"` } : undefined}
      data-verse-key={word.verseKey}
      onClick={() => onVerseSelect?.(word.verseKey)}
      role="button"
      tabIndex={-1}
      title={word.translation || word.textUthmani}
    >
      {isFontLoaded ? word.codeV2 : word.textUthmani}
    </span>
  );
});
