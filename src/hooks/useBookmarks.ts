import { useState, useCallback } from 'react';

export type BookmarkColor = 'green' | 'blue' | 'orange' | 'red';

export const BOOKMARK_COLORS: Record<BookmarkColor, { label: string; hex: string; darkHex: string }> = {
  green: { label: 'Green', hex: '#16a34a', darkHex: '#4ade80' },
  blue: { label: 'Blue', hex: '#2563eb', darkHex: '#60a5fa' },
  orange: { label: 'Orange', hex: '#ea580c', darkHex: '#fb923c' },
  red: { label: 'Red', hex: '#dc2626', darkHex: '#f87171' },
};

export interface BookmarkedVerse {
  verseKey: string;
  textUthmani: string;
  translation: string;
  pageNumber: number;
  color?: BookmarkColor;
}

const STORAGE_KEY = 'quran-bookmarks';

function loadFromStorage(): BookmarkedVerse[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as BookmarkedVerse[];
  } catch {
    return [];
  }
}

function saveToStorage(bookmarks: BookmarkedVerse[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(bookmarks));
  } catch {
    // ignore quota errors
  }
}

export function useBookmarks() {
  const [bookmarks, setBookmarks] = useState<BookmarkedVerse[]>(loadFromStorage);

  const toggleBookmark = useCallback((verse: BookmarkedVerse) => {
    setBookmarks((prev) => {
      const exists = prev.some((b) => b.verseKey === verse.verseKey);
      const next = exists
        ? prev.filter((b) => b.verseKey !== verse.verseKey)
        : [...prev, { ...verse, color: verse.color ?? 'green' }];
      saveToStorage(next);
      return next;
    });
  }, []);

  const setBookmarkColor = useCallback((verseKey: string, color: BookmarkColor) => {
    setBookmarks((prev) => {
      const next = prev.map((b) => b.verseKey === verseKey ? { ...b, color } : b);
      saveToStorage(next);
      return next;
    });
  }, []);

  const isBookmarked = useCallback(
    (verseKey: string) => bookmarks.some((b) => b.verseKey === verseKey),
    [bookmarks],
  );

  const getBookmarkColor = useCallback(
    (verseKey: string): BookmarkColor | undefined => bookmarks.find((b) => b.verseKey === verseKey)?.color,
    [bookmarks],
  );

  return { bookmarks, toggleBookmark, setBookmarkColor, isBookmarked, getBookmarkColor };
}
