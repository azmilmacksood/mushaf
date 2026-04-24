import { useState } from 'react';
import type { SurahMeta } from '../api/quran';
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

type Tab = 'surah' | 'juz' | 'bookmarks' | 'goto';

interface SidebarProps {
  surahs: SurahMeta[];
  currentPage: number;
  activeSurah: SurahMeta | null;
  open: boolean;
  collapsed: boolean;
  onClose: () => void;
  onToggleCollapse: () => void;
  onSelectPage: (page: number) => void;
  bookmarks: BookmarkedVerse[];
  onToggleBookmark: (verse: BookmarkedVerse) => void;
}

export function Sidebar({ surahs, currentPage, activeSurah, open, collapsed, onClose, onToggleCollapse, onSelectPage, bookmarks, onToggleBookmark }: SidebarProps) {
  const [tab, setTab] = useState<Tab>('surah');
  const activeJuz = getActiveJuz(currentPage);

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
            onClick={() => setTab('bookmarks')}
            className={[
              'flex-1 py-2.5 text-sm font-medium transition-colors flex items-center justify-center gap-1',
              tab === 'bookmarks'
                ? 'text-emerald-700 border-b-2 border-emerald-600'
                : 'text-gray-500 hover:text-gray-700',
            ].join(' ')}
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
              <path d="M5 2a2 2 0 00-2 2v14l7-3 7 3V4a2 2 0 00-2-2H5z" />
            </svg>
            <span>Bookmarks</span>
            {bookmarks.length > 0 && (
              <span className="bg-emerald-600 text-white text-xs rounded-full px-1.5 leading-4">{bookmarks.length}</span>
            )}
          </button>
        </div>

        {/* Go to verse input */}
        <GoToVerse surahs={surahs} onSelectPage={onSelectPage} onClose={onClose} />

        {/* Scrollable list */}
        <div
          className="flex-1 overflow-y-auto overscroll-contain"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {tab === 'surah' ? (
            <SurahList
              surahs={surahs}
              activeSurah={activeSurah}
              onSelect={(s) => { onSelectPage(s.pages[0]); onClose(); }}
            />
          ) : tab === 'bookmarks' ? (
            <SidebarBookmarksList
              bookmarks={bookmarks}
              onNavigateToPage={(page) => { onSelectPage(page); onClose(); }}
              onToggleBookmark={onToggleBookmark}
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

function SurahListItem({ surah, isActive, onSelect }: {
  surah: SurahMeta;
  isActive: boolean;
  onSelect: (s: SurahMeta) => void;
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
    </div>
  );
}

function SurahList({ surahs, activeSurah, onSelect }: {
  surahs: SurahMeta[];
  activeSurah: SurahMeta | null;
  onSelect: (s: SurahMeta) => void;
}) {
  return (
    <ul className="py-1">
      {surahs.map((s) => (
        <li key={s.number}>
          <SurahListItem
            surah={s}
            isActive={activeSurah?.number === s.number}
            onSelect={onSelect}
          />
        </li>
      ))}
    </ul>
  );
}

function SidebarBookmarksList({ bookmarks, onNavigateToPage, onToggleBookmark }: {
  bookmarks: BookmarkedVerse[];
  onNavigateToPage: (page: number) => void;
  onToggleBookmark: (verse: BookmarkedVerse) => void;
}) {
  if (bookmarks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-6 text-center text-gray-400">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-10 h-10 mb-3 text-gray-200">
          <path d="M5 2a2 2 0 00-2 2v14l7-3 7 3V4a2 2 0 00-2-2H5z" />
        </svg>
        <p className="text-sm font-medium">No bookmarks yet</p>
        <p className="text-xs mt-1">Bookmark verses from the Translation or Tafsir panel</p>
      </div>
    );
  }

  return (
    <ul className="py-1 divide-y divide-gray-100">
      {bookmarks.map((b) => (
        <li key={b.verseKey} className="px-3 py-2.5">
          <div className="flex items-center justify-between mb-1">
            <button
              onClick={() => onNavigateToPage(b.pageNumber)}
              className="text-xs font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full hover:bg-emerald-200 transition-colors"
              title={`Go to page ${b.pageNumber}`}
            >
              {b.verseKey} · p.{b.pageNumber}
            </button>
            <button
              onClick={() => onToggleBookmark(b)}
              title="Remove bookmark"
              className="p-1 rounded text-emerald-600 hover:text-red-400 transition-colors"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                <path d="M5 2a2 2 0 00-2 2v14l7-3 7 3V4a2 2 0 00-2-2H5z" />
              </svg>
            </button>
          </div>
          <p className="font-arabic text-sm leading-loose text-gray-800 truncate" dir="rtl">{b.textUthmani}</p>
        </li>
      ))}
    </ul>
  );
}

function GoToVerse({ surahs, onSelectPage, onClose }: {
  surahs: SurahMeta[];
  onSelectPage: (page: number) => void;
  onClose: () => void;
}) {
  const [surahNum, setSurahNum] = useState('');
  const [verseNum, setVerseNum] = useState('');

  const handleGo = () => {
    const sNum = parseInt(surahNum, 10);
    const surah = surahs.find((s) => s.number === sNum);
    if (!surah) return;
    // Navigate to the surah's start page
    // For verse-level, we'd need to compute exact page, but start page is a good approximation
    // A more precise approach: estimate page from verse number relative to total verses
    const vNum = parseInt(verseNum, 10) || 1;
    const totalPages = surah.pages[1] - surah.pages[0] + 1;
    const fraction = Math.max(0, Math.min(1, (vNum - 1) / surah.numberOfAyahs));
    const targetPage = surah.pages[0] + Math.floor(fraction * totalPages);
    onSelectPage(Math.min(targetPage, surah.pages[1]));
    onClose();
  };

  return (
    <div className="px-3 py-2 border-b border-gray-100 shrink-0">
      <div className="flex items-center gap-1.5">
        <select
          value={surahNum}
          onChange={(e) => setSurahNum(e.target.value)}
          className="flex-1 text-xs border border-gray-200 rounded px-1.5 py-1.5 bg-gray-50 focus:outline-none focus:ring-1 focus:ring-purple-400 min-w-0"
        >
          <option value="">Surah…</option>
          {surahs.map((s) => (
            <option key={s.number} value={s.number}>{s.number}. {s.englishName}</option>
          ))}
        </select>
        <input
          type="number"
          min={1}
          placeholder="Verse"
          value={verseNum}
          onChange={(e) => setVerseNum(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleGo()}
          className="w-16 text-xs border border-gray-200 rounded px-1.5 py-1.5 bg-gray-50 focus:outline-none focus:ring-1 focus:ring-purple-400"
        />
        <button
          onClick={handleGo}
          disabled={!surahNum}
          className="px-2.5 py-1.5 text-xs font-medium bg-purple-600 text-white rounded hover:bg-purple-700 disabled:opacity-30 transition-colors shrink-0"
        >
          Go
        </button>
      </div>
    </div>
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
