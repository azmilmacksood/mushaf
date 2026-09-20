import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { FAMOUS_TRANSLATORS, FAMOUS_TAFSIRS, fetchTranslationResources, fetchVerseTafsir, fetchVersePageNumber } from '../api/quran';
import type { PageVerse, TranslatorInfo, TafsirInfo, SurahMeta } from '../api/quran';
import { BOOKMARK_COLORS } from '../hooks/useBookmarks';
import type { BookmarkedVerse, BookmarkColor } from '../hooks/useBookmarks';
import type { AiMode } from '../hooks/useSettings';
import { AiChat } from './AiChat';

export type StudyTab = 'verses' | 'bookmarks' | 'ai';

export interface RightPanelProps {
  verses: PageVerse[];
  loading: boolean;
  activeVerseKey: string | null;
  selectedVerseKey: string | null;
  translationId: number;
  currentPage: number;
  surahs: SurahMeta[];
  bookmarks: BookmarkedVerse[];
  isBookmarked: (verseKey: string) => boolean;
  onToggleBookmark: (verse: BookmarkedVerse) => void;
  onSetBookmarkColor?: (verseKey: string, color: BookmarkColor) => void;
  onTranslationChange: (id: number) => void;
  onNavigateToPage: (page: number, verseKey?: string) => void;
  onVerseSelect: (verseKey: string) => void;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
  open: boolean;
  onClose: () => void;
  width: number;
  onWidthChange: (width: number) => void;
  getNote: (verseKey: string) => string;
  setNote: (verseKey: string, text: string) => void;
  hasNote: (verseKey: string) => boolean;
  requestedTab?: StudyTab | null;
  onTabShown?: () => void;
  aiTier?: AiMode;
  inline?: boolean;
  embedded?: boolean;
  embeddedTab?: 'verses' | 'ai';
}

/** Strip HTML tags and footnote markers from translation text */
function stripHtml(html: string): string {
  return html
    .replace(/<sup[^>]*>.*?<\/sup>/gi, '')
    .replace(/<[^>]+>/g, '')
    .trim();
}

// Type to distinguish selection: 'translation:ID' or 'tafsir:ID'
type ResourceSelection = { kind: 'translation'; id: number } | { kind: 'tafsir'; id: number };

function parseResourceKey(key: string): ResourceSelection {
  const [kind, idStr] = key.split(':');
  return { kind: kind as 'translation' | 'tafsir', id: Number(idStr) };
}

