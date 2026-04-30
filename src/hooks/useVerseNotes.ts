import { useState, useCallback } from 'react';

type NotesMap = Record<string, string>;

function loadNotes(): NotesMap {
  try {
    const stored = localStorage.getItem('verseNotes');
    if (stored) return JSON.parse(stored) as NotesMap;
  } catch { /* ignore */ }
  return {};
}

function saveNotes(notes: NotesMap) {
  try { localStorage.setItem('verseNotes', JSON.stringify(notes)); } catch { /* ignore */ }
}

export function useVerseNotes() {
  const [notes, setNotes] = useState<NotesMap>(loadNotes);

  const setNote = useCallback((verseKey: string, text: string) => {
    setNotes((prev) => {
      const next = { ...prev };
      if (text.trim()) {
        next[verseKey] = text;
      } else {
        delete next[verseKey];
      }
      saveNotes(next);
      return next;
    });
  }, []);

  const getNote = useCallback((verseKey: string) => {
    return notes[verseKey] ?? '';
  }, [notes]);

  const hasNote = useCallback((verseKey: string) => {
    return !!notes[verseKey];
  }, [notes]);

  return { notes, getNote, setNote, hasNote };
}
