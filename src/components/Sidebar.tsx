import { useState, useCallback, useRef, useEffect } from 'react';
import type { SurahMeta } from '../api/quran';
import { searchQuran, fetchVersePageNumber } from '../api/quran';
import type { SearchResult } from '../api/quran';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';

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
  onClose: () => void;
  onSelectPage: (page: number, verseKey?: string) => void;
  favorites: Set<number>;
  onToggleFavorite: (surahNumber: number) => void;
  onToggleSettings?: () => void;
}

export function Sidebar({ surahs, currentPage, activeSurah, open, onClose, onSelectPage, favorites, onToggleFavorite, onToggleSettings }: SidebarProps) {
  const [tab, setTab] = useState<Tab>('surah');
  const activeJuz = getActiveJuz(currentPage);

  // Bottom sheet drag-to-resize state (mobile only)
  const [sheetHeight, setSheetHeight] = useState<number | null>(null);
  const dragRef = useRef<{ startY: number; startH: number } | null>(null);
  const asideRef = useRef<HTMLDivElement>(null);

  // Reset height when sheet opens/closes
  useEffect(() => {
    if (!open) setSheetHeight(null);
  }, [open]);

  const onDragStart = useCallback((e: React.TouchEvent) => {
    const h = asideRef.current?.getBoundingClientRect().height ?? window.innerHeight * 0.85;
    dragRef.current = { startY: e.touches[0].clientY, startH: h };
    // Disable transition during drag
    if (asideRef.current) asideRef.current.style.transition = 'none';
  }, []);

  const onDragMove = useCallback((e: React.TouchEvent) => {
    if (!dragRef.current) return;
    const dy = e.touches[0].clientY - dragRef.current.startY;
    const newH = Math.max(120, Math.min(window.innerHeight * 0.95, dragRef.current.startH - dy));
    setSheetHeight(newH);
  }, []);

  const onDragEnd = useCallback((e: React.TouchEvent) => {
    if (!dragRef.current) return;
    // Re-enable transition
    if (asideRef.current) asideRef.current.style.transition = '';
    const dy = e.changedTouches[0].clientY - dragRef.current.startY;
    dragRef.current = null;
    // If dragged down more than 100px, dismiss
    if (dy > 100) {
      setSheetHeight(null);
      onClose();
    }
  }, [onClose]);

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
  const speech = useSpeechRecognition({
    onResult: (transcript) => {
      setSearchQuery(transcript);
      handleSearch(transcript);
    },
    pauseTimeout: 1500,
  });

  const toggleVoiceSearch = useCallback(() => {
    if (speech.status === 'listening') {
      speech.stop();
    } else {
      setSearchQuery('');
      setSearchResults([]);
      setSearchTotal(0);
      speech.start();
    }
  }, [speech, handleSearch]);

  const handleSearchResultClick = useCallback(async (verseKey: string) => {
    try {
      const page = await fetchVersePageNumber(verseKey);
      onSelectPage(page, verseKey);
    } catch { /* ignore */ }
  }, [onSelectPage]);

  return (
    <>
      {/* Backdrop (mobile) */}
      {open && (
        <div className="fixed inset-0 bg-black/30 z-30 xl:hidden" onClick={onClose} />
      )}

      <aside
        ref={asideRef}
        className={[
          'z-40 bg-white dark:bg-stone-900 flex flex-col shrink-0 min-h-0',
          // Mobile: bottom sheet sliding up
          'max-xl:fixed max-xl:left-0 max-xl:right-0 max-xl:bottom-0 max-xl:transition-[transform,height] max-xl:duration-300 max-xl:ease-out',
          'max-xl:rounded-t-2xl max-xl:shadow-[0_-4px_20px_rgba(0,0,0,0.15)]',
          sheetHeight ? '' : 'max-xl:max-h-[85dvh]',
          // Desktop: left sidebar
          'xl:left-0 xl:top-0 xl:h-full xl:border-r xl:border-gray-200 xl:dark:border-stone-700',
          open ? 'max-xl:translate-y-0' : 'max-xl:translate-y-full',
        ].join(' ')}
        dir="ltr"
        style={{
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          ...(sheetHeight ? { height: `${sheetHeight}px`, maxHeight: '95dvh' } : {}),
        }}
      >
        {/* Drag handle (mobile bottom sheet — drag to resize or dismiss) */}
        <div
          className="xl:hidden flex justify-center pt-2 pb-1 shrink-0 cursor-grab active:cursor-grabbing touch-none"
          onTouchStart={onDragStart}
          onTouchMove={onDragMove}
          onTouchEnd={onDragEnd}
        >
          <div className="w-10 h-1 rounded-full bg-gray-300 dark:bg-stone-600" />
        </div>
        {/* Header */}
        <div className="px-4 pt-[max(0.75rem,env(safe-area-inset-top,0px))] max-xl:pt-1 pb-2 flex items-center justify-between shrink-0">
          <h1 className="text-base font-semibold text-gray-800 dark:text-gray-100 tracking-tight">Quran</h1>
          <div className="flex items-center gap-1 max-xl:hidden">
            <button onClick={(e) => { e.stopPropagation(); onClose(); }} className="xl:hidden p-1.5 -mr-1.5 rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-stone-700 transition-colors">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
                <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
              </svg>
            </button>
          </div>
        </div>

        {/* Search bar */}
        <div className="px-4 pb-2.5 shrink-0">
          <div className="relative">
            <input
              type="text"
              value={speech.status === 'listening' ? speech.interimText : searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSearch(searchQuery); }}
              placeholder={speech.status === 'listening' ? 'Listening…' : 'Search Quran…'}
              readOnly={speech.status === 'listening'}
              className="w-full text-sm rounded-xl pl-9 pr-8 py-2 bg-gray-100 dark:bg-stone-800 dark:text-stone-200 border border-transparent dark:border-stone-700 focus:outline-none focus:ring-2 focus:ring-emerald-400/50 placeholder:text-gray-400 transition-shadow"
            />
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
              <path fillRule="evenodd" d="M9 3.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM2 9a7 7 0 1112.452 4.391l3.328 3.329a.75.75 0 11-1.06 1.06l-3.329-3.328A7 7 0 012 9z" clipRule="evenodd" />
            </svg>
            {searchQuery && (
              <button
                onClick={() => { setSearchQuery(''); setSearchResults([]); setSearchTotal(0); }}
                className="absolute right-8 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5">
                  <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
                </svg>
              </button>
            )}
            {speech.status !== 'unsupported' && (
              <button
                onClick={toggleVoiceSearch}
                className={[
                  'absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full transition-colors',
                  speech.status === 'listening'
                    ? 'text-red-500 animate-pulse'
                    : 'text-gray-400 hover:text-emerald-600',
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

        {/* Tabs — pill style */}
        <div className="flex mx-4 mb-2 p-0.5 bg-gray-100 dark:bg-stone-800 dark:border dark:border-stone-700 rounded-lg shrink-0">
          <button
            onClick={() => setTab('surah')}
            className={[
              'flex-1 py-1.5 text-xs font-medium rounded-md transition-all',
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
              'flex-1 py-1.5 text-xs font-medium rounded-md transition-all',
              tab === 'juz'
                ? 'bg-white dark:bg-stone-600 text-gray-800 dark:text-gray-100 shadow-sm'
                : 'text-gray-500 dark:text-gray-400',
            ].join(' ')}
          >
            Juz
          </button>
          <button
            onClick={() => setTab('favorites')}
            className={[
              'flex-1 py-1.5 text-xs font-medium rounded-md transition-all flex items-center justify-center gap-1',
              tab === 'favorites'
                ? 'bg-white dark:bg-stone-600 text-gray-800 dark:text-gray-100 shadow-sm'
                : 'text-gray-500 dark:text-gray-400',
            ].join(' ')}
          >
            Favorites
            {favorites.size > 0 && (
              <span className="bg-emerald-600 text-white text-[9px] rounded-full w-4 h-4 inline-flex items-center justify-center">{favorites.size}</span>
            )}
          </button>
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
          ) : tab === 'favorites' ? (
            <FavoritesList
              surahs={surahs}
              activeSurah={activeSurah}
              favorites={favorites}
              onSelect={(s) => { onSelectPage(s.pages[0]); onClose(); }}
              onToggleFavorite={onToggleFavorite}
            />
          ) : (
            <JuzList
              activeJuz={activeJuz}
              onSelect={(juz) => { onSelectPage(JUZ_PAGES[juz]); onClose(); }}
            />
          )}
        </div>

        {/* Desktop settings button — bottom of sidebar */}
        {onToggleSettings && (
          <div className="max-xl:hidden shrink-0 px-4 py-2 border-t border-gray-200 dark:border-stone-700">
            <button
              onClick={onToggleSettings}
              className="text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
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
      <div className="flex flex-col items-center justify-center py-16 px-6 text-center text-gray-400 dark:text-gray-500">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-12 h-12 mb-3 text-gray-200 dark:text-gray-600">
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
