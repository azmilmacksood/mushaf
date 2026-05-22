import { useState, useCallback, useRef, useEffect } from 'react';
import type { SurahMeta } from '../api/quran';
import { searchQuran, fetchVersePageNumber } from '../api/quran';
import type { SearchResult } from '../api/quran';
import { useVoiceSearch } from '../hooks/useVoiceSearch';
import type { BookmarkedVerse } from '../hooks/useBookmarks';
import { BOOKMARK_COLORS } from '../hooks/useBookmarks';

// Standard Juz → starting page mapping (Medina Mushaf)
const JUZ_PAGES: Record<number, number> = {
  1: 1, 2: 22, 3: 42, 4: 62, 5: 82, 6: 102, 7: 121, 8: 142,
  9: 162, 10: 182, 11: 201, 12: 222, 13: 242, 14: 262, 15: 282,
  16: 302, 17: 322, 18: 342, 19: 362, 20: 382, 21: 402, 22: 422,
  23: 442, 24: 462, 25: 482, 26: 502, 27: 522, 28: 542, 29: 562, 30: 582,
};

function getActiveJuz(page: number): number {
  let juz = 1;
  for (let j = 30; j >= 1; j--) {
    if (page >= JUZ_PAGES[j]) { juz = j; break; }
  }
  return juz;
}

type Tab = 'surah' | 'juz' | 'bookmarked';

interface SidebarProps {
  surahs: SurahMeta[];
  currentPage: number;
  activeSurah: SurahMeta | null;
  open: boolean;
  activeTab?: Tab;
  onClose: () => void;
  onSelectPage: (page: number, verseKey?: string) => void;
  favorites: Set<number>;
  onToggleFavorite: (surahNumber: number) => void;
  verseBookmarks: BookmarkedVerse[];
  onRemoveVerseBookmark: (verse: BookmarkedVerse) => void;
  onToggleSettings?: () => void;
  inline?: boolean;
}

