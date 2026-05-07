import { useEffect, useRef, useState } from 'react';
import { BOOKMARK_COLORS } from '../hooks/useBookmarks';
import type { BookmarkColor } from '../hooks/useBookmarks';

interface VerseContextMenuProps {
  x: number;
  y: number;
  verseKey: string;
  isBookmarked: boolean;
  bookmarkColor?: BookmarkColor;
  onClose: () => void;
  onOpenTranslation: (verseKey: string) => void;
  onToggleBookmark: (verseKey: string) => void;
  onSetBookmarkColor: (verseKey: string, color: BookmarkColor) => void;
  onShare: (verseKey: string) => void;
}

export function VerseContextMenu({
  x,
  y,
  verseKey,
  isBookmarked,
  bookmarkColor,
  onClose,
  onOpenTranslation,
  onToggleBookmark,
  onSetBookmarkColor,
  onShare,
}: VerseContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [onClose]);

  // Reposition after render to keep menu within viewport
  useEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let adjustedX = x;
    let adjustedY = y;
    if (x + rect.width > vw - 8) adjustedX = vw - rect.width - 8;
    if (adjustedX < 8) adjustedX = 8;
    if (y + rect.height > vh - 8) adjustedY = y - rect.height;
    if (adjustedY < 8) adjustedY = 8;
    if (adjustedX !== x || adjustedY !== y) setPos({ x: adjustedX, y: adjustedY });
  }, [x, y]);

  const style: React.CSSProperties = {
    position: 'fixed',
    top: pos.y,
    left: pos.x,
    zIndex: 9999,
  };

  return (
    <div ref={menuRef} style={style} className="bg-white dark:bg-stone-800 rounded-lg shadow-xl border border-gray-200 dark:border-stone-600 py-1 min-w-[180px] animate-in fade-in">

      <button
        className="w-full text-left px-3 py-2 text-sm hover:bg-purple-50 dark:hover:bg-purple-900/30 flex items-center gap-2 text-gray-700 dark:text-gray-200"
        onClick={() => { onOpenTranslation(verseKey); onClose(); }}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 text-purple-600">
          <path fillRule="evenodd" d="M4.5 2A1.5 1.5 0 003 3.5v13A1.5 1.5 0 004.5 18h11a1.5 1.5 0 001.5-1.5V7.621a1.5 1.5 0 00-.44-1.06l-4.12-4.122A1.5 1.5 0 0011.378 2H4.5zm2.25 8.5a.75.75 0 000 1.5h6.5a.75.75 0 000-1.5h-6.5zm0 3a.75.75 0 000 1.5h6.5a.75.75 0 000-1.5h-6.5z" clipRule="evenodd" />
        </svg>
        Open Translation
      </button>

      <button
        className="w-full text-left px-3 py-2 text-sm hover:bg-purple-50 dark:hover:bg-purple-900/30 flex items-center gap-2 text-gray-700 dark:text-gray-200"
        onClick={() => { onToggleBookmark(verseKey); onClose(); }}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className={`w-4 h-4 ${isBookmarked ? 'text-yellow-500' : 'text-purple-600'}`}>
          <path fillRule="evenodd" d="M10 2c-1.716 0-3.408.106-5.07.31C3.806 2.45 3 3.414 3 4.517v13.97c0 .735.876 1.115 1.395.605L10 13.688l5.605 5.404c.52.51 1.395.13 1.395-.605V4.517c0-1.103-.806-2.068-1.93-2.207A41.403 41.403 0 0010 2z" clipRule="evenodd" />
        </svg>
        {isBookmarked ? 'Remove Bookmark' : 'Bookmark Verse'}
      </button>

      {isBookmarked && (
        <div className="flex items-center gap-1.5 px-3 py-1.5 border-t border-gray-100 dark:border-stone-700">
          <span className="text-xs text-gray-500 mr-1">Color:</span>
          {(Object.keys(BOOKMARK_COLORS) as BookmarkColor[]).map((c) => (
            <button
              key={c}
              onClick={() => { onSetBookmarkColor(verseKey, c); onClose(); }}
              className={`w-5 h-5 rounded-full border-2 transition-transform ${bookmarkColor === c ? 'scale-125 border-gray-800 dark:border-white' : 'border-transparent hover:scale-110'}`}
              style={{ backgroundColor: BOOKMARK_COLORS[c].hex }}
              title={BOOKMARK_COLORS[c].label}
            />
          ))}
        </div>
      )}

      <button
        className="w-full text-left px-3 py-2 text-sm hover:bg-purple-50 dark:hover:bg-purple-900/30 flex items-center gap-2 text-gray-700 dark:text-gray-200"
        onClick={() => { onShare(verseKey); onClose(); }}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 text-purple-600">
          <path d="M13 4.5a2.5 2.5 0 11.702 1.737L6.97 9.604a2.518 2.518 0 010 .799l6.733 3.365a2.5 2.5 0 11-.671 1.341l-6.733-3.365a2.5 2.5 0 110-3.482l6.733-3.366A2.52 2.52 0 0113 4.5z" />
        </svg>
        Share
      </button>
    </div>
  );
}
