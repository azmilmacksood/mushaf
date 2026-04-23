interface WordTokenProps {
  arabic: string;
  revealed: boolean;
  isNext: boolean;
  onClick: () => void;
}

export function WordToken({ arabic, revealed, isNext, onClick }: WordTokenProps) {
  return (
    <span
      onClick={onClick}
      title={revealed ? undefined : 'Click to reveal'}
      className={[
        'inline-block cursor-pointer select-none px-0.5 transition-all duration-500',
        revealed
          ? 'text-gray-900 opacity-100'
          : isNext
          ? 'text-transparent bg-amber-100 rounded opacity-100 animate-pulse'
          : 'text-transparent bg-gray-200 rounded opacity-80 hover:bg-amber-50',
      ].join(' ')}
      style={{ minWidth: '1.5ch' }}
    >
      {arabic}
    </span>
  );
}
