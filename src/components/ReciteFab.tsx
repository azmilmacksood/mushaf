import { useState, useRef, useCallback, useEffect } from 'react';

export type FabMode = 'play' | 'recite';

interface ReciteFabProps {
  visible: boolean;
  /** Audio playback state */
  audioPlaying: boolean;
  /** Recitation (word-by-word) active */
  reciting: boolean;
  /** Recitation is connecting (not yet ready) */
  reciteConnecting?: boolean;
  onPlay: () => void;
  onStop: () => void;
  onReciteStart?: () => void;
  onReciteStop?: () => void;
  onModeChange?: (mode: FabMode) => void;
}

const LONG_PRESS_MS = 500;

export function ReciteFab({
  visible,
  audioPlaying,
  reciting,
  reciteConnecting,
  onPlay,
  onStop,
  onReciteStart,
  onReciteStop,
  onModeChange,
}: ReciteFabProps) {
  const canRecite = !!onReciteStart;
  const [mode, setMode] = useState<FabMode>(() => {
    const saved = localStorage.getItem('fabMode') as FabMode;
    return saved === 'recite' && !onReciteStart ? 'play' : (saved || 'play');
  });
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didLongPress = useRef(false);
  const lastTouchTime = useRef(0);

  // Force play mode if recite not available
  useEffect(() => {
    if (!canRecite && mode === 'recite') setMode('play');
  }, [canRecite, mode]);

  // Persist mode
  useEffect(() => {
    localStorage.setItem('fabMode', mode);
  }, [mode]);

  const handleTouchStart = useCallback(() => {
    lastTouchTime.current = Date.now();
    didLongPress.current = false;
    if (!canRecite || reciting || audioPlaying) return;
    longPressTimer.current = setTimeout(() => {
      didLongPress.current = true;
      setMode(prev => {
        const next = prev === 'play' ? 'recite' : 'play';
        if (navigator.vibrate) navigator.vibrate(50);
        onModeChange?.(next);
        return next;
      });
    }, LONG_PRESS_MS);
  }, [canRecite, reciting, audioPlaying, onModeChange]);

  const handleTouchEnd = useCallback(() => {
    lastTouchTime.current = Date.now();
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    if (didLongPress.current) return;

    if (mode === 'recite') {
      if (reciting) onReciteStop?.();
      else onReciteStart?.();
    } else {
      if (audioPlaying) onStop();
      else onPlay();
    }
  }, [mode, reciting, audioPlaying, onPlay, onStop, onReciteStart, onReciteStop]);

  const handleMouseDown = useCallback(() => {
    // Skip synthetic mouse events from touch
    if (Date.now() - lastTouchTime.current < 500) return;
    didLongPress.current = false;
    if (!canRecite || reciting || audioPlaying) return;
    longPressTimer.current = setTimeout(() => {
      didLongPress.current = true;
      setMode(prev => {
        const next = prev === 'play' ? 'recite' : 'play';
        if (navigator.vibrate) navigator.vibrate(50);
        onModeChange?.(next);
        return next;
      });
    }, LONG_PRESS_MS);
  }, [canRecite, reciting, audioPlaying, onModeChange]);

  const handleMouseUp = useCallback(() => {
    if (Date.now() - lastTouchTime.current < 500) return;
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    if (didLongPress.current) return;

    if (mode === 'recite') {
      if (reciting) onReciteStop?.();
      else onReciteStart?.();
    } else {
      if (audioPlaying) onStop();
      else onPlay();
    }
  }, [mode, reciting, audioPlaying, onPlay, onStop, onReciteStart, onReciteStop]);

  const handleCancel = useCallback(() => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }, []);

  // FAB visibility follows the same auto-hide as labels
  const isVisible = visible || audioPlaying || reciting || !!reciteConnecting;
  const actionLabel = mode === 'recite'
    ? (reciting || reciteConnecting ? 'Stop recitation test' : 'Start recitation test')
    : (audioPlaying ? 'Stop recitation' : 'Play recitation');

  return (
    <div className={[
      'fixed bottom-6 right-6 z-50 flex flex-col items-center gap-2 transition-all duration-500 ease-in-out',
      isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none',
    ].join(' ')}>
      {/* FAB button */}
      <button
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleCancel}
        onMouseDown={handleMouseDown}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleCancel}
        onContextMenu={(e) => e.preventDefault()}
        aria-label={actionLabel}
        title={actionLabel}
        className={[
          'relative w-16 h-16 rounded-full shadow-lg flex items-center justify-center transition-all duration-200 active:scale-90 select-none',
          reciteConnecting
            ? 'bg-amber-500 text-white shadow-amber-500/30'
            : 'bg-emerald-500 text-white shadow-emerald-500/30',
        ].join(' ')}
      >

        {/* Icon */}
        {mode === 'recite' ? (
          reciting ? (
            // Stop icon (square)
            <svg xmlns="http://www.w3.org/2000/svg" className="w-7 h-7" fill="currentColor" viewBox="0 0 24 24">
              <rect x="6" y="6" width="12" height="12" rx="2" />
            </svg>
          ) : (
            // Mic icon
            <svg xmlns="http://www.w3.org/2000/svg" className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 10v2a7 7 0 01-14 0v-2" />
              <line x1="12" y1="19" x2="12" y2="23" />
              <line x1="8" y1="23" x2="16" y2="23" />
            </svg>
          )
        ) : (
          audioPlaying ? (
            // Stop icon
            <svg xmlns="http://www.w3.org/2000/svg" className="w-7 h-7" fill="currentColor" viewBox="0 0 24 24">
              <rect x="6" y="6" width="12" height="12" rx="2" />
            </svg>
          ) : (
            // Play icon
            <svg xmlns="http://www.w3.org/2000/svg" className="w-7 h-7" fill="currentColor" viewBox="0 0 24 24">
              <path d="M8 5v14l11-7z" />
            </svg>
          )
        )}

        {/* Pulsing ring when active or connecting */}
        {(reciting || audioPlaying || reciteConnecting) && (
          <span className={[
            'absolute inset-0 rounded-full animate-ping opacity-30',
            reciteConnecting ? 'bg-amber-400' : 'bg-emerald-400',
          ].join(' ')} />
        )}
      </button>
    </div>
  );
}
