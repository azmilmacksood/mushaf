import { useRef, useCallback } from 'react';

/** Returns touch handlers for a swipe-down-to-dismiss gesture. */
export function useSwipeDown(onDismiss: () => void, threshold = 80) {
  const startY = useRef<number | null>(null);

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    startY.current = e.touches[0].clientY;
  }, []);

  const onTouchEnd = useCallback((e: React.TouchEvent) => {
    if (startY.current === null) return;
    const dy = e.changedTouches[0].clientY - startY.current;
    startY.current = null;
    if (dy > threshold) onDismiss();
  }, [onDismiss, threshold]);

  return { onTouchStart, onTouchEnd };
}
