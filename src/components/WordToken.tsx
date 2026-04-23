import type { DisplayToken } from '../context/RecitationContext';
import { getQcfFontFamily } from '../hooks/useQcfFont';

interface WordTokenProps {
  token: DisplayToken;
  isActive: boolean;
  isFontLoaded: boolean;
  onClick: () => void;
}

export function WordToken({ token, isActive, isFontLoaded, onClick }: WordTokenProps) {
  const fontFamily = getQcfFontFamily(token.page_number);
  const useQcf = isFontLoaded && token.code_v2;

  // Verse end markers — rendered with QCF glyph too
  if (token.char_type === 'end') {
    return (
      <span
        className="inline-flex items-center justify-center select-none"
        style={useQcf ? { fontFamily, fontSize: '1.8rem' } : { fontSize: '0.85em' }}
        dangerouslySetInnerHTML={useQcf ? { __html: token.code_v2 } : undefined}
      >
        {useQcf ? undefined : token.text}
      </span>
    );
  }

  const isRecitable = token.recitationIndex !== null;

  return (
    <span
      onClick={isRecitable ? onClick : undefined}
      title={isRecitable && !token.revealed ? 'Click to reveal' : undefined}
      className={[
        'inline-block select-none transition-colors duration-200',
        isRecitable && !token.revealed ? 'cursor-pointer' : '',
        isActive
          ? 'text-white bg-emerald-600 rounded px-0.5'
          : '',
      ].join(' ')}
      style={useQcf ? { fontFamily, fontSize: '1.8rem' } : undefined}
      dangerouslySetInnerHTML={useQcf ? { __html: token.code_v2 } : undefined}
    >
      {useQcf ? undefined : token.text}
    </span>
  );
}