export function RightPanel({
  verses,
  loading,
  activeVerseKey,
  selectedVerseKey,
  translationId,
  currentPage,
  surahs,
  bookmarks,
  isBookmarked,
  onToggleBookmark,
  onSetBookmarkColor,
  onTranslationChange,
  onNavigateToPage,
  onVerseSelect,
  fullscreen,
  onToggleFullscreen,
  open,
  onClose,
  width,
  onWidthChange,
  getNote,
  setNote,
  hasNote,
  requestedTab,
  onTabShown,
  aiTier,
  inline = false,
  embedded = false,
  embeddedTab,
}: RightPanelProps) {
  const [tab, setTab] = useState<StudyTab>('verses');
  const [aiSessionKey, setAiSessionKey] = useState(0);
  const wasOpenRef = useRef(open);
  const [resourceSelectorOpen, setResourceSelectorOpen] = useState(false);
  const [translationResources, setTranslationResources] = useState<TranslatorInfo[]>(FAMOUS_TRANSLATORS);
  const [resourceSearch, setResourceSearch] = useState('');
  const resourceSelectorRef = useRef<HTMLDivElement>(null);
  const aiEnabled = aiTier !== 'off';
  const visibleTab = embeddedTab ?? (aiEnabled ? tab : 'verses');

  useEffect(() => {
    let cancelled = false;
    fetchTranslationResources()
      .then((resources) => {
        if (!cancelled && resources.length > 0) setTranslationResources(resources);
      })
      .catch(() => { /* retain the curated fallback list */ });
    return () => { cancelled = true; };
  }, []);

  // Switch tab when parent requests it (e.g. after bookmarking from context menu)
  useEffect(() => {
    if (!requestedTab) return;
    if (requestedTab === 'ai' && !aiEnabled) {
      setTab('verses');
      onTabShown?.();
      return;
    }
    setTab(requestedTab);
    if (requestedTab === 'ai') setAiSessionKey((key) => key + 1);
    onTabShown?.();
  }, [requestedTab, onTabShown, aiEnabled]);

  useEffect(() => {
    if (open && !wasOpenRef.current && tab === 'ai' && aiEnabled) {
      setAiSessionKey((key) => key + 1);
    }
    wasOpenRef.current = open;
  }, [open, tab, aiEnabled]);

  useEffect(() => {
    if (open && embeddedTab === 'ai' && aiEnabled) {
      setAiSessionKey((key) => key + 1);
    }
  }, [open, embeddedTab, aiEnabled]);

  // Close resource selector when clicking outside
  useEffect(() => {
    if (!resourceSelectorOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (resourceSelectorRef.current && !resourceSelectorRef.current.contains(e.target as Node)) {
        setResourceSelectorOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [resourceSelectorOpen]);

  const [selectedResources, setSelectedResources] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem('quran-selected-resources');
      if (stored) return JSON.parse(stored);
      // Migrate old format
      const old = localStorage.getItem('quran-additional-resources');
      if (old) {
        const arr: string[] = JSON.parse(old);
        return [`translation:${translationId}`, ...arr.filter((r) => r !== `translation:${translationId}`)];
      }
      return [`translation:${translationId}`];
    } catch { return [`translation:${translationId}`]; }
  });

  const toggleResource = useCallback((key: string) => {
    setSelectedResources((prev) => {
      const next = prev.includes(key) ? prev.filter((r) => r !== key) : [...prev, key];
      try { localStorage.setItem('quran-selected-resources', JSON.stringify(next)); } catch {}
      return next;
    });
  }, []);

  const toggleResourceAndClose = useCallback((key: string) => {
    toggleResource(key);
    setResourceSelectorOpen(false);
  }, [toggleResource]);

  // Derive primary resource from the first selected item (for page data fetching)
  const resource: ResourceSelection = useMemo(() => {
    const first = selectedResources[0];
    if (first) return parseResourceKey(first);
    return { kind: 'translation', id: translationId };
  }, [selectedResources, translationId]);

  // Additional resources are all selected beyond the first, sorted by selection box order
  const additionalResources = useMemo(() => {
    const rest = selectedResources.slice(1);
    // Build canonical order: translators, then english tafsirs, then arabic tafsirs
    const canonicalOrder = [
      ...translationResources.map((t) => `translation:${t.id}`),
      ...FAMOUS_TAFSIRS.filter((t) => t.languageName === 'english').map((t) => `tafsir:${t.id}`),
      ...FAMOUS_TAFSIRS.filter((t) => t.languageName === 'arabic').map((t) => `tafsir:${t.id}`),
    ];
    return rest.sort((a, b) => canonicalOrder.indexOf(a) - canonicalOrder.indexOf(b));
  }, [selectedResources, translationResources]);

  const translationGroups = useMemo(() => {
    const query = resourceSearch.trim().toLocaleLowerCase();
    const filtered = query
      ? translationResources.filter((translation) =>
          translation.name.toLocaleLowerCase().includes(query)
          || translation.authorName.toLocaleLowerCase().includes(query)
          || translation.languageName.includes(query)
        )
      : translationResources;

    const groups = new Map<string, TranslatorInfo[]>();
    for (const translation of filtered) {
      const language = translation.languageName || 'other';
      const group = groups.get(language) ?? [];
      group.push(translation);
      groups.set(language, group);
    }
    return [...groups.entries()].sort(([a], [b]) => {
      if (a === 'english') return -1;
      if (b === 'english') return 1;
      return a.localeCompare(b);
    });
  }, [resourceSearch, translationResources]);

  const selectedResourceDetails = useMemo(() => selectedResources.map((key) => {
    const resource = parseResourceKey(key);
    if (resource.kind === 'translation') {
      const translation = translationResources.find((item) => item.id === resource.id);
      return translation
        ? { key, kind: resource.kind, name: translation.name, detail: translation.languageName }
        : null;
    }
    const tafsir = FAMOUS_TAFSIRS.find((item) => item.id === resource.id);
    return tafsir
      ? { key, kind: resource.kind, name: tafsir.name, detail: `${tafsir.languageName} tafsir` }
      : null;
  }).filter((item): item is NonNullable<typeof item> => item !== null), [selectedResources, translationResources]);

  const availableTranslationGroups = useMemo(
    () => translationGroups
      .map(([language, translations]) => [
        language,
        translations.filter((translation) => !selectedResources.includes(`translation:${translation.id}`)),
      ] as const)
      .filter(([, translations]) => translations.length > 0),
    [selectedResources, translationGroups],
  );

  const resourceSelectorSummary = useMemo(() => {
    const tafsirNames = selectedResourceDetails
      .filter((selected) => selected.kind === 'tafsir')
      .map((selected) => selected.name);
    const names = tafsirNames.length > 0
      ? tafsirNames
      : selectedResourceDetails.map((selected) => selected.name);
    return names.join(', ');
  }, [selectedResourceDetails]);
  const [wordByWord, setWordByWord] = useState(() => {
    try { return localStorage.getItem('quran-wbw') === '1'; } catch { return false; }
  });

  const [panelFontScale, setPanelFontScale] = useState(() => {
    try { return Number(localStorage.getItem('quran-panel-font-scale')) || 1; } catch { return 1; }
  });

  const increasePanelFont = useCallback(() => {
    setPanelFontScale((s) => {
      const next = Math.min(1.6, +(s + 0.1).toFixed(1));
      try { localStorage.setItem('quran-panel-font-scale', String(next)); } catch {}
      return next;
    });
  }, []);

  const decreasePanelFont = useCallback(() => {
    setPanelFontScale((s) => {
      const next = Math.max(0.7, +(s - 0.1).toFixed(1));
      try { localStorage.setItem('quran-panel-font-scale', String(next)); } catch {}
      return next;
    });
  }, []);

  // Notify parent when primary translation changes
  useEffect(() => {
    if (resource.kind === 'translation') {
      onTranslationChange(resource.id);
    }
  }, [resource, onTranslationChange]);

  const toggleWordByWord = useCallback(() => {
    setWordByWord((prev) => {
      const next = !prev;
      try { localStorage.setItem('quran-wbw', next ? '1' : '0'); } catch { /* */ }
      return next;
    });
  }, []);

  // Surah/Verse quick navigation
  const [navSurah, setNavSurah] = useState(1);
  const [navVerse, setNavVerse] = useState(1);
  const selectedSurahMeta = surahs.find((s) => s.number === navSurah);
  const maxVerse = selectedSurahMeta?.numberOfAyahs ?? 1;

  const navigateToVerse = useCallback(async (surah: number, verse: number) => {
    const verseKey = `${surah}:${verse}`;
    try {
      const page = await fetchVersePageNumber(verseKey);
      onNavigateToPage(page, verseKey);
    } catch {
      const meta = surahs.find((s) => s.number === surah);
      if (meta) onNavigateToPage(meta.pages[0], verseKey);
    }
  }, [surahs, onNavigateToPage]);

  const handleSurahChange = useCallback((surah: number) => {
    setNavSurah(surah);
    setNavVerse(1);
    navigateToVerse(surah, 1);
  }, [navigateToVerse]);

  const handleVerseChange = useCallback((verse: number) => {
    setNavVerse(verse);
    navigateToVerse(navSurah, verse);
  }, [navSurah, navigateToVerse]);

  // Sync nav dropdowns when selectedVerseKey changes (e.g. from Mushaf click)
  useEffect(() => {
    if (selectedVerseKey) {
      const [s, v] = selectedVerseKey.split(':').map(Number);
      if (s && v) {
        setNavSurah(s);
        setNavVerse(v);
      }
    }
  }, [selectedVerseKey]);

  // Navigate to prev/next verse (handles cross-surah and cross-page)
  const goAdjacentVerse = useCallback(async (direction: -1 | 1) => {
    const [curS, curV] = (selectedVerseKey ?? `${navSurah}:${navVerse}`).split(':').map(Number);
    let nextS = curS;
    let nextV = curV + direction;

    if (nextV < 1) {
      // Go to previous surah's last verse
      nextS = curS - 1;
      if (nextS < 1) return; // already at 1:1
      const prevSurah = surahs.find((s) => s.number === nextS);
      nextV = prevSurah?.numberOfAyahs ?? 1;
    } else {
      const curSurah = surahs.find((s) => s.number === curS);
      if (curSurah && nextV > curSurah.numberOfAyahs) {
        // Go to next surah's first verse
        nextS = curS + 1;
        if (nextS > 114) return; // already at last verse of Quran
        nextV = 1;
      }
    }

    const verseKey = `${nextS}:${nextV}`;
    onVerseSelect(verseKey);
    try {
      const page = await fetchVersePageNumber(verseKey);
      onNavigateToPage(page, verseKey);
    } catch { /* ignore */ }
  }, [selectedVerseKey, navSurah, navVerse, surahs, onNavigateToPage, onVerseSelect]);

  // Swipe navigation for mobile (RTL: swipe right = next, swipe left = prev)
  const touchStartX = useRef(0);
  const touchStartY = useRef(0);
  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  }, []);
  const handleTouchEnd = useCallback((e: React.TouchEvent) => {
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    const dy = e.changedTouches[0].clientY - touchStartY.current;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      // RTL: the next verse sits to the left, so dragging the content to the
      // right (positive dx) advances, matching the mushaf page swipe.
      goAdjacentVerse(dx > 0 ? 1 : -1);
    }
  }, [goAdjacentVerse]);


  return (
    <>
      {/* Backdrop (desktop fullscreen only) */}
      {open && fullscreen && inline && (
        <div className="fixed inset-0 bg-black/30 z-30" onClick={() => { onToggleFullscreen(); }} />
      )}

      <aside
        className={[
          'z-40 bg-stone-100 dark:bg-stone-900 border-l border-gray-200 dark:border-stone-700 flex-col min-h-0 min-w-0 overflow-hidden relative',
          embedded
            ? (open ? 'flex flex-1 h-full border-0' : 'hidden')
            : inline
            ? (open ? 'flex h-full' : 'hidden')
            : (open ? 'flex fixed inset-0 z-40 border-0' : 'hidden'),
        ].join(' ')}
        dir="ltr"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        {/* Resize handle (inline only, not when fullscreen) */}
        {!embedded && !fullscreen && inline && (
          <div
            className={`absolute left-0 top-0 bottom-0 w-3 cursor-col-resize z-50 hover:bg-emerald-400/30 active:bg-emerald-500/40 transition-colors`}
            onPointerDown={(e) => {
              e.preventDefault();
              const startX = e.clientX;
              const startWidth = width;
              const el = e.currentTarget;
              el.setPointerCapture(e.pointerId);

              const onMove = (ev: PointerEvent) => {
                const delta = startX - ev.clientX;
                onWidthChange(Math.max(250, Math.min(600, startWidth + delta)));
              };
              const onUp = () => {
                el.removeEventListener('pointermove', onMove);
                el.removeEventListener('pointerup', onUp);
              };
              el.addEventListener('pointermove', onMove);
              el.addEventListener('pointerup', onUp);
            }}
            title="Drag to resize panel"
          />
        )}
        {/* Header */}
        {!embedded && (
        <div className="px-4 pt-[max(0.75rem,env(safe-area-inset-top,0px))] capacitor:pt-1 pb-2 capacitor:pb-1 flex items-center justify-end shrink-0">
          <div className="flex items-center gap-1">
            {/* Fullscreen toggle (desktop only) */}
            <button
              onClick={(e) => { e.stopPropagation(); onToggleFullscreen(); }}
              className={`${inline ? '' : 'hidden'} min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-stone-700 focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none transition-colors`}
              title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            >
              {fullscreen ? (
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                  <path fillRule="evenodd" d="M3.28 2.22a.75.75 0 00-1.06 1.06L5.44 6.5H2.75a.75.75 0 000 1.5h4.5A.75.75 0 008 7.25v-4.5a.75.75 0 00-1.5 0v2.69L3.28 2.22zM16.72 2.22a.75.75 0 010 1.06L13.56 6.5h2.69a.75.75 0 010 1.5h-4.5A.75.75 0 0111 7.25v-4.5a.75.75 0 011.5 0v2.69l3.22-3.22a.75.75 0 011.06 0zM3.28 17.78a.75.75 0 001.06 0L7.5 14.56v2.69a.75.75 0 001.5 0v-4.5a.75.75 0 00-.75-.75h-4.5a.75.75 0 000 1.5h2.69l-3.22 3.22a.75.75 0 000 1.06zM16.72 17.78a.75.75 0 01-1.06 0L12.5 14.56v2.69a.75.75 0 01-1.5 0v-4.5a.75.75 0 01.75-.75h4.5a.75.75 0 010 1.5h-2.69l3.22 3.22a.75.75 0 010 1.06z" clipRule="evenodd" />
                </svg>
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                  <path d="M13.28 7.78l3.22-3.22v2.69a.75.75 0 001.5 0v-4.5a.75.75 0 00-.75-.75h-4.5a.75.75 0 000 1.5h2.69l-3.22 3.22a.75.75 0 001.06 1.06zM2 17.25v-4.5a.75.75 0 011.5 0v2.69l3.22-3.22a.75.75 0 011.06 1.06L4.56 16.5h2.69a.75.75 0 010 1.5h-4.5a.75.75 0 01-.75-.75zM2 2.75v4.5a.75.75 0 001.5 0V4.56l3.22 3.22a.75.75 0 001.06-1.06L4.56 3.5h2.69a.75.75 0 000-1.5h-4.5a.75.75 0 00-.75.75zM18 17.25v-4.5a.75.75 0 00-1.5 0v2.69l-3.22-3.22a.75.75 0 00-1.06 1.06l3.22 3.22h-2.69a.75.75 0 000 1.5h4.5a.75.75 0 00.75-.75z" />
                </svg>
              )}
            </button>
            <button onClick={(e) => { e.stopPropagation(); if (fullscreen) onToggleFullscreen(); onClose(); }} className="p-3 min-h-[44px] min-w-[44px] flex items-center justify-center -mr-1.5 rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-stone-700 focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none transition-colors" title="Close panel">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
                <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
              </svg>
            </button>
          </div>
        </div>
        )}

        {/* Tabs — pill style */}
        {!embedded && (
        <div className="flex mx-4 mb-2 capacitor:mb-1 p-0.5 bg-gray-100 dark:bg-stone-700/50 dark:border dark:border-stone-600 rounded-lg shrink-0">
          <button
            onClick={() => setTab('verses')}
            className={[
              'flex-1 min-h-[44px] px-2 text-sm font-medium rounded-md transition-all focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none',
              visibleTab === 'verses'
                ? 'bg-white dark:bg-stone-600 text-gray-800 dark:text-gray-100 shadow-sm'
                : 'text-gray-500 dark:text-gray-400',
            ].join(' ')}
          >
            Translation
          </button>
          <button
            onClick={() => setTab('bookmarks')}
            className={[
              'flex-1 min-h-[44px] px-2 text-sm font-medium rounded-md transition-all flex items-center justify-center gap-1 focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none',
              visibleTab === 'bookmarks'
                ? 'bg-white dark:bg-stone-600 text-gray-800 dark:text-gray-100 shadow-sm'
                : 'text-gray-500 dark:text-gray-400',
            ].join(' ')}
          >
            Bookmarks
            {bookmarks.length > 0 && (
              <span className="bg-emerald-600 text-white text-[9px] rounded-full w-4 h-4 inline-flex items-center justify-center">
                {bookmarks.length}
              </span>
            )}
          </button>
          {aiEnabled && (
            <button
              onClick={() => {
                setAiSessionKey((key) => key + 1);
                setTab('ai');
              }}
              className={[
                'flex-1 min-h-[44px] px-2 text-sm font-medium rounded-md transition-all flex items-center justify-center gap-1 focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none',
                visibleTab === 'ai'
                  ? 'bg-white dark:bg-stone-600 text-gray-800 dark:text-gray-100 shadow-sm'
                  : 'text-gray-500 dark:text-gray-400',
              ].join(' ')}
            >
              <span className="text-emerald-500">✦</span> AI
            </button>
          )}
        </div>
        )}

        {/* Quick navigation: Surah + Verse */}
        {visibleTab === 'verses' && (
          <div className="px-4 py-2 shrink-0 flex items-center gap-2 text-base">
            <select
              value={navSurah}
              onChange={(e) => handleSurahChange(Number(e.target.value))}
              className="flex-1 min-w-0 min-h-[44px] text-[inherit] font-sans rounded-lg px-2.5 bg-stone-100 dark:bg-stone-700 text-stone-800 dark:text-stone-200 border border-transparent dark:border-stone-600 focus:outline-none focus:ring-2 focus:ring-emerald-400/50 appearance-none"
              style={{ fontSize: 'inherit' }}
            >
              {surahs.map((s) => (
                <option key={s.number} value={s.number}>
                  {s.number}. {s.englishName}
                </option>
              ))}
            </select>
            <select
              value={navVerse}
              onChange={(e) => handleVerseChange(Number(e.target.value))}
              className="w-24 min-h-[44px] text-[inherit] font-sans rounded-lg px-2.5 bg-stone-100 dark:bg-stone-700 text-stone-800 dark:text-stone-200 border border-transparent dark:border-stone-600 focus:outline-none focus:ring-2 focus:ring-emerald-400/50 appearance-none"
              style={{ fontSize: 'inherit' }}
            >
              {Array.from({ length: maxVerse }, (_, i) => i + 1).map((v) => (
                <option key={v} value={v}>Ayah {v}</option>
              ))}
            </select>
          </div>
        )}

        {/* Resource selector — collapsible */}
        {visibleTab === 'verses' && (
          <div ref={resourceSelectorRef} className="px-4 pb-2 shrink-0 relative">
            <button
              onClick={() => setResourceSelectorOpen((o) => !o)}
              aria-label="Choose translations and tafsir"
              className="w-full min-h-[44px] flex items-center justify-between text-base text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-stone-700 dark:border dark:border-stone-600 rounded-lg px-3"
            >
              <span className="truncate">
                {selectedResources.length === 0
                  ? 'Select translations/tafsir…'
                  : resourceSelectorSummary}
              </span>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className={`w-4 h-4 transition-transform ${resourceSelectorOpen ? 'rotate-180' : ''}`}>
                <path fillRule="evenodd" d="M5.22 8.22a.75.75 0 011.06 0L10 11.94l3.72-3.72a.75.75 0 111.06 1.06l-4.25 4.25a.75.75 0 01-1.06 0L5.22 9.28a.75.75 0 010-1.06z" clipRule="evenodd" />
              </svg>
            </button>
            {resourceSelectorOpen && (
              <div className="resource-selector-scroll absolute left-4 right-4 top-full mt-1 z-50 max-h-[70dvh] md:max-h-[34rem] overflow-y-scroll overscroll-contain rounded-xl bg-stone-100 dark:bg-stone-700 p-2 pb-4 space-y-0.5 shadow-xl border border-gray-200 dark:border-stone-600">
                <div className="sticky top-0 z-20 -mx-1 px-1 pb-2 bg-stone-100/95 dark:bg-stone-700/95 backdrop-blur-sm">
                  <input
                    type="search"
                    value={resourceSearch}
                    onChange={(event) => setResourceSearch(event.target.value)}
                    placeholder="Search language, translator, or author"
                    className="w-full min-h-[44px] rounded-lg border border-gray-200 dark:border-stone-600 bg-white dark:bg-stone-800 px-3 text-base text-gray-800 dark:text-gray-200 focus:outline-none focus:ring-2 focus:ring-emerald-400/50"
                  />
                </div>
                <p className="px-2 py-1.5 text-xs font-semibold text-gray-400 uppercase tracking-wider">Selected</p>
                {selectedResourceDetails.length > 0 ? (
                  selectedResourceDetails.map((selected) => (
                    <button
                      key={selected.key}
                      type="button"
                      onClick={() => toggleResourceAndClose(selected.key)}
                      className="w-full flex items-center gap-3 min-h-[44px] text-sm text-left cursor-pointer px-2 py-1.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-900/20 hover:bg-emerald-100 dark:hover:bg-emerald-900/30"
                    >
                      <input
                        type="checkbox"
                        checked
                        readOnly
                        tabIndex={-1}
                        aria-hidden="true"
                        className="w-5 h-5 accent-emerald-600 rounded shrink-0 pointer-events-none"
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-gray-700 dark:text-gray-200">{selected.name}</span>
                        <span className="block truncate text-xs capitalize text-gray-400 dark:text-gray-500">{selected.detail}</span>
                      </span>
                    </button>
                  ))
                ) : (
                  <p className="px-2 py-2 text-sm text-gray-400 dark:text-gray-500">No resources selected</p>
                )}

                <div className="my-2 border-t border-gray-300 dark:border-stone-500" />
                <p className="px-2 py-1.5 text-xs font-semibold text-gray-400 uppercase tracking-wider">Available choices</p>

                {availableTranslationGroups.map(([language, translations]) => (
                  <div key={language}>
                    <p className="px-2 py-1.5 text-xs font-semibold text-gray-400 uppercase tracking-wider">
                      {language}
                    </p>
                    {translations.map((translation) => {
                      const key = `translation:${translation.id}`;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => toggleResourceAndClose(key)}
                          className="w-full flex items-center gap-3 min-h-[44px] text-sm text-left cursor-pointer px-2 py-1.5 rounded-lg hover:bg-gray-50 dark:hover:bg-stone-600"
                        >
                          <input
                            type="checkbox"
                            checked={false}
                            readOnly
                            tabIndex={-1}
                            aria-hidden="true"
                            className="w-5 h-5 accent-emerald-600 rounded shrink-0 pointer-events-none"
                          />
                          <span className="min-w-0">
                            <span className="block truncate text-gray-700 dark:text-gray-200">{translation.name}</span>
                            {translation.authorName !== translation.name && (
                              <span className="block truncate text-xs text-gray-400 dark:text-gray-500">{translation.authorName}</span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))}
                {availableTranslationGroups.length === 0 && (
                  <p className="py-6 text-center text-sm text-gray-400 dark:text-gray-500">No translations found</p>
                )}
                <p className="mt-2 px-2 py-1.5 text-xs font-semibold text-gray-400 uppercase tracking-wider">Tafsir (English)</p>
                {FAMOUS_TAFSIRS.filter((t) => t.languageName === 'english' && !selectedResources.includes(`tafsir:${t.id}`)).map((t: TafsirInfo) => {
                  const key = `tafsir:${t.id}`;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleResourceAndClose(key)}
                      className="w-full flex items-center gap-2 min-h-[44px] text-sm text-left cursor-pointer px-2 py-1.5 rounded-lg hover:bg-gray-50 dark:hover:bg-stone-600"
                    >
                      <input
                        type="checkbox"
                        checked={false}
                        readOnly
                        tabIndex={-1}
                        aria-hidden="true"
                        className="w-5 h-5 accent-emerald-600 rounded shrink-0 pointer-events-none"
                      />
                      <span className="truncate text-gray-700 dark:text-gray-200">{t.name}</span>
                    </button>
                  );
                })}
                <p className="mt-2 px-2 py-1.5 text-xs font-semibold text-gray-400 uppercase tracking-wider">Tafsir (Arabic)</p>
                {FAMOUS_TAFSIRS.filter((t) => t.languageName === 'arabic' && !selectedResources.includes(`tafsir:${t.id}`)).map((t: TafsirInfo) => {
                  const key = `tafsir:${t.id}`;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleResourceAndClose(key)}
                      className="w-full flex items-center gap-2 min-h-[44px] text-sm text-left cursor-pointer px-2 py-1.5 rounded-lg hover:bg-gray-50 dark:hover:bg-stone-600"
                    >
                      <input
                        type="checkbox"
                        checked={false}
                        readOnly
                        tabIndex={-1}
                        aria-hidden="true"
                        className="w-5 h-5 accent-emerald-600 rounded shrink-0 pointer-events-none"
                      />
                      <span className="truncate text-gray-700 dark:text-gray-200">{t.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Prev/Next verse buttons + font controls */}
        {visibleTab === 'verses' && (
          <div className="flex items-center justify-between gap-3 mx-4 my-2 p-2 shrink-0 rounded-2xl border border-gray-200 dark:border-stone-600 bg-white dark:bg-stone-800 shadow-sm">
            <button
              onClick={() => goAdjacentVerse(1)}
              className="min-w-[48px] min-h-[48px] rounded-xl flex items-center justify-center text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-stone-700 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 hover:text-emerald-700 transition-colors active:scale-95"
              aria-label="Next verse"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-6 h-6">
                <path fillRule="evenodd" d="M11.78 5.22a.75.75 0 010 1.06L8.06 10l3.72 3.72a.75.75 0 11-1.06 1.06l-4.25-4.25a.75.75 0 010-1.06l4.25-4.25a.75.75 0 011.06 0z" clipRule="evenodd" />
              </svg>
            </button>
            <div className="flex items-center justify-center gap-2 flex-1">
              <button
                onClick={decreasePanelFont}
                disabled={panelFontScale <= 0.7}
                className="text-sm font-bold min-w-[44px] min-h-[44px] rounded-xl bg-gray-100 dark:bg-stone-700 border border-gray-200 dark:border-stone-600 text-gray-600 dark:text-gray-200 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 transition-colors disabled:opacity-30"
                title="Decrease font size"
                aria-label="Decrease translation font size"
              >
                A−
              </button>
              <button
                onClick={increasePanelFont}
                disabled={panelFontScale >= 1.6}
                className="text-sm font-bold min-w-[44px] min-h-[44px] rounded-xl bg-gray-100 dark:bg-stone-700 border border-gray-200 dark:border-stone-600 text-gray-600 dark:text-gray-200 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 transition-colors disabled:opacity-30"
                title="Increase font size"
                aria-label="Increase translation font size"
              >
                A+
              </button>
              <button
                onClick={toggleWordByWord}
                className={[
                  'text-sm font-semibold px-3 min-h-[44px] rounded-xl border transition-colors',
                  wordByWord
                    ? 'bg-emerald-100 dark:bg-emerald-900/40 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-400'
                    : 'bg-gray-100 dark:bg-stone-700 border-gray-200 dark:border-stone-600 text-gray-600 dark:text-gray-300 hover:bg-emerald-50',
                ].join(' ')}
                title="Word-by-word translation"
              >
                WBW
              </button>

            </div>
            <button
              onClick={() => goAdjacentVerse(-1)}
              className="min-w-[48px] min-h-[48px] rounded-xl flex items-center justify-center text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-stone-700 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 hover:text-emerald-700 transition-colors active:scale-95"
              aria-label="Previous verse"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-6 h-6">
                <path fillRule="evenodd" d="M8.22 5.22a.75.75 0 011.06 0l4.25 4.25a.75.75 0 010 1.06l-4.25 4.25a.75.75 0 01-1.06-1.06L11.94 10 8.22 6.28a.75.75 0 010-1.06z" clipRule="evenodd" />
              </svg>
            </button>
          </div>
        )}

        {/* Scrollable verse list */}
        <div
          className="flex-1 overflow-y-auto overscroll-contain origin-top"
          style={{ WebkitOverflowScrolling: 'touch', fontSize: `${panelFontScale * 115}%` }}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          {visibleTab === 'ai' && aiEnabled ? (
            (() => {
              const vk = (selectedVerseKey ?? activeVerseKey) || undefined;
              const surahNum = vk ? Number(vk.split(':')[0]) : verses.length > 0 ? Number(verses[0].verseKey.split(':')[0]) : undefined;
              const surah = surahNum ? surahs.find(s => s.number === surahNum) : undefined;
              return (
                <AiChat
                  key={aiSessionKey}
                  verseKey={vk}
                  verseText={verses.find(v => v.verseKey === vk)?.textUthmani}
                  translation={verses.find(v => v.verseKey === vk)?.translation}
                  surahName={surah?.englishName}
                  tier={aiTier === 'classic' ? 'classic' : 'quick'}
                />
              );
            })()
          ) : visibleTab === 'bookmarks' ? (
              <BookmarksList
                bookmarks={bookmarks}
                surahs={surahs}
                verses={verses}
                currentPage={currentPage}
                selectedVerseKey={selectedVerseKey ?? undefined}
                onNavigateToPage={(page, verseKey) => { onNavigateToPage(page, verseKey); onClose(); }}
                onToggleBookmark={onToggleBookmark}
                onSetBookmarkColor={onSetBookmarkColor}
              />
          ) : loading ? (
            <div className="flex items-center justify-center py-12">
              <div className="w-6 h-6 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : (
            <UnifiedVerseList
              verses={verses}
              activeVerseKey={activeVerseKey}
              selectedVerseKey={selectedVerseKey}
              currentPage={currentPage}
              isBookmarked={isBookmarked}
              onToggleBookmark={onToggleBookmark}
              onSetBookmarkColor={onSetBookmarkColor}
              resource={resource}
              additionalResources={additionalResources}
              translationResources={translationResources}
              getNote={getNote}
              setNote={setNote}
              hasNote={hasNote}
              wordByWord={wordByWord}
            />
          )}
        </div>
      </aside>
    </>
  );
}

// ── Sub-components ───────────────────────────────────────────────────────────

// ── UnifiedVerseList ──────────────────────────────────────────────────────────

function UnifiedVerseList({
  verses,
  activeVerseKey,
  selectedVerseKey,
  currentPage,
  isBookmarked,
  onToggleBookmark,
  onSetBookmarkColor: _onSetBookmarkColor,
  resource,
  additionalResources,
  translationResources,
  getNote,
  setNote,
  hasNote,
  wordByWord,
}: {
  verses: PageVerse[];
  activeVerseKey: string | null;
  selectedVerseKey: string | null;
  currentPage: number;
  isBookmarked: (verseKey: string) => boolean;
  onToggleBookmark: (verse: BookmarkedVerse) => void;
  onSetBookmarkColor?: (verseKey: string, color: BookmarkColor) => void;
  resource: ResourceSelection;
  additionalResources: string[];
  translationResources: TranslatorInfo[];
  getNote: (verseKey: string) => string;
  setNote: (verseKey: string, text: string) => void;
  hasNote: (verseKey: string) => boolean;
  wordByWord: boolean;
}){
  const verseRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [tafsirText, setTafsirText] = useState<Record<string, string>>({});
  const [tafsirLoading, setTafsirLoading] = useState<Set<string>>(new Set());
  const [noteOpen, setNoteOpen] = useState<Set<string>>(new Set());

  // Retry loading failed tafsir/translation for a verse
  const retryLoad = useCallback(async (cacheKey: string, verseKey: string, tafsirId: number) => {
    setTafsirText(prev => { const next = { ...prev }; delete next[cacheKey]; return next; });
    setTafsirLoading(prev => new Set(prev).add(verseKey));
    try {
      const text = await fetchVerseTafsir(verseKey, tafsirId);
      setTafsirText(prev => ({ ...prev, [cacheKey]: text }));
    } catch {
      setTafsirText(prev => ({ ...prev, [cacheKey]: 'Failed to load tafsir.' }));
    } finally {
      setTafsirLoading(prev => { const next = new Set(prev); next.delete(verseKey); return next; });
    }
  }, []);

  useEffect(() => {
    if (selectedVerseKey && verseRefs.current[selectedVerseKey]) {
      verseRefs.current[selectedVerseKey].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [selectedVerseKey]);

  const isArabicTafsir = useMemo(
    () => resource.kind === 'tafsir' && FAMOUS_TAFSIRS.find((t) => t.id === resource.id)?.languageName === 'arabic',
    [resource],
  );

  const primaryResourceName = useMemo(() => {
    if (resource.kind === 'tafsir') {
      return FAMOUS_TAFSIRS.find((t) => t.id === resource.id)?.name ?? '';
    }
    return translationResources.find((t) => t.id === resource.id)?.name ?? '';
  }, [resource, translationResources]);

  // Auto-fetch tafsir for all visible verses when a tafsir source is selected
  useEffect(() => {
    if (resource.kind !== 'tafsir') return;
    const tafsirId = resource.id;
    let cancelled = false;

    verses.forEach(async (v) => {
      const cacheKey = `${tafsirId}:${v.verseKey}`;
      if (tafsirText[cacheKey]) return;

      setTafsirLoading((prev) => new Set(prev).add(v.verseKey));
      try {
        const text = await fetchVerseTafsir(v.verseKey, tafsirId);
        if (!cancelled) {
          setTafsirText((prev) => ({ ...prev, [cacheKey]: text }));
        }
      } catch {
        if (!cancelled) {
          setTafsirText((prev) => ({ ...prev, [cacheKey]: 'Failed to load tafsir.' }));
        }
      } finally {
        if (!cancelled) {
          setTafsirLoading((prev) => {
            const next = new Set(prev);
            next.delete(v.verseKey);
            return next;
          });
        }
      }
    });

    return () => { cancelled = true; };
  }, [resource, verses]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch additional resources (translations & tafsirs)
  useEffect(() => {
    if (additionalResources.length === 0) return;
    let cancelled = false;

    const additionalTafsirIds = additionalResources
      .filter((r) => r.startsWith('tafsir:'))
      .map((r) => Number(r.split(':')[1]));

    const additionalTranslationIds = additionalResources
      .filter((r) => r.startsWith('translation:'))
      .map((r) => Number(r.split(':')[1]));

    // Fetch tafsirs per verse
    additionalTafsirIds.forEach((tafsirId) => {
      verses.forEach(async (v) => {
        const cacheKey = `${tafsirId}:${v.verseKey}`;
        if (tafsirText[cacheKey]) return;

        try {
          const text = await fetchVerseTafsir(v.verseKey, tafsirId);
          if (!cancelled) {
            setTafsirText((prev) => ({ ...prev, [cacheKey]: text }));
          }
        } catch {
          if (!cancelled) {
            setTafsirText((prev) => ({ ...prev, [cacheKey]: 'Failed to load.' }));
          }
        }
      });
    });

    // Fetch translations per page
    additionalTranslationIds.forEach(async (transId) => {
      const firstKey = verses[0]?.verseKey;
      if (!firstKey) return;
      const cacheKey = `t${transId}:p${currentPage}`;
      if (tafsirText[cacheKey + ':done']) return;

      try {
        const { fetchPageTranslation } = await import('../api/quran');
        const texts = await fetchPageTranslation(currentPage, transId);
        if (!cancelled) {
          setTafsirText((prev) => {
            const next = { ...prev, [cacheKey + ':done']: '1' };
            verses.forEach((v, i) => {
              next[`t${transId}:${v.verseKey}`] = texts[i] ?? '';
            });
            return next;
          });
        }
      } catch {
        if (!cancelled) {
          setTafsirText((prev) => {
            const next = { ...prev, [cacheKey + ':done']: '1' };
            verses.forEach((v) => { next[`t${transId}:${v.verseKey}`] = 'Failed to load.'; });
            return next;
          });
        }
      }
    });

    return () => { cancelled = true; };
  }, [additionalResources, verses, currentPage]); // eslint-disable-line react-hooks/exhaustive-deps

  // Filter verses for display: show only selected verse, or first verse if none selected
  const displayVerses = useMemo(() => {
    if (selectedVerseKey) return verses.filter(v => v.verseKey === selectedVerseKey);
    return verses.slice(0, 1);
  }, [verses, selectedVerseKey]);

  return (
    <div className="px-3 py-2 space-y-2">
      {displayVerses.map((v) => {
        const isActive = v.verseKey === activeVerseKey;
        const bookmarked = isBookmarked(v.verseKey);

        // Content below verse depends on resource type
        const isTafsir = resource.kind === 'tafsir';
        const cacheKey = isTafsir ? `${resource.id}:${v.verseKey}` : '';
        const tafsir = isTafsir ? tafsirText[cacheKey] : undefined;
        const isLoadingTafsir = isTafsir && tafsirLoading.has(v.verseKey);

        return (
          <div
            key={v.verseKey}
            ref={(el) => { verseRefs.current[v.verseKey] = el; }}
            className={[
              'rounded-xl p-3 transition-colors min-w-0',
              isActive ? 'bg-emerald-50 dark:bg-emerald-900/20' : 'bg-gray-50 dark:bg-stone-800/50',
            ].join(' ')}
          >
            {/* Verse header */}
            <div className="flex items-center justify-between gap-3 mb-3">
              <span className={[
                'text-xs font-semibold px-2 py-0.5 rounded-md',
                'text-emerald-700 bg-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-400',
              ].join(' ')}>
                {v.verseKey}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => onToggleBookmark({
                    verseKey: v.verseKey,
                    textUthmani: v.textUthmani,
                    translation: v.translation ?? '',
                    pageNumber: currentPage,
                  })}
                  title={bookmarked ? 'Remove bookmark' : 'Bookmark this verse'}
                  aria-label={bookmarked ? `Remove bookmark for verse ${v.verseKey}` : `Bookmark verse ${v.verseKey}`}
                  className={[
                    'min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border transition-all active:scale-95',
                    bookmarked
                      ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-900/40 border-emerald-200 dark:border-emerald-700 hover:text-red-500'
                      : 'text-gray-600 dark:text-gray-300 bg-white dark:bg-stone-700 border-gray-200 dark:border-stone-600 hover:text-emerald-600 hover:border-emerald-300',
                  ].join(' ')}
                >
                  <BookmarkIcon filled={bookmarked} />
                </button>
                <button
                  onClick={() => setNoteOpen((prev) => {
                    const next = new Set(prev);
                    if (next.has(v.verseKey)) next.delete(v.verseKey);
                    else next.add(v.verseKey);
                    return next;
                  })}
                  title={hasNote(v.verseKey) ? 'Edit note' : 'Add note'}
                  aria-label={hasNote(v.verseKey) ? `Edit note for verse ${v.verseKey}` : `Add note to verse ${v.verseKey}`}
                  className={[
                    'min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border transition-all active:scale-95',
                    hasNote(v.verseKey)
                      ? 'text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/30 border-amber-200 dark:border-amber-700'
                      : 'text-gray-600 dark:text-gray-300 bg-white dark:bg-stone-700 border-gray-200 dark:border-stone-600 hover:text-amber-600 hover:border-amber-300',
                  ].join(' ')}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
                    <path d="M2.695 14.763l-1.262 3.154a.5.5 0 00.65.65l3.155-1.262a4 4 0 001.343-.885L17.5 5.5a2.121 2.121 0 00-3-3L3.58 13.42a4 4 0 00-.885 1.343z" />
                  </svg>
                </button>
                <button
                  onClick={async () => {
                    const url = `https://quran.alqari.no/${v.verseKey.replace(':', '/')}`;
                    const text = `${v.textUthmani}\n\n${v.translation ? stripHtml(v.translation) : ''}\n\n— Quran ${v.verseKey}\n\nShared via Mushaf Al-Qari`;
                    const clipboardText = `${text}\n${url}`.trim();
                    try {
                      if (navigator.share) {
                        await navigator.share({
                          title: `Mushaf Al-Qari — Quran ${v.verseKey}`,
                          text: text.trim(),
                          url,
                        });
                      } else {
                        await navigator.clipboard.writeText(clipboardText);
                        alert('Verse copied to clipboard!');
                      }
                    } catch {
                      const ta = document.createElement('textarea');
                      ta.value = clipboardText;
                      ta.style.position = 'fixed';
                      ta.style.opacity = '0';
                      document.body.appendChild(ta);
                      ta.select();
                      document.execCommand('copy');
                      document.body.removeChild(ta);
                      alert('Verse copied to clipboard!');
                    }
                  }}
                  title="Share verse"
                  aria-label={`Share verse ${v.verseKey}`}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-gray-200 dark:border-stone-600 bg-white dark:bg-stone-700 text-gray-600 dark:text-gray-300 hover:text-blue-600 hover:border-blue-300 dark:hover:border-blue-700 transition-all active:scale-95"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
                    <path d="M13 4.5a2.5 2.5 0 11.702 1.737L6.97 9.604a2.518 2.518 0 010 .799l6.733 3.365a2.5 2.5 0 11-.671 1.341l-6.733-3.366a2.5 2.5 0 110-3.482l6.733-3.366A2.52 2.52 0 0113 4.5z" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Arabic text — word-by-word or plain */}
            {wordByWord && v.words && v.words.length > 0 ? (
              <div className="flex flex-wrap gap-x-3 gap-y-2 mb-2 justify-center" dir="rtl">
                {v.words.filter(w => w.charType === 'word').map((w) => (
                  <span key={w.position} className="inline-flex flex-col items-center">
                    <span className="font-arabic text-[1em] text-gray-800 dark:text-gray-200" dir="rtl">{w.textUthmani}</span>
                    <span className="text-[0.6875em] text-emerald-600 dark:text-emerald-400 leading-tight">{w.transliteration}</span>
                    <span className="text-[0.6875em] text-gray-500 dark:text-gray-400 leading-tight">{w.translation}</span>
                  </span>
                ))}
              </div>
            ) : (
              <span className="font-arabic text-[1em] leading-loose text-gray-800 dark:text-gray-200 mb-2 break-words overflow-hidden block" dir="rtl">{v.textUthmani}</span>
            )}

            {/* Resource name label */}
            {primaryResourceName && (
              <p className="text-[0.6875em] font-medium text-emerald-600 dark:text-emerald-400 mb-1 tracking-wide uppercase">{primaryResourceName}</p>
            )}

            {/* Content: either translation or tafsir */}
            {isTafsir ? (
              isLoadingTafsir ? (
                <div className="flex items-center gap-2 py-2">
                  <div className="w-4 h-4 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
                  <span className="text-xs text-gray-400">Loading tafsir…</span>
                </div>
              ) : tafsir?.startsWith('Failed') ? (
                <div className="flex items-center gap-2 py-2">
                  <span className="text-xs text-gray-400 italic">{tafsir}</span>
                  <button
                    onClick={() => retryLoad(cacheKey, v.verseKey, resource.id)}
                    className="text-[0.6875em] px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-200 transition-colors"
                  >
                    ↻ Retry
                  </button>
                </div>
              ) : tafsir ? (
                <>
                  <div
                    className={[
                      'text-gray-700 dark:text-gray-300 leading-[1.8] prose prose-sm max-w-none [&_h1]:font-bold [&_h1]:mt-2 [&_h2]:font-semibold [&_p]:my-1 dark:[&_*]:!text-gray-300',
                      isArabicTafsir
                        ? 'font-arabic text-[1em] [&_h1]:text-[1.125em] [&_h2]:text-[1em]'
                        : 'text-[1em] [&_h1]:text-[1.125em] [&_h2]:text-[1em]',
                    ].join(' ')}
                    dir={isArabicTafsir ? 'rtl' : 'ltr'}
                    dangerouslySetInnerHTML={{ __html: tafsir }}
                  />
                </>
              ) : (
                <p className="text-sm text-gray-400 italic">No tafsir available.</p>
              )
            ) : v.translation ? (
              <p className="text-[1em] text-gray-700 dark:text-gray-300 leading-[1.8] break-words">
                {stripHtml(v.translation)}
              </p>
            ) : null}

            {/* Additional resources */}
            {additionalResources.length > 0 && additionalResources.map((resKey) => {
              const [kind, idStr] = resKey.split(':');
              const id = Number(idStr);
              let cacheKey: string;
              let label: string;
              let isArabic = false;

              if (kind === 'tafsir') {
                cacheKey = `${id}:${v.verseKey}`;
                const tInfo = FAMOUS_TAFSIRS.find((t) => t.id === id);
                if (!tInfo) return null;
                label = tInfo.name;
                isArabic = tInfo.languageName === 'arabic';
              } else {
                cacheKey = `t${id}:${v.verseKey}`;
                const tInfo = translationResources.find((t) => t.id === id);
                if (!tInfo) return null;
                label = tInfo.name;
              }

              const addText = tafsirText[cacheKey];
              return (
                <div key={resKey} className="mt-3 pt-3 border-t border-gray-200/60 dark:border-stone-700">
                  <p className="text-[0.6875em] font-medium text-emerald-600 dark:text-emerald-400 mb-1 tracking-wide uppercase">{label}</p>
                  {addText?.startsWith('Failed') ? (
                    <div className="flex items-center gap-2 py-1">
                      <span className="text-xs text-gray-400 italic">{addText}</span>
                      <button
                        onClick={() => {
                          setTafsirText(prev => { const next = { ...prev }; delete next[cacheKey]; return next; });
                          if (kind === 'tafsir') retryLoad(cacheKey, v.verseKey, id);
                        }}
                        className="text-[0.6875em] px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-200 transition-colors"
                      >
                        ↻ Retry
                      </button>
                    </div>
                  ) : addText ? (
                    <div
                      className={[
                        'text-gray-700 dark:text-gray-300 leading-[1.8] prose prose-sm max-w-none [&_h1]:font-bold [&_h1]:mt-2 [&_h2]:font-semibold [&_p]:my-1 dark:[&_*]:!text-gray-300',
                        isArabic ? 'font-arabic text-[1em]' : 'text-[1em]',
                      ].join(' ')}
                      dir={isArabic ? 'rtl' : 'ltr'}
                      dangerouslySetInnerHTML={{ __html: addText }}
                    />
                  ) : (
                    <div className="flex items-center gap-2 py-1">
                      <div className="w-3 h-3 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" />
                      <span className="text-xs text-gray-400">Loading…</span>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Personal note */}
            {noteOpen.has(v.verseKey) && (
              <div className="mt-3 pt-3 border-t border-gray-200/60 dark:border-stone-700">
                <label className="text-[0.6875em] font-medium text-amber-600 dark:text-amber-400 block mb-1 tracking-wide uppercase">Personal Note</label>
                <textarea
                  className="w-full text-base rounded-lg px-3 py-2 bg-amber-50/50 dark:bg-stone-700 dark:text-stone-200 dark:placeholder-stone-400 border border-transparent dark:border-stone-600 focus:outline-none focus:ring-2 focus:ring-amber-400/50 resize-y min-h-[60px]"
                  placeholder="Write your note here…"
                  value={getNote(v.verseKey)}
                  onChange={(e) => setNote(v.verseKey, e.target.value)}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function BookmarkIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 20 20"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={filled ? 0 : 1.5}
      className="w-5 h-5"
    >
      <path d="M5 2a2 2 0 00-2 2v14l7-3 7 3V4a2 2 0 00-2-2H5z" />
    </svg>
  );
}

// ── BookmarksList ─────────────────────────────────────────────────────────────

function BookmarksList({
  bookmarks,
  surahs,
  verses,
  currentPage,
  selectedVerseKey,
  onNavigateToPage,
  onToggleBookmark,
  onSetBookmarkColor,
}: {
  bookmarks: BookmarkedVerse[];
  surahs: SurahMeta[];
  verses: PageVerse[];
  currentPage: number;
  selectedVerseKey?: string;
  onNavigateToPage: (page: number, verseKey?: string) => void;
  onToggleBookmark: (verse: BookmarkedVerse) => void;
  onSetBookmarkColor?: (verseKey: string, color: BookmarkColor) => void;
}){
  // Build the unified list: selected verse at top (if not already bookmarked), then bookmarked verses
  const isSelectedBookmarked = selectedVerseKey ? bookmarks.some(b => b.verseKey === selectedVerseKey) : false;
  const selectedVerse = selectedVerseKey ? verses.find(v => v.verseKey === selectedVerseKey) : undefined;

  const showSelectedAtTop = selectedVerseKey && !isSelectedBookmarked && selectedVerse;

  if (!showSelectedAtTop && bookmarks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-6 text-center gap-3">
        <BookmarkIcon filled={false} />
        <p className="text-sm text-gray-500">No bookmarks yet.</p>
        <p className="text-xs text-gray-400">Tap a verse to select it, then choose a color to bookmark.</p>
      </div>
    );
  }

  const renderVerseCard = (
    verseKey: string,
    textUthmani: string,
    translation: string | undefined,
    pageNumber: number,
    bmColor: BookmarkColor | undefined,
    isTemporary: boolean,
  ) => {
    const [surahNum, ayahNum] = verseKey.split(':').map(Number);
    const surah = surahs.find((s) => s.number === surahNum);
    const surahName = surah?.englishName ?? `Surah ${surahNum}`;
    const isSelected = verseKey === selectedVerseKey;
    const displayColor = bmColor ?? 'green';

    return (
      <div
        key={verseKey}
        className="rounded-xl p-3 bg-gray-50 dark:bg-stone-800/50 cursor-pointer hover:bg-gray-100 dark:hover:bg-stone-800 transition-colors"
        onClick={() => onNavigateToPage(pageNumber, verseKey)}
      >
        <div className="flex items-center justify-between mb-2">
          <span
            className="text-xs font-semibold px-2 py-0.5 rounded-md"
            style={{
              color: bmColor ? BOOKMARK_COLORS[displayColor].hex : '#059669',
              backgroundColor: bmColor ? `${BOOKMARK_COLORS[displayColor].hex}15` : '#05966915',
            }}
          >
            {surahName} · Ayah {ayahNum}
          </span>
          <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
            {isSelected && (Object.keys(BOOKMARK_COLORS) as BookmarkColor[]).map((color) => {
              const { hex, label } = BOOKMARK_COLORS[color];
              const isActive = bmColor === color;
              return (
                <button
                  key={color}
                  onClick={() => {
                    if (isActive) {
                      onToggleBookmark({ verseKey, textUthmani, translation: translation || '', pageNumber, color });
                    } else if (isTemporary) {
                      onToggleBookmark({ verseKey, textUthmani, translation: translation || '', pageNumber, color });
                    } else {
                      onSetBookmarkColor?.(verseKey, color);
                    }
                  }}
                  className="p-1 rounded-lg hover:opacity-70 transition-transform hover:scale-110 active:scale-95"
                  style={{ color: hex }}
                  title={label}
                >
                  <BookmarkIcon filled={isActive} />
                </button>
              );
            })}
            {!isSelected && bmColor && (
              <button
                onClick={() => onToggleBookmark({ verseKey, textUthmani, translation: translation || '', pageNumber, color: bmColor })}
                title="Remove bookmark"
                className="p-1 rounded-lg hover:opacity-70 transition-colors"
                style={{ color: BOOKMARK_COLORS[displayColor].hex }}
              >
                <BookmarkIcon filled={true} />
              </button>
            )}
          </div>
        </div>
        <div>
          <p className="font-arabic text-[1.125em] leading-loose text-gray-800 dark:text-gray-200 mb-1.5 break-words" dir="rtl">
            {textUthmani}
          </p>
          {translation && (
            <p className="text-[1em] text-gray-600 dark:text-gray-400 leading-relaxed break-words">
              {stripHtml(translation)}
            </p>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="px-3 py-2 space-y-2">
      {/* Selected verse at top (temporary, not yet bookmarked) */}
      {showSelectedAtTop && renderVerseCard(
        selectedVerseKey,
        selectedVerse.textUthmani,
        selectedVerse.translation,
        currentPage,
        undefined,
        true,
      )}
      {/* Bookmarked verses */}
      {bookmarks.map((b) => renderVerseCard(
        b.verseKey,
        b.textUthmani,
        b.translation,
        b.pageNumber,
        b.color ?? 'green',
        false,
      ))}
    </div>
  );
}
