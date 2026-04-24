import { useState, useCallback } from 'react';

export interface BookmarkedVerse {
  verseKey: string;
  textUthmani: string;
  translation: string;
  pageNumber: number;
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
        : [...prev, verse];
      saveToStorage(next);
      return next;
    });
  }, []);

  const isBookmarked = useCallback(
    (verseKey: string) => bookmarks.some((b) => b.verseKey === verseKey),
    [bookmarks],
  );

  return { bookmarks, toggleBookmark, isBookmarked };
}
