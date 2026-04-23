import type { DisplayToken } from '../context/RecitationContext';

interface WordTokenProps {
  token: DisplayToken;
  isActive: boolean;
  onClick: () => void;
}

export function WordToken({ token, isActive, onClick }: WordTokenProps) {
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
        'inline-block select-none transition-all duration-300',
        isRecitable && !token.revealed ? 'cursor-pointer' : '',
        isActive
          ? 'text-white bg-emerald-600 rounded px-0.5'
          : token.revealed
          ? 'text-gray-900 opacity-100'
          : 'text-gray-900 opacity-100',
      ].join(' ')}
    >
      {token.text}
    </span>
  );
}
