import { useState, useCallback, useRef } from 'react';
import type { SurahMeta } from '../api/quran';
import { searchQuran, fetchVersePageNumber } from '../api/quran';
import type { SearchResult } from '../api/quran';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { useStudyPlan } from '../hooks/useStudyPlan';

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

type Tab = 'surah' | 'juz' | 'favorites';

interface SidebarProps {
  surahs: SurahMeta[];
  currentPage: number;
  activeSurah: SurahMeta | null;
  open: boolean;
  collapsed: boolean;
  onClose: () => void;
  onToggleCollapse: () => void;
  onSelectPage: (page: number, verseKey?: string) => void;
  favorites: Set<number>;
  onToggleFavorite: (surahNumber: number) => void;
  visitedPages: Set<number>;
}

export function Sidebar({ surahs, currentPage, activeSurah, open, collapsed, onClose, onToggleCollapse, onSelectPage, favorites, onToggleFavorite, visitedPages }: SidebarProps) {
  const [tab, setTab] = useState<Tab>('surah');
  const activeJuz = getActiveJuz(currentPage);

  // Study plan
  const { plan, createPlan, markTodayComplete, resetPlan, dayNumber, totalDays, completedCount, isTodayComplete, streak, todayStartPage, todayEndPage } = useStudyPlan();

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

  // Voice search
  const voiceTranscript = useRef('');
  const speech = useSpeechRecognition({
    onWord: (word) => {
      voiceTranscript.current += (voiceTranscript.current ? ' ' : '') + word;
      setSearchQuery(voiceTranscript.current);
    },
  });

  const toggleVoiceSearch = useCallback(() => {
    if (speech.status === 'listening') {
      speech.stop();
      if (voiceTranscript.current.trim()) {
        handleSearch(voiceTranscript.current.trim());
      }
    } else {
      voiceTranscript.current = '';
      speech.start();
    }
  }, [speech, handleSearch]);

  const handleSearchResultClick = useCallback(async (verseKey: string) => {
    try {
      const page = await fetchVersePageNumber(verseKey);
      onSelectPage(page, verseKey);
    } catch { /* ignore */ }
  }, [onSelectPage]);

  // Desktop collapsed strip (only when not open on mobile)
  if (collapsed && !open) {
    return (
      <div
        className="h-full bg-purple-800 flex flex-col items-center py-3 max-lg:hidden cursor-pointer hover:bg-purple-700 transition-colors"
        onClick={onToggleCollapse}
        title="Expand Surah/Juz panel"
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5 text-white">
          <path fillRule="evenodd" d="M8.22 5.22a.75.75 0 011.06 0l4.25 4.25a.75.75 0 010 1.06l-4.25 4.25a.75.75 0 01-1.06-1.06L11.94 10 8.22 6.28a.75.75 0 010-1.06z" clipRule="evenodd" />
        </svg>
        <span className="text-purple-200 text-xs mt-2" style={{ writingMode: 'vertical-rl' }}>Surah / Juz</span>
      </div>
    );
  }

  return (
    <>
      {/* Backdrop (mobile) */}
      {open && (
        <div className="fixed inset-0 top-[var(--banner-h,56px)] bg-black/30 z-30 lg:hidden" onClick={onClose} />
      )}

      <aside
        className={[
          'z-40 left-0 bg-white border-r border-gray-200 flex flex-col shrink-0 min-h-0',
          'max-lg:fixed max-lg:top-[var(--banner-h,56px)] max-lg:bottom-0 max-lg:transition-transform max-lg:duration-200',
          'lg:top-0 lg:h-full lg:w-72',
          open ? 'max-lg:translate-x-0 max-lg:w-72' : 'max-lg:-translate-x-full max-lg:w-72',
        ].join(' ')}
        dir="ltr"
      >
        {/* Header */}
        <div className="bg-purple-800 text-white px-4 py-3 flex items-center justify-between shrink-0 cursor-pointer hover:bg-purple-700 transition-colors" onClick={onToggleCollapse}>
          <h1 className="text-lg font-bold tracking-tight">📖 Quran</h1>
          <div className="flex items-center gap-1">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5 max-lg:hidden text-purple-200">
              <path fillRule="evenodd" d="M11.78 5.22a.75.75 0 010 1.06L8.06 10l3.72 3.72a.75.75 0 11-1.06 1.06l-4.25-4.25a.75.75 0 010-1.06l4.25-4.25a.75.75 0 011.06 0z" clipRule="evenodd" />
            </svg>
            <button onClick={(e) => { e.stopPropagation(); onClose(); }} className="lg:hidden text-purple-200 hover:text-white">✕</button>
          </div>
        </div>

        {/* Search bar */}
        <div className="px-3 py-2 border-b border-gray-200 dark:border-stone-700 shrink-0">
          <div className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSearch(searchQuery); }}
              placeholder="Search Quran…"
              className="w-full text-sm border border-gray-200 dark:border-stone-600 rounded-lg pl-8 pr-3 py-1.5 bg-gray-50 dark:bg-stone-700 dark:text-stone-200 focus:outline-none focus:ring-1 focus:ring-purple-400 placeholder:text-gray-400"
            />
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400">
              <path fillRule="evenodd" d="M9 3.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM2 9a7 7 0 1112.452 4.391l3.328 3.329a.75.75 0 11-1.06 1.06l-3.329-3.328A7 7 0 012 9z" clipRule="evenodd" />
            </svg>
            {searchQuery && (
              <button
                onClick={() => { setSearchQuery(''); setSearchResults([]); setSearchTotal(0); }}
                className="absolute right-8 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >✕</button>
            )}
            {speech.status !== 'unsupported' && (
              <button
                onClick={toggleVoiceSearch}
                className={[
                  'absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded transition-colors',
                  speech.status === 'listening'
                    ? 'text-red-500 animate-pulse'
                    : 'text-gray-400 hover:text-purple-600',
                ].join(' ')}
                title={speech.status === 'listening' ? 'Stop listening' : 'Voice search (Arabic)'}
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                  <path d="M7 4a3 3 0 016 0v6a3 3 0 11-6 0V4z" />
                  <path d="M5.5 9.643a.75.75 0 00-1.5 0V10c0 3.06 2.29 5.585 5.25 5.954V17.5h-1.5a.75.75 0 000 1.5h4.5a.75.75 0 000-1.5h-1.5v-1.546A6.001 6.001 0 0016 10v-.357a.75.75 0 00-1.5 0V10a4.5 4.5 0 01-9 0v-.357z" />
                </svg>
              </button>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-200 shrink-0">
          <button
            onClick={() => setTab('surah')}
            className={[
              'flex-1 py-2.5 text-sm font-medium transition-colors',
              tab === 'surah'
                ? 'text-purple-700 border-b-2 border-purple-600'
                : 'text-gray-500 hover:text-gray-700',
            ].join(' ')}
          >
            Surah
          </button>
          <button
            onClick={() => setTab('juz')}
            className={[
              'flex-1 py-2.5 text-sm font-medium transition-colors',
              tab === 'juz'
                ? 'text-purple-700 border-b-2 border-purple-600'
                : 'text-gray-500 hover:text-gray-700',
            ].join(' ')}
          >
            Juz
          </button>
          <button
            onClick={() => setTab('favorites')}
            className={[
              'flex-1 py-2.5 text-sm font-medium transition-colors flex items-center justify-center gap-1',
              tab === 'favorites'
                ? 'text-purple-700 border-b-2 border-purple-600'
                : 'text-gray-500 hover:text-gray-700',
            ].join(' ')}
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
              <path d="M9.653 16.915l-.005-.003-.019-.01a20.759 20.759 0 01-1.162-.682 22.045 22.045 0 01-2.582-2.184C4.032 12.186 2.25 9.84 2.25 7a4.75 4.75 0 018-3.437A4.75 4.75 0 0118.25 7c0 2.84-1.783 5.186-3.635 6.946a22.049 22.049 0 01-3.744 2.876l-.019.01-.005.003h-.002a.739.739 0 01-.63.001l-.002-.001z" />
            </svg>
            <span>Favs</span>
            {favorites.size > 0 && (
              <span className="bg-purple-600 text-white text-xs rounded-full px-1.5 leading-4">{favorites.size}</span>
            )}
          </button>
        </div>

        {/* Reading progress */}
        <div className="px-3 py-2 border-b border-gray-200 dark:border-stone-700 shrink-0">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-medium text-gray-500 dark:text-stone-400">Reading Progress</span>
            <span className="text-[10px] font-semibold text-purple-700 dark:text-purple-300">{Math.round((visitedPages.size / 604) * 100)}%</span>
          </div>
          <div className="w-full h-1.5 bg-gray-200 dark:bg-stone-700 rounded-full overflow-hidden">
            <div
              className="h-full bg-purple-600 rounded-full transition-all duration-300"
              style={{ width: `${(visitedPages.size / 604) * 100}%` }}
            />
          </div>
          <span className="text-[9px] text-gray-400 dark:text-stone-500">{visitedPages.size} of 604 pages read</span>
        </div>

        {/* Study Plan */}
        <div className="px-3 py-2 border-b border-gray-200 dark:border-stone-700 shrink-0">
          {!plan ? (
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-medium text-gray-500 dark:text-stone-400">📅 Study Plan</span>
              <div className="flex gap-1">
                {[30, 60, 90].map((d) => (
                  <button
                    key={d}
                    onClick={() => createPlan(d)}
                    className="text-[9px] px-1.5 py-0.5 bg-purple-50 dark:bg-stone-700 text-purple-700 dark:text-purple-300 rounded hover:bg-purple-100 dark:hover:bg-stone-600 transition-colors"
                  >
                    {d}d
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-medium text-gray-600 dark:text-stone-300">
                  📅 Day {dayNumber}/{totalDays}
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="text-[9px] text-orange-500" title="Streak">🔥 {streak}</span>
                  <button
                    onClick={resetPlan}
                    className="text-[9px] text-red-400 hover:text-red-600 transition-colors"
                    title="Reset plan"
                  >
                    ✕
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <button
                  onClick={() => onSelectPage(todayStartPage)}
                  className="text-[9px] text-purple-600 dark:text-purple-400 hover:underline"
                >
                  Today: p.{todayStartPage}–{todayEndPage}
                </button>
                {!isTodayComplete ? (
                  <button
                    onClick={markTodayComplete}
                    className="text-[9px] px-1.5 py-0.5 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 rounded hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors"
                  >
                    ✓ Done
                  </button>
                ) : (
                  <span className="text-[9px] text-emerald-600 dark:text-emerald-400">✓ Completed</span>
                )}
              </div>
              <div className="w-full h-1 bg-gray-200 dark:bg-stone-700 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                  style={{ width: `${(completedCount / totalDays) * 100}%` }}
                />
              </div>
              <span className="text-[9px] text-gray-400 dark:text-stone-500">{completedCount}/{totalDays} days completed</span>
            </div>
          )}
        </div>

        {/* Scrollable list */}
        <div
          className="flex-1 overflow-y-auto overscroll-contain"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {searchResults.length > 0 || searchLoading ? (
            <div className="p-3">
              {searchLoading ? (
                <div className="flex items-center justify-center py-8">
                  <div className="w-5 h-5 border-2 border-purple-600 border-t-transparent rounded-full animate-spin" />
                </div>
              ) : (
                <>
                  <p className="text-xs text-gray-500 dark:text-stone-400 mb-2">{searchTotal} results found</p>
                  <div className="space-y-2">
                    {searchResults.map((r) => (
                      <button
                        key={r.verseKey}
                        onClick={() => { handleSearchResultClick(r.verseKey); onClose(); }}
                        className="w-full text-left p-2 rounded-lg border border-gray-100 dark:border-stone-700 hover:bg-purple-50 dark:hover:bg-purple-900/30 transition-colors"
                      >
                        <span className="text-xs font-semibold text-purple-700 dark:text-purple-300">{r.verseKey}</span>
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
              onSelect={(s) => { onSelectPage(s.pages[0], `${s.number}:1`); onClose(); }}
              onToggleFavorite={onToggleFavorite}
            />
          ) : tab === 'favorites' ? (
            <FavoritesList
              surahs={surahs}
              activeSurah={activeSurah}
              favorites={favorites}
              onSelect={(s) => { onSelectPage(s.pages[0], `${s.number}:1`); onClose(); }}
              onToggleFavorite={onToggleFavorite}
            />
          ) : (
            <JuzList
              activeJuz={activeJuz}
              onSelect={(juz) => { onSelectPage(JUZ_PAGES[juz]); onClose(); }}
            />
          )}
        </div>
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
      'flex items-center transition-colors',
      isActive ? 'bg-purple-50' : 'hover:bg-gray-50',
    ].join(' ')}>
      <button
        onClick={() => onSelect(surah)}
        className={[
          'flex items-center gap-3 px-4 py-2.5 text-left flex-1 min-w-0',
          isActive ? 'text-purple-800' : 'text-gray-700',
        ].join(' ')}
      >
        <span className={[
          'w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold shrink-0',
          isActive ? 'bg-purple-600 text-white' : 'bg-gray-100 text-gray-500',
        ].join(' ')}>
          {surah.number}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium truncate">{surah.englishName}</span>
            <span className="text-base font-arabic shrink-0 ml-2" dir="rtl">{surah.name}</span>
          </div>
          <div className="text-xs text-gray-400">{surah.numberOfAyahs} verses · {surah.revelationType}</div>
        </div>
      </button>
      <button
        onClick={(e) => { e.stopPropagation(); onToggleFavorite(surah.number); }}
        className={[
          'px-3 py-2.5 shrink-0 transition-colors',
          isFavorite ? 'text-rose-500 hover:text-rose-400' : 'text-gray-300 hover:text-rose-400',
        ].join(' ')}
        title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
        aria-label={isFavorite ? `Remove ${surah.englishName} from favorites` : `Add ${surah.englishName} to favorites`}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
          <path d="M9.653 16.915l-.005-.003-.019-.01a20.759 20.759 0 01-1.162-.682 22.045 22.045 0 01-2.582-2.184C4.032 12.186 2.25 9.84 2.25 7a4.75 4.75 0 018-3.437A4.75 4.75 0 0118.25 7c0 2.84-1.783 5.186-3.635 6.946a22.049 22.049 0 01-3.744 2.876l-.019.01-.005.003h-.002a.739.739 0 01-.63.001l-.002-.001z" />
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
  return (
    <ul className="py-1">
      {surahs.map((s) => (
        <li key={s.number}>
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

function FavoritesList({ surahs, activeSurah, favorites, onSelect, onToggleFavorite }: {
  surahs: SurahMeta[];
  activeSurah: SurahMeta | null;
  favorites: Set<number>;
  onSelect: (s: SurahMeta) => void;
  onToggleFavorite: (surahNumber: number) => void;
}) {
  const favSurahs = surahs.filter((s) => favorites.has(s.number));

  if (favSurahs.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-6 text-center text-gray-400">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-12 h-12 mb-3 text-gray-200">
          <path d="M11.645 20.91l-.007-.003-.022-.012a15.247 15.247 0 01-.383-.218 25.18 25.18 0 01-4.244-3.17C4.688 15.36 2.25 12.174 2.25 8.25 2.25 5.322 4.714 3 7.688 3A5.5 5.5 0 0112 5.052 5.5 5.5 0 0116.313 3c2.973 0 5.437 2.322 5.437 5.25 0 3.925-2.438 7.111-4.739 9.256a25.175 25.175 0 01-4.244 3.17 15.247 15.247 0 01-.383.219l-.022.012-.007.004-.003.001a.752.752 0 01-.704 0l-.003-.001z" />
        </svg>
        <p className="text-sm font-medium">No favorites yet</p>
        <p className="text-xs mt-1">Tap the heart icon next to any Surah to add it here</p>
      </div>
    );
  }

  return (
    <ul className="py-1">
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
                'w-full flex items-center gap-3 px-4 py-3 text-left transition-colors',
                isActive
                  ? 'bg-purple-50 text-purple-800'
                  : 'hover:bg-gray-50 text-gray-700',
              ].join(' ')}
            >
              <span className={[
                'w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold shrink-0',
                isActive ? 'bg-purple-600 text-white' : 'bg-gray-100 text-gray-500',
              ].join(' ')}>
                {juz}
              </span>
              <div>
                <span className="text-sm font-medium">Juz {juz}</span>
                <div className="text-xs text-gray-400">Page {JUZ_PAGES[juz]}</div>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
