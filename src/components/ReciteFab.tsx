interface ReciteFabProps {
  visible: boolean;
  audioPlaying: boolean;
  onPlay: () => void;
  onStop: () => void;
}

export function ReciteFab({
  visible,
  audioPlaying,
  onPlay,
  onStop,
}: ReciteFabProps) {
  const isVisible = visible || audioPlaying;
  const actionLabel = audioPlaying ? 'Stop recitation' : 'Play recitation';

  return (
    <div className={[
      `fixed bottom-6 right-6 ${audioPlaying ? 'z-50' : 'z-40'} flex flex-col items-center gap-2 transition-all duration-500 ease-in-out`,
      isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none',
    ].join(' ')}>
      <button
        type="button"
        onClick={audioPlaying ? onStop : onPlay}
        aria-label={actionLabel}
        title={actionLabel}
        className="relative w-16 h-16 rounded-full bg-emerald-500 text-white shadow-lg shadow-emerald-500/30 flex items-center justify-center transition-all duration-200 active:scale-90 select-none"
      >
        {audioPlaying ? (
          <svg xmlns="http://www.w3.org/2000/svg" className="w-7 h-7" fill="currentColor" viewBox="0 0 24 24">
            <rect x="6" y="6" width="12" height="12" rx="2" />
          </svg>
        ) : (
          <svg xmlns="http://www.w3.org/2000/svg" className="w-7 h-7" fill="currentColor" viewBox="0 0 24 24">
            <path d="M8 5v14l11-7z" />
          </svg>
        )}
        {audioPlaying && (
          <span className="absolute inset-0 rounded-full animate-ping opacity-30 bg-emerald-400" />
        )}
      </button>
    </div>
  );
}

interface ReciteButtonProps {
  visible: boolean;
  reciting: boolean;
  connecting?: boolean;
  onStart: () => void;
  onStop: () => void;
}

export function ReciteButton({ visible, reciting, connecting = false, onStart, onStop }: ReciteButtonProps) {
  const active = reciting || connecting;
  return (
    <button
      type="button"
      onClick={active ? onStop : onStart}
      aria-label={active ? 'Stop recitation test' : 'Start recitation test'}
      title={active ? 'Stop recitation test' : 'Start recitation test'}
      className={[
        `fixed bottom-8 right-24 ${active ? 'z-50' : 'z-40'} w-12 h-12 rounded-full border shadow-lg backdrop-blur-sm flex items-center justify-center active:scale-95 transition-all duration-500 ease-in-out`,
        connecting
          ? 'border-amber-400 bg-amber-500 text-white'
          : active
            ? 'border-emerald-500 bg-emerald-500 text-white'
            : 'border-gray-200 dark:border-stone-600 bg-white/95 dark:bg-stone-800/95 text-emerald-600 dark:text-emerald-400',
        visible || active ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none',
      ].join(' ')}
    >
      {active ? (
        <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
          <rect x="6" y="6" width="12" height="12" rx="2" />
        </svg>
      ) : (
        <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 10v2a7 7 0 01-14 0v-2" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 19v4M8 23h8" />
        </svg>
      )}
      {active && <span className="absolute inset-0 rounded-full animate-ping opacity-25 bg-emerald-400" />}
    </button>
  );
}
