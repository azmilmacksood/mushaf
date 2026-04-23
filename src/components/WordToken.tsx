import type { DisplayToken } from '../context/RecitationContext';

interface WordTokenProps {
  token: DisplayToken;
  isNext: boolean;
  onClick: () => void;
}

export function WordToken({ token, isNext, onClick }: WordTokenProps) {
  // Verse end markers — always visible, styled as decorative medallions
  if (token.char_type === 'end') {
    return (
      <span
        className="inline-flex items-center justify-center mx-0.5 text-emerald-700 select-none font-arabic"
        style={{ fontSize: '0.85em' }}
      >
        {token.text}
      </span>
    );
  }

  const isRecitable = token.recitationIndex !== null;

  return (
    <span
      onClick={isRecitable ? onClick : undefined}
      title={isRecitable && !token.revealed ? 'Click to reveal' : undefined}
      className={[
        'inline-block select-none transition-all duration-500',
        isRecitable && !token.revealed ? 'cursor-pointer' : '',
        token.revealed || !isRecitable
          ? 'text-gray-900 opacity-100'
          : isNext
          ? 'text-transparent bg-amber-200/60 rounded opacity-100 animate-pulse'
          : 'text-transparent bg-gray-200/60 rounded opacity-80 hover:bg-amber-50',
      ].join(' ')}
    >
      {token.text}
    </span>
  );
}
