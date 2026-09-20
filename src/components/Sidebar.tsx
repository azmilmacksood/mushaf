import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import type { PageVerse, SurahMeta } from '../api/quran';
import { searchQuran, fetchVersePageNumber } from '../api/quran';
import type { SearchResult } from '../api/quran';
import type { BookmarkedVerse } from '../hooks/useBookmarks';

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

export type NavigationTab = 'surah' | 'juz' | 'bookmarked';

export interface SidebarProps {
  surahs: SurahMeta[];
  currentPage: number;
  activeSurah: SurahMeta | null;
  open: boolean;
  activeTab?: NavigationTab;
  onClose: () => void;
  onSelectPage: (page: number, verseKey?: string, openPanel?: boolean) => void;
  favorites: Set<number>;
  onToggleFavorite: (surahNumber: number) => void;
  verseBookmarks: BookmarkedVerse[];
  onRemoveVerseBookmark: (verse: BookmarkedVerse) => void;
  onToggleSettings?: () => void;
  inline?: boolean;
  embedded?: boolean;
  selectedVerse?: PageVerse | null;
  isVerseBookmarked?: (verseKey: string) => boolean;
  onToggleVerseBookmark?: (verse: BookmarkedVerse) => void;
}

export function Sidebar({ surahs, currentPage, activeSurah, open, activeTab, onClose, onSelectPage, favorites, onToggleFavorite, verseBookmarks, onRemoveVerseBookmark, onToggleSettings, inline = false, embedded = false, selectedVerse, isVerseBookmarked, onToggleVerseBookmark }: SidebarProps) {
  const [tab, setTab] = useState<NavigationTab>(() => activeTab ?? 'surah');
  const displayedTab = embedded && activeTab ? activeTab : tab;
  const activeJuz = getActiveJuz(currentPage);

  const asideRef = useRef<HTMLDivElement>(null);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searchTotal, setSearchTotal] = useState(0);
  const [searchLoading, setSearchLoading] = useState(false);
  const [submittedSearchQuery, setSubmittedSearchQuery] = useState<string | null>(null);
  const searchAbort = useRef<AbortController | null>(null);
  const matchingSurahs = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase();
    if (!query) return [];
    return surahs.filter((surah) =>
      String(surah.number) === query
      || surah.englishName.toLocaleLowerCase().includes(query)
      || surah.englishNameTranslation.toLocaleLowerCase().includes(query)
      || surah.name.includes(searchQuery.trim())
    );
  }, [searchQuery, surahs]);

  const handleSearch = useCallback(async (query: string) => {
    if (!query.trim()) {
      setSearchResults([]);
      setSearchTotal(0);
      setSubmittedSearchQuery(null);
      return;
    }
    searchAbort.current?.abort();
    const ctrl = new AbortController();
    searchAbort.current = ctrl;
    setSubmittedSearchQuery(query.trim());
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

  const handleSearchResultClick = useCallback(async (verseKey: string) => {
    try {
      const page = await fetchVersePageNumber(verseKey);
      onSelectPage(page, verseKey, true);
    } catch { /* ignore */ }
  }, [onSelectPage]);

  return (
    <>
      <aside
        ref={asideRef}
        data-navigation-sidebar
        className={[
          'z-40 bg-stone-100 dark:bg-stone-900 flex flex-col shrink-0 min-h-0',
          embedded
            ? (open ? 'flex-1 h-full min-w-0' : 'hidden')
            : inline
            ? (open ? 'left-0 top-0 h-full border-r border-gray-200 dark:border-stone-700' : 'hidden')
            : [
                'fixed inset-0 h-dvh transition-[transform] duration-300 ease-out',
                open ? 'translate-y-0' : 'translate-y-full',
              ].join(' '),
        ].join(' ')}
        dir="ltr"
        style={{
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          paddingTop: embedded ? '0px' : 'env(safe-area-inset-top, 0px)',
        }}
      >
        {!embedded && (
        <div className="flex justify-end px-4 pt-[max(0.75rem,env(safe-area-inset-top,0px))] capacitor:pt-1 pb-2 capacitor:pb-1 shrink-0">
          <button onClick={onClose} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-stone-700 focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none transition-colors" aria-label="Close" title="Close panel">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
              <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
            </svg>
          </button>
        </div>
        )}
        {/* Search bar */}
        <div
          data-navigation-search
          className={`px-4 ${
            embedded
              ? 'pt-2'
              : `pt-[max(0.75rem,env(safe-area-inset-top,0px))] ${inline ? '' : 'pt-2 capacitor:pt-0'}`
          } pb-2.5 capacitor:pb-1.5 shrink-0`}
        >
          <div className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                searchAbort.current?.abort();
                setSearchQuery(e.target.value);
                setSearchResults([]);
                setSearchTotal(0);
                setSearchLoading(false);
                setSubmittedSearchQuery(null);
              }}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSearch(searchQuery); }}
              placeholder="Search Quran…"
              className="w-full text-base rounded-xl pl-9 pr-16 py-2.5 min-h-[44px] bg-gray-100 dark:bg-stone-800 dark:text-stone-200 border border-transparent dark:border-stone-700 focus:outline-none focus:ring-2 focus:ring-emerald-400/50 placeholder:text-gray-400 transition-shadow"
            />
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
              <path fillRule="evenodd" d="M9 3.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM2 9a7 7 0 1112.452 4.391l3.328 3.329a.75.75 0 11-1.06 1.06l-3.329-3.328A7 7 0 012 9z" clipRule="evenodd" />
            </svg>
            {searchQuery && (
              <button
                onClick={() => {
                  searchAbort.current?.abort();
                  setSearchQuery('');
                  setSearchResults([]);
                  setSearchTotal(0);
                  setSearchLoading(false);
                  setSubmittedSearchQuery(null);
                }}
                className="absolute right-5 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-200/60 dark:hover:bg-stone-700 transition-colors"
                aria-label="Clear Quran search"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5">
                  <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
                </svg>
              </button>
            )}
          </div>
        </div>

        {/* Tabs — pill style */}
        {!embedded && (
        <div className="flex mx-4 mb-2 p-0.5 bg-gray-100 dark:bg-stone-800 dark:border dark:border-stone-700 rounded-lg shrink-0">
          <button
            onClick={() => setTab('surah')}
            className={[
              'flex-1 min-h-[44px] px-2 text-sm font-medium rounded-md transition-all focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none',
              displayedTab === 'surah'
                ? 'bg-white dark:bg-stone-600 text-gray-800 dark:text-gray-100 shadow-sm'
                : 'text-gray-500 dark:text-gray-400',
            ].join(' ')}
          >
            Surah
          </button>
          <button
            onClick={() => setTab('juz')}
            className={[
              'flex-1 min-h-[44px] px-2 text-sm font-medium rounded-md transition-all focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none',
              displayedTab === 'juz'
                ? 'bg-white dark:bg-stone-600 text-gray-800 dark:text-gray-100 shadow-sm'
                : 'text-gray-500 dark:text-gray-400',
            ].join(' ')}
          >
            Juz
          </button>
          <button
            onClick={() => setTab('bookmarked')}
            className={[
              'flex-1 min-h-[44px] px-2 text-sm font-medium rounded-md transition-all flex items-center justify-center gap-1 focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none',
              displayedTab === 'bookmarked'
                ? 'bg-white dark:bg-stone-600 text-gray-800 dark:text-gray-100 shadow-sm'
                : 'text-gray-500 dark:text-gray-400',
            ].join(' ')}
          >
            Bookmarks
            {(favorites.size + verseBookmarks.length) > 0 && (
              <span className="bg-emerald-600 text-white text-[9px] rounded-full w-4 h-4 inline-flex items-center justify-center">{favorites.size + verseBookmarks.length}</span>
            )}
          </button>
        </div>
        )}

        {/* Scrollable list */}
        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {searchQuery.trim() || searchResults.length > 0 || searchLoading ? (
            <div className="p-3">
              <>
                {matchingSurahs.length > 0 && (
                  <div className="mb-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-stone-500 mb-2">Matching Surahs</p>
                    <div className="space-y-1.5">
                      {matchingSurahs.map((surah) => (
                        <button
                          key={surah.number}
                          onClick={() => { onSelectPage(surah.pages[0], `${surah.number}:1`); onClose(); }}
                          className="w-full min-h-[48px] flex items-center justify-between gap-3 text-left px-3 py-2 rounded-xl border border-gray-200 dark:border-stone-700 bg-white dark:bg-stone-800 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 transition-colors"
                        >
                          <span>
                            <span className="block text-base font-semibold text-emerald-700 dark:text-emerald-300">{surah.number}. {surah.englishName}</span>
                            <span className="block text-xs text-gray-500 dark:text-stone-400">{surah.englishNameTranslation}</span>
                          </span>
                          <span className="text-xl font-arabic text-gray-600 dark:text-stone-300" dir="rtl">{surah.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {submittedSearchQuery === searchQuery.trim() && (
                  searchLoading ? (
                    <div className="flex items-center justify-center py-8">
                      <div className="w-5 h-5 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
                    </div>
                  ) : (
                    <>
                      <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-stone-500 mb-2">Matching Verses</p>
                      <p className="text-xs text-gray-500 dark:text-stone-400 mb-2">{searchTotal} verses found</p>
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
                        {searchResults.length === 0 && (
                          <p className="text-xs text-gray-400 dark:text-stone-500 py-3 text-center">No matching verses</p>
                        )}
                      </div>
                    </>
                  )
                )}
              </>
            </div>
          ) : displayedTab === 'surah' ? (
            <SurahList
              surahs={surahs}
              activeSurah={activeSurah}
              favorites={favorites}
              onSelect={(s) => { onSelectPage(s.pages[0], `${s.number}:1`); onClose(); }}
              onToggleFavorite={onToggleFavorite}
            />
          ) : displayedTab === 'bookmarked' ? (
            <div>
              {selectedVerse && onToggleVerseBookmark && isVerseBookmarked && (
                <div className="mx-4 mb-3 rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">Selected verse</p>
                  <p className="mt-1 text-base font-semibold text-gray-800 dark:text-gray-100">Quran {selectedVerse.verseKey}</p>
                  <p className="mt-1 line-clamp-2 text-lg font-arabic text-gray-600 dark:text-gray-300" dir="rtl">{selectedVerse.textUthmani}</p>
                  <button
                    type="button"
                    onClick={() => onToggleVerseBookmark({
                      verseKey: selectedVerse.verseKey,
                      textUthmani: selectedVerse.textUthmani,
                      translation: selectedVerse.translation ?? '',
                      pageNumber: currentPage,
                    })}
                    className="mt-3 min-h-[44px] w-full rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 active:scale-[0.99]"
                  >
                    {isVerseBookmarked(selectedVerse.verseKey) ? 'Remove verse bookmark' : 'Bookmark selected verse'}
                  </button>
                </div>
              )}
              <BookmarkedList
                surahs={surahs}
                activeSurah={activeSurah}
                favorites={favorites}
                verseBookmarks={verseBookmarks}
                onSelect={(s) => { onSelectPage(s.pages[0], `${s.number}:1`); onClose(); }}
                onToggleFavorite={onToggleFavorite}
                onNavigateToVerse={(page, verseKey) => { onSelectPage(page, verseKey, true); onClose(); }}
                onRemoveVerseBookmark={onRemoveVerseBookmark}
              />
            </div>
          ) : (
            <JuzList
              activeJuz={activeJuz}
              onSelect={(juz) => { onSelectPage(JUZ_PAGES[juz]); onClose(); }}
            />
          )}
        </div>

        {/* Settings button — bottom of sidebar */}
        {!embedded && onToggleSettings && (
          <div className="shrink-0 px-4 py-2 capacitor:py-1 border-t border-gray-200 dark:border-stone-700">
            <button
              onClick={() => { onToggleSettings(); onClose(); }}
              className="text-base text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 min-h-[44px] px-2 py-2 rounded-lg hover:bg-gray-100 dark:hover:bg-stone-700 focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none transition-colors"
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
        className="flex items-center gap-3 px-3 py-3 min-h-[56px] text-left flex-1 min-w-0"
      >
        <span className={[
          'w-7 h-7 rounded-lg flex items-center justify-center text-xs font-semibold shrink-0',
          isActive ? 'bg-emerald-600 text-white' : 'bg-gray-100 dark:bg-stone-700 text-gray-500 dark:text-gray-400',
        ].join(' ')}>
          {surah.number}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between">
            <span className={[
              'text-base font-medium truncate',
              isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-gray-700 dark:text-gray-200',
            ].join(' ')}>{surah.englishName}</span>
            <span className="text-xl font-arabic shrink-0 ml-2 leading-normal text-gray-500 dark:text-gray-400" dir="rtl">{surah.name}</span>
          </div>
          <div className="text-xs text-gray-400 dark:text-gray-500">{surah.numberOfAyahs} verses · {surah.revelationType}</div>
        </div>
      </button>
      <button
        onClick={(e) => { e.stopPropagation(); onToggleFavorite(surah.number); }}
        className={[
          'min-w-[44px] min-h-[56px] flex items-center justify-center shrink-0 transition-colors',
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
      activeRef.current.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    }
  }, [activeSurah?.number]);

  return (
    <ul className="py-1">
      {surahs.map((s) => (
        <li
          key={s.number}
          ref={activeSurah?.number === s.number ? activeRef : undefined}
          data-surah-number={s.number}
        >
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
          <div className="px-4 py-2 text-xs font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">Surahs</div>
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
          <div className="px-4 py-2 text-xs font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">Verses</div>
          <ul>
            {verseBookmarks.map((b) => (
              <li key={b.verseKey}>
                <BookmarkedVerseItem
                  bookmark={b}
                  surahs={surahs}
                  onNavigate={() => onNavigateToVerse(b.pageNumber, b.verseKey)}
                  onRemove={() => onRemoveVerseBookmark(b)}
                />
              </li>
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
  const [surahNum, ayahNum] = bookmark.verseKey.split(':').map(Number);
  const surah = surahs.find((s) => s.number === surahNum);
  const surahName = surah?.englishName ?? `Surah ${surahNum}`;

  return (
    <div className="flex items-center mx-3 mb-0.5 rounded-xl hover:bg-gray-50 dark:hover:bg-stone-800 transition-colors">
      <button
        onClick={onNavigate}
        className="flex items-center gap-3 px-3 py-3 min-h-[56px] text-left flex-1 min-w-0"
      >
        <div className="min-w-0 flex-1 flex items-center gap-2">
          <span className="text-base font-medium shrink-0 text-gray-700 dark:text-gray-200">
            {surahName}:{ayahNum}
          </span>
          <span className="text-base font-arabic leading-normal text-gray-400 dark:text-gray-500 truncate" dir="rtl">
            {bookmark.textUthmani}
          </span>
        </div>
      </button>
      <button
        onClick={(e) => { e.stopPropagation(); onRemove(); }}
        className="min-w-[44px] min-h-[44px] flex items-center justify-center shrink-0 transition-colors text-emerald-500"
        title="Remove bookmark"
        aria-label={`Remove bookmark for ${surahName} Ayah ${ayahNum}`}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
          <path fillRule="evenodd" d="M10 2c-1.716 0-3.408.106-5.07.31C3.806 2.45 3 3.414 3 4.517V17.25a.75.75 0 001.075.676L10 15.082l5.925 2.844A.75.75 0 0017 17.25V4.517c0-1.103-.806-2.068-1.93-2.207A41.403 41.403 0 0010 2z" clipRule="evenodd" />
        </svg>
      </button>
    </div>
  );
}

function JuzList({ activeJuz, onSelect }: {
  activeJuz: number;
  onSelect: (juz: number) => void;
}) {
  const activeRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'center', behavior: 'auto' });
  }, [activeJuz]);

  return (
    <ul className="py-1">
      {Array.from({ length: 30 }, (_, i) => i + 1).map((juz) => {
        const isActive = juz === activeJuz;
        return (
          <li key={juz} ref={isActive ? activeRef : undefined} data-juz-number={juz}>
            <button
              onClick={() => onSelect(juz)}
              className={[
                'w-[calc(100%-1.5rem)] flex items-center gap-3 mx-3 px-3 py-3 min-h-[56px] rounded-xl text-left transition-colors',
                isActive
                  ? 'bg-emerald-50 dark:bg-emerald-900/20'
                  : 'hover:bg-gray-50 dark:hover:bg-stone-800',
              ].join(' ')}
            >
              <span className={[
                'w-7 h-7 rounded-lg flex items-center justify-center text-xs font-semibold shrink-0',
                isActive ? 'bg-emerald-600 text-white' : 'bg-gray-100 dark:bg-stone-700 text-gray-500 dark:text-gray-400',
              ].join(' ')}>
                {juz}
              </span>
              <div>
                <span className={[
                  'text-base font-medium',
                  isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-gray-700 dark:text-gray-200',
                ].join(' ')}>Juz {juz}</span>
                <div className="text-xs text-gray-400 dark:text-gray-500">Page {JUZ_PAGES[juz]}</div>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
