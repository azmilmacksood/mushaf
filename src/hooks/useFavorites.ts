import { useState, useCallback } from 'react';

const STORAGE_KEY = 'quran-favorite-surahs';

function loadFavorites(): Set<number> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return new Set<number>(parsed);
    }
  } catch {
    // ignore
  }
  return new Set<number>();
}

function saveFavorites(favorites: Set<number>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...favorites]));
  } catch {
    // ignore
  }
}

export function useFavorites() {
  const [favorites, setFavorites] = useState<Set<number>>(loadFavorites);

  const toggleFavorite = useCallback((surahNumber: number) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(surahNumber)) {
        next.delete(surahNumber);
      } else {
        next.add(surahNumber);
      }
      saveFavorites(next);
      return next;
    });
  }, []);

  const isFavorite = useCallback(
    (surahNumber: number) => favorites.has(surahNumber),
    [favorites],
  );

  return { favorites, toggleFavorite, isFavorite };
}