export function Sidebar({ surahs, currentPage, activeSurah, open, activeTab, onClose, onSelectPage, favorites, onToggleFavorite, verseBookmarks, onRemoveVerseBookmark, onToggleSettings, inline = false }: SidebarProps) {
  const [tab, setTab] = useState<Tab>('surah');
  const activeJuz = getActiveJuz(currentPage);

  // Sync tab when sidebar opens with a specific tab request
  useEffect(() => {
    if (open && activeTab) setTab(activeTab);
  }, [open, activeTab]);

  const asideRef = useRef<HTMLDivElement>(null);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searchTotal, setSearchTotal] = useState(0);
  const [searchLoading, setSearchLoading] = useState(false);
  const searchAbort = useRef<AbortController | null>(null);

  const handleSearch = useCallback(async (query: string) => {
    if (!query.trim()) {
      setSearchResults([]);
      setSearchTotal(0);
      return;
    }
    searchAbort.current?.abort();
    const ctrl = new AbortController();
    searchAbort.current = ctrl;
    setSearchLoading(true);
    try {
      const data = await searchQuran(query.trim());
      if (!ctrl.signal.aborted) {
        setSearchResults(data.results);
        setSearchTotal(data.totalResults);
      }
    } catch {
      if (!ctrl.signal.aborted) {
        setSearchResults([]);
        setSearchTotal(0);
      }
    } finally {
      if (!ctrl.signal.aborted) setSearchLoading(false);
    }
  }, []);

  // Voice search — when transcript received, put in search box and trigger search
  const voiceSearch = useVoiceSearch(useCallback((transcript: string) => {
    setSearchQuery(transcript);
    handleSearch(transcript);
  }, [handleSearch]));

  const handleSearchResultClick = useCallback(async (verseKey: string) => {
    try {
      const page = await fetchVersePageNumber(verseKey);
      onSelectPage(page, verseKey);
    } catch { /* ignore */ }
  }, [onSelectPage]);

  return (
    <>
      <aside
        ref={asideRef}
        className={[
          'z-40 bg-stone-100 dark:bg-stone-900 flex flex-col shrink-0 min-h-0',
          inline
            ? 'left-0 top-0 h-full border-r border-gray-200 dark:border-stone-700'
            : [
                'fixed inset-0 h-dvh transition-[transform] duration-300 ease-out',
                open ? 'translate-y-0' : 'translate-y-full',
              ].join(' '),
        ].join(' ')}
        dir="ltr"
        style={{
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          paddingTop: 'env(safe-area-inset-top, 0px)',
        }}
      >
        {/* Close button (mobile full-screen) */}
        <div className={`${inline ? 'hidden' : ''} flex justify-end px-3 pt-2 capacitor:pt-0 shrink-0`}>
          <button onClick={onClose} className="p-3 min-h-[44px] min-w-[44px] flex items-center justify-center text-gray-500 dark:text-gray-400 rounded-full hover:bg-gray-100 dark:hover:bg-stone-700 focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none transition-colors" aria-label="Close">
            <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        {/* Search bar */}
        <div className={`px-4 pt-[max(0.75rem,env(safe-area-inset-top,0px))] ${inline ? '' : 'pt-2 capacitor:pt-0'} pb-2.5 capacitor:pb-1.5 shrink-0`}>
          <div className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSearch(searchQuery); }}
              placeholder={voiceSearch.status === 'listening' ? 'Listening…' : voiceSearch.status === 'processing' ? 'Processing…' : 'Search Quran…'}
              className={`w-full text-sm rounded-xl pl-9 pr-16 py-2.5 min-h-[44px] bg-gray-100 dark:bg-stone-800 dark:text-stone-200 border ${voiceSearch.status === 'listening' ? 'border-red-400 ring-2 ring-red-400/30' : 'border-transparent dark:border-stone-700'} focus:outline-none focus:ring-2 focus:ring-emerald-400/50 placeholder:text-gray-400 transition-shadow`}
            />
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
              <path fillRule="evenodd" d="M9 3.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM2 9a7 7 0 1112.452 4.391l3.328 3.329a.75.75 0 11-1.06 1.06l-3.329-3.328A7 7 0 012 9z" clipRule="evenodd" />
            </svg>
            {searchQuery && (
              <button
                onClick={() => { setSearchQuery(''); setSearchResults([]); setSearchTotal(0); }}
                className="absolute right-10 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5">
                  <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
                </svg>
              </button>
            )}
            {/* Voice search button */}
            <button
              onClick={() => {
                if (voiceSearch.status === 'listening') {
                  voiceSearch.stop();
                } else if (voiceSearch.status === 'idle' || voiceSearch.status === 'error') {
                  setSearchQuery('');
                  setSearchResults([]);
                  setSearchTotal(0);
                  voiceSearch.start();
                }
              }}
              disabled={voiceSearch.status === 'processing' || voiceSearch.status === 'loading-model'}
              className={`absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg transition-colors ${
                voiceSearch.status === 'listening'
                  ? 'text-red-500 bg-red-50 dark:bg-red-900/30 animate-pulse'
                  : voiceSearch.status === 'processing' || voiceSearch.status === 'loading-model'
                    ? 'text-gray-300 dark:text-stone-600'
                    : 'text-gray-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/20'
              }`}
              aria-label={voiceSearch.status === 'listening' ? 'Stop voice search' : 'Voice search'}
              title={voiceSearch.status === 'listening' ? 'Stop' : voiceSearch.status === 'loading-model' ? 'Loading model…' : 'Search by voice'}
            >
              {voiceSearch.status === 'loading-model' || voiceSearch.status === 'processing' ? (
                <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" opacity="0.3" />
                  <path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
                  <path d="M8.25 4.5a3.75 3.75 0 117.5 0v8.25a3.75 3.75 0 11-7.5 0V4.5z" />
                  <path d="M6 10.5a.75.75 0 01.75.75v1.5a5.25 5.25 0 1010.5 0v-1.5a.75.75 0 011.5 0v1.5a6.751 6.751 0 01-6 6.709v2.291h3a.75.75 0 010 1.5h-7.5a.75.75 0 010-1.5h3v-2.291a6.751 6.751 0 01-6-6.709v-1.5A.75.75 0 016 10.5z" />
                </svg>
              )}
            </button>
          </div>
          {voiceSearch.status === 'error' && voiceSearch.errorMessage && (
            <p className="text-xs text-red-500 mt-1 px-1">{voiceSearch.errorMessage}</p>
          )}
        </div>

        {/* Tabs — pill style */}
        <div className="flex mx-4 mb-2 p-0.5 bg-gray-100 dark:bg-stone-800 dark:border dark:border-stone-700 rounded-lg shrink-0">
          <button
            onClick={() => setTab('surah')}
            className={[
              'flex-1 py-2.5 text-xs font-medium rounded-md transition-all focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none',
              tab === 'surah'
                ? 'bg-white dark:bg-stone-600 text-gray-800 dark:text-gray-100 shadow-sm'
                : 'text-gray-500 dark:text-gray-400',
            ].join(' ')}
          >
            Surah
          </button>
          <button
            onClick={() => setTab('juz')}
            className={[
              'flex-1 py-2.5 text-xs font-medium rounded-md transition-all focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none',
              tab === 'juz'
                ? 'bg-white dark:bg-stone-600 text-gray-800 dark:text-gray-100 shadow-sm'
                : 'text-gray-500 dark:text-gray-400',
            ].join(' ')}
          >
            Juz
          </button>
          <button
            onClick={() => setTab('bookmarked')}
            className={[
              'flex-1 py-2.5 text-xs font-medium rounded-md transition-all flex items-center justify-center gap-1 focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none',
              tab === 'bookmarked'
                ? 'bg-white dark:bg-stone-600 text-gray-800 dark:text-gray-100 shadow-sm'
                : 'text-gray-500 dark:text-gray-400',
            ].join(' ')}
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5">
              <path fillRule="evenodd" d="M10 2c-1.716 0-3.408.106-5.07.31C3.806 2.45 3 3.414 3 4.517V17.25a.75.75 0 001.075.676L10 15.082l5.925 2.844A.75.75 0 0017 17.25V4.517c0-1.103-.806-2.068-1.93-2.207A41.403 41.403 0 0010 2z" clipRule="evenodd" />
            </svg>
            Bookmarked
            {(favorites.size + verseBookmarks.length) > 0 && (
              <span className="bg-emerald-600 text-white text-[9px] rounded-full w-4 h-4 inline-flex items-center justify-center">{favorites.size + verseBookmarks.length}</span>
            )}
          </button>
        </div>

        {/* Scrollable list */}
        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {searchResults.length > 0 || searchLoading ? (
            <div className="p-3">
              {searchLoading ? (
                <div className="flex items-center justify-center py-8">
                  <div className="w-5 h-5 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
                </div>
              ) : (
                <>
                  <p className="text-xs text-gray-500 dark:text-stone-400 mb-2">{searchTotal} results found</p>
                  <div className="space-y-2">
                    {searchResults.map((r) => (
                      <button
                        key={r.verseKey}
                        onClick={() => { handleSearchResultClick(r.verseKey); onClose(); }}
                        className="w-full text-left p-2 rounded-lg border border-gray-100 dark:border-stone-700 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 transition-colors"
                      >
                        <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">{r.verseKey}</span>
                        <p
                          className="text-xs text-gray-600 dark:text-stone-300 mt-0.5 line-clamp-2"
                          dangerouslySetInnerHTML={{ __html: r.highlightedText }}
                        />
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : tab === 'surah' ? (
            <SurahList
              surahs={surahs}
              activeSurah={activeSurah}
              favorites={favorites}
              onSelect={(s) => { onSelectPage(s.pages[0]); onClose(); }}
              onToggleFavorite={onToggleFavorite}
            />
          ) : tab === 'bookmarked' ? (
            <BookmarkedList
              surahs={surahs}
              activeSurah={activeSurah}
              favorites={favorites}
              verseBookmarks={verseBookmarks}
              onSelect={(s) => { onSelectPage(s.pages[0]); onClose(); }}
              onToggleFavorite={onToggleFavorite}
              onNavigateToVerse={(page, verseKey) => { onSelectPage(page, verseKey); onClose(); }}
              onRemoveVerseBookmark={onRemoveVerseBookmark}
            />
          ) : (
            <JuzList
              activeJuz={activeJuz}
              onSelect={(juz) => { onSelectPage(JUZ_PAGES[juz]); onClose(); }}
            />
          )}
        </div>

        {/* Settings button — bottom of sidebar */}
        {onToggleSettings && (
          <div className="shrink-0 px-4 py-2 capacitor:py-1 border-t border-gray-200 dark:border-stone-700">
            <button
              onClick={() => { onToggleSettings(); onClose(); }}
              className="text-sm text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 min-h-[44px] px-2 py-2 rounded-lg hover:bg-gray-100 dark:hover:bg-stone-700 focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none transition-colors"
              aria-label="Settings"
            >
              Settings
            </button>
          </div>
        )}
      </aside>
    </>
  );
}

function SurahListItem({ surah, isActive, isFavorite, onSelect, onToggleFavorite }: {
  surah: SurahMeta;
  isActive: boolean;
  isFavorite: boolean;
  onSelect: (s: SurahMeta) => void;
  onToggleFavorite: (surahNumber: number) => void;
}) {
  return (
    <div className={[
      'flex items-center mx-3 mb-0.5 rounded-xl transition-colors',
      isActive ? 'bg-emerald-50 dark:bg-emerald-900/20' : 'hover:bg-gray-50 dark:hover:bg-stone-800',
    ].join(' ')}>
      <button
        onClick={() => onSelect(surah)}
        className="flex items-center gap-3 px-3 py-2.5 text-left flex-1 min-w-0"
      >
        <span className={[
          'w-7 h-7 rounded-lg flex items-center justify-center text-[11px] font-semibold shrink-0',
          isActive ? 'bg-emerald-600 text-white' : 'bg-gray-100 dark:bg-stone-700 text-gray-500 dark:text-gray-400',
        ].join(' ')}>
          {surah.number}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between">
            <span className={[
              'text-sm font-medium truncate',
              isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-gray-700 dark:text-gray-200',
            ].join(' ')}>{surah.englishName}</span>
            <span className="text-sm font-arabic shrink-0 ml-2 text-gray-500 dark:text-gray-400" dir="rtl">{surah.name}</span>
          </div>
          <div className="text-[11px] text-gray-400 dark:text-gray-500">{surah.numberOfAyahs} verses · {surah.revelationType}</div>
        </div>
      </button>
      <button
        onClick={(e) => { e.stopPropagation(); onToggleFavorite(surah.number); }}
        className={[
          'px-2.5 py-2.5 shrink-0 transition-colors',
          isFavorite ? 'text-emerald-500' : 'text-gray-300 dark:text-gray-600 hover:text-emerald-400',
        ].join(' ')}
        title={isFavorite ? 'Remove bookmark' : 'Bookmark surah'}
        aria-label={isFavorite ? `Remove ${surah.englishName} bookmark` : `Bookmark ${surah.englishName}`}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
          <path fillRule="evenodd" d="M10 2c-1.716 0-3.408.106-5.07.31C3.806 2.45 3 3.414 3 4.517V17.25a.75.75 0 001.075.676L10 15.082l5.925 2.844A.75.75 0 0017 17.25V4.517c0-1.103-.806-2.068-1.93-2.207A41.403 41.403 0 0010 2z" clipRule="evenodd" />
        </svg>
      </button>
    </div>
  );
}

function SurahList({ surahs, activeSurah, favorites, onSelect, onToggleFavorite }: {
  surahs: SurahMeta[];
  activeSurah: SurahMeta | null;
  favorites: Set<number>;
  onSelect: (s: SurahMeta) => void;
  onToggleFavorite: (surahNumber: number) => void;
}) {
  const activeRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (activeRef.current) {
      activeRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [activeSurah?.number]);

  return (
    <ul className="py-1">
      {surahs.map((s) => (
        <li key={s.number} ref={activeSurah?.number === s.number ? activeRef : undefined}>
          <SurahListItem
            surah={s}
            isActive={activeSurah?.number === s.number}
            isFavorite={favorites.has(s.number)}
            onSelect={onSelect}
            onToggleFavorite={onToggleFavorite}
          />
        </li>
      ))}
    </ul>
  );
}

function BookmarkedList({ surahs, activeSurah, favorites, verseBookmarks, onSelect, onToggleFavorite, onNavigateToVerse, onRemoveVerseBookmark }: {
  surahs: SurahMeta[];
  activeSurah: SurahMeta | null;
  favorites: Set<number>;
  verseBookmarks: BookmarkedVerse[];
  onSelect: (s: SurahMeta) => void;
  onToggleFavorite: (surahNumber: number) => void;
  onNavigateToVerse: (page: number, verseKey: string) => void;
  onRemoveVerseBookmark: (verse: BookmarkedVerse) => void;
}) {
  const favSurahs = surahs.filter((s) => favorites.has(s.number));
  const hasSurahs = favSurahs.length > 0;
  const hasVerses = verseBookmarks.length > 0;

  if (!hasSurahs && !hasVerses) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-6 text-center text-gray-400 dark:text-gray-500">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-12 h-12 mb-3 text-gray-200 dark:text-gray-600">
          <path fillRule="evenodd" d="M6.32 2.577a49.255 49.255 0 0111.36 0c1.497.174 2.57 1.46 2.57 2.93V21a.75.75 0 01-1.085.67L12 18.089l-7.165 3.583A.75.75 0 013.75 21V5.507c0-1.47 1.073-2.756 2.57-2.93z" clipRule="evenodd" />
        </svg>
        <p className="text-sm font-medium">No bookmarks yet</p>
        <p className="text-xs mt-1">Tap the bookmark icon next to any Surah, or tap a verse to bookmark it</p>
      </div>
    );
  }

  return (
    <div className="py-1">
      {hasSurahs && (
        <>
          <div className="px-4 py-2 text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">Surahs</div>
          <ul>
            {favSurahs.map((s) => (
              <li key={s.number}>
                <SurahListItem
                  surah={s}
                  isActive={activeSurah?.number === s.number}
                  isFavorite={true}
                  onSelect={onSelect}
                  onToggleFavorite={onToggleFavorite}
                />
              </li>
            ))}
          </ul>
        </>
      )}
      {hasVerses && (
        <>
          <div className="px-4 py-2 text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">Verses</div>
          <ul className="px-3 space-y-1">
            {verseBookmarks.map((b) => (
              <BookmarkedVerseItem
                key={b.verseKey}
                bookmark={b}
                surahs={surahs}
                onNavigate={() => onNavigateToVerse(b.pageNumber, b.verseKey)}
                onRemove={() => onRemoveVerseBookmark(b)}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function BookmarkedVerseItem({ bookmark, surahs, onNavigate, onRemove }: {
  bookmark: BookmarkedVerse;
  surahs: SurahMeta[];
  onNavigate: () => void;
  onRemove: () => void;
}) {
  const [swipeX, setSwipeX] = useState(0);
  const [swiping, setSwiping] = useState(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const confirmed = useRef(false);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    confirmed.current = false;
    setSwiping(false);
  }, []);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (!touchStart.current) return;
    const dx = e.touches[0].clientX - touchStart.current.x;
    const dy = e.touches[0].clientY - touchStart.current.y;
    // Only start horizontal swipe if clearly horizontal
    if (!swiping && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      setSwiping(true);
    }
    if (swiping) {
      // Only allow left swipe (negative)
      setSwipeX(Math.min(0, dx));
    }
  }, [swiping]);

  const handleTouchEnd = useCallback(() => {
    if (swipeX < -80) {
      confirmed.current = true;
      setSwipeX(-300);
      setTimeout(onRemove, 200);
    } else {
      setSwipeX(0);
    }
    setSwiping(false);
    touchStart.current = null;
  }, [swipeX, onRemove]);

  const [surahNum, ayahNum] = bookmark.verseKey.split(':').map(Number);
  const surah = surahs.find((s) => s.number === surahNum);
  const color = bookmark.color ? BOOKMARK_COLORS[bookmark.color].hex : '#059669';

  return (
    <li className="relative overflow-hidden rounded-lg">
      {/* Red background revealed on swipe */}
      <div className="absolute inset-0 bg-red-500 flex items-center justify-end pr-4 rounded-lg">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5 text-white">
          <path fillRule="evenodd" d="M8.75 1A2.75 2.75 0 006 3.75v.443c-.795.077-1.584.176-2.365.298a.75.75 0 10.23 1.482l.149-.022 1.005 11.969A2.75 2.75 0 007.77 20h4.46a2.75 2.75 0 002.752-2.58l1.005-11.97.148.023a.75.75 0 00.23-1.482A41.03 41.03 0 0014 4.193V3.75A2.75 2.75 0 0011.25 1h-2.5z" clipRule="evenodd" />
        </svg>
      </div>
      {/* Card content */}
      <div
        className="relative bg-gray-50 dark:bg-stone-800/70 rounded-lg p-2.5 cursor-pointer active:bg-gray-100 dark:active:bg-stone-700"
        style={{
          transform: `translateX(${swipeX}px)`,
          transition: swiping ? 'none' : 'transform 0.2s ease',
        }}
        onClick={() => { if (!swiping && swipeX === 0) onNavigate(); }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <div className="flex items-center gap-2 mb-1">
          <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
          <span className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
            {surah?.englishName ?? `Surah ${surahNum}`} · Ayah {ayahNum}
          </span>
        </div>
        <p className="font-arabic text-sm leading-relaxed text-gray-800 dark:text-gray-200 line-clamp-2" dir="rtl">
          {bookmark.textUthmani}
        </p>
      </div>
    </li>
  );
}

function JuzList({ activeJuz, onSelect }: {
  activeJuz: number;
  onSelect: (juz: number) => void;
}) {
  return (
    <ul className="py-1">
      {Array.from({ length: 30 }, (_, i) => i + 1).map((juz) => {
        const isActive = juz === activeJuz;
        return (
          <li key={juz}>
            <button
              onClick={() => onSelect(juz)}
              className={[
                'w-[calc(100%-1.5rem)] flex items-center gap-3 mx-3 px-3 py-2.5 rounded-xl text-left transition-colors',
                isActive
                  ? 'bg-emerald-50 dark:bg-emerald-900/20'
                  : 'hover:bg-gray-50 dark:hover:bg-stone-800',
              ].join(' ')}
            >
              <span className={[
                'w-7 h-7 rounded-lg flex items-center justify-center text-[11px] font-semibold shrink-0',
                isActive ? 'bg-emerald-600 text-white' : 'bg-gray-100 dark:bg-stone-700 text-gray-500 dark:text-gray-400',
              ].join(' ')}>
                {juz}
              </span>
              <div>
                <span className={[
                  'text-sm font-medium',
                  isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-gray-700 dark:text-gray-200',
                ].join(' ')}>Juz {juz}</span>
                <div className="text-[11px] text-gray-400 dark:text-gray-500">Page {JUZ_PAGES[juz]}</div>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
