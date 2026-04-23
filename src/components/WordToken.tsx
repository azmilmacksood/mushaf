import type { DisplayToken } from '../context/RecitationContext';
import { getQcfFontFamily } from '../hooks/useQcfFont';

interface WordTokenProps {
  token: DisplayToken;
  isActive: boolean;
  isFontLoaded: boolean;
  isFillIn?: boolean;
  onClick: () => void;
}

export function WordToken({ token, isActive, isFontLoaded, isFillIn, onClick }: WordTokenProps) {
  const fontFamily = getQcfFontFamily(token.page_number);
  const useQcf = isFontLoaded && token.code_v2;

  if (token.char_type === 'end') {
    return (
      <span
        className={`select-none ${isFillIn ? 'opacity-40' : ''}`}
        style={useQcf ? { fontFamily } : { fontSize: '0.85em' }}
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
        'select-none transition-colors duration-200',
        isFillIn ? 'opacity-40' : '',
        isRecitable && !token.revealed ? 'cursor-pointer' : '',
        isActive ? 'text-white bg-emerald-600 rounded' : '',
      ].join(' ')}
      style={useQcf ? { fontFamily } : undefined}
      dangerouslySetInnerHTML={useQcf ? { __html: token.code_v2 } : undefined}
    >
      {useQcf ? undefined : token.text}
    </span>
  );
}
