import { useState, useRef, useCallback, useEffect } from 'react';

export type FabMode = 'play' | 'recite';

interface ReciteFabProps {
  visible: boolean;
  /** Audio playback state */
  audioPlaying: boolean;
  /** Recitation (word-by-word) active */
  reciting: boolean;
  onPlay: () => void;
  onPause: () => void;
  onReciteStart: () => void;
  onReciteStop: () => void;
}

const LONG_PRESS_MS = 500;

export function ReciteFab({
  visible,
  audioPlaying,
  reciting,
  onPlay,
  onPause,
  onReciteStart,
  onReciteStop,
}: ReciteFabProps) {
  const [mode, setMode] = useState<FabMode>(() => {
    return (localStorage.getItem('fabMode') as FabMode) || 'recite';
  });
  const [showModeToast, setShowModeToast] = useState(false);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didLongPress = useRef(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Persist mode
  useEffect(() => {
    localStorage.setItem('fabMode', mode);
  }, [mode]);

  const handlePointerDown = useCallback(() => {
    didLongPress.current = false;
    longPressTimer.current = setTimeout(() => {
      didLongPress.current = true;
      // Switch mode
      setMode(prev => {
        const next = prev === 'play' ? 'recite' : 'play';
        // Haptic feedback
        if (navigator.vibrate) navigator.vibrate(50);
        return next;
      });
      // Show toast
      setShowModeToast(true);
      if (toastTimer.current) clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setShowModeToast(false), 1500);
    }, LONG_PRESS_MS);
  }, []);

  const handlePointerUp = useCallback(() => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    if (didLongPress.current) return; // long press already handled

    // Tap action
    if (mode === 'recite') {
      if (reciting) onReciteStop();
      else onReciteStart();
    } else {
      if (audioPlaying) onPause();
      else onPlay();
    }
  }, [mode, reciting, audioPlaying, onPlay, onPause, onReciteStart, onReciteStop]);

  const handlePointerLeave = useCallback(() => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }, []);

  // Determine if FAB should always be visible (active state)
  const alwaysVisible = audioPlaying || reciting;
  const isVisible = visible || alwaysVisible;

  return (
    <div className={[
      'fixed bottom-6 right-6 z-50 flex flex-col items-center gap-2 transition-all duration-500 ease-in-out',
      isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none',
    ].join(' ')}>
      {/* Mode toast */}
      {showModeToast && (
        <div className="px-3 py-1 rounded-full bg-black/70 text-white text-xs font-medium animate-fade-in">
          {mode === 'recite' ? '🎙️ Recite mode' : '▶️ Play mode'}
        </div>
      )}

      {/* FAB button */}
      <button
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onContextMenu={(e) => e.preventDefault()}
        className={[
          'relative w-14 h-14 rounded-full shadow-lg flex items-center justify-center transition-all duration-200 active:scale-90 select-none touch-none',
          mode === 'recite'
            ? reciting
              ? 'bg-red-500 text-white shadow-red-500/30'
              : 'bg-emerald-500 text-white shadow-emerald-500/30'
            : audioPlaying
              ? 'bg-amber-500 text-white shadow-amber-500/30'
              : 'bg-blue-500 text-white shadow-blue-500/30',
        ].join(' ')}
      >
        {/* Mode indicator dot */}
        <span className={[
          'absolute top-0.5 right-0.5 w-3 h-3 rounded-full border-2 border-white',
          mode === 'recite' ? 'bg-emerald-400' : 'bg-blue-400',
        ].join(' ')} />

        {/* Icon */}
        {mode === 'recite' ? (
          reciting ? (
            // Stop icon (square)
            <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
              <rect x="6" y="6" width="12" height="12" rx="2" />
            </svg>
          ) : (
            // Mic icon
            <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 10v2a7 7 0 01-14 0v-2" />
              <line x1="12" y1="19" x2="12" y2="23" />
              <line x1="8" y1="23" x2="16" y2="23" />
            </svg>
          )
        ) : (
          audioPlaying ? (
            // Pause icon
            <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
              <rect x="6" y="4" width="4" height="16" rx="1" />
              <rect x="14" y="4" width="4" height="16" rx="1" />
            </svg>
          ) : (
            // Play icon
            <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
              <path d="M8 5v14l11-7z" />
            </svg>
          )
        )}

        {/* Pulsing ring when active */}
        {(reciting || audioPlaying) && (
          <span className={[
            'absolute inset-0 rounded-full animate-ping opacity-30',
            mode === 'recite' ? 'bg-red-400' : 'bg-amber-400',
          ].join(' ')} />
        )}
      </button>
    </div>
  );
}
