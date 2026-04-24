import { useState } from 'react';
import type { SurahMeta } from '../api/quran';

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

type Tab = 'surah' | 'juz';

interface SidebarProps {
  surahs: SurahMeta[];
  currentPage: number;
  activeSurah: SurahMeta | null;
  open: boolean;
  collapsed: boolean;
  onClose: () => void;
  onToggleCollapse: () => void;
  onSelectPage: (page: number) => void;
}

export function Sidebar({ surahs, currentPage, activeSurah, open, collapsed, onClose, onToggleCollapse, onSelectPage }: SidebarProps) {
  const [tab, setTab] = useState<Tab>('surah');
  const activeJuz = getActiveJuz(currentPage);

  // Desktop collapsed strip (only when not open on mobile)
  if (collapsed && !open) {
    return (
      <div
        className="h-full bg-emerald-800 flex flex-col items-center py-3 max-lg:hidden cursor-pointer hover:bg-emerald-700 transition-colors"
        onClick={onToggleCollapse}
        title="Expand Surah/Juz panel"
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5 text-white">
          <path fillRule="evenodd" d="M8.22 5.22a.75.75 0 011.06 0l4.25 4.25a.75.75 0 010 1.06l-4.25 4.25a.75.75 0 01-1.06-1.06L11.94 10 8.22 6.28a.75.75 0 010-1.06z" clipRule="evenodd" />
        </svg>
        <span className="text-emerald-200 text-xs mt-2" style={{ writingMode: 'vertical-rl' }}>Surah / Juz</span>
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
        <div className="bg-emerald-800 text-white px-4 py-3 flex items-center justify-between shrink-0 cursor-pointer hover:bg-emerald-700 transition-colors" onClick={onToggleCollapse}>
          <h1 className="text-lg font-bold tracking-tight">📖 Quran</h1>
          <div className="flex items-center gap-1">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5 max-lg:hidden text-emerald-200">
              <path fillRule="evenodd" d="M11.78 5.22a.75.75 0 010 1.06L8.06 10l3.72 3.72a.75.75 0 11-1.06 1.06l-4.25-4.25a.75.75 0 010-1.06l4.25-4.25a.75.75 0 011.06 0z" clipRule="evenodd" />
            </svg>
            <button onClick={(e) => { e.stopPropagation(); onClose(); }} className="lg:hidden text-emerald-200 hover:text-white">✕</button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-200 shrink-0">
          <button
            onClick={() => setTab('surah')}
            className={[
              'flex-1 py-2.5 text-sm font-medium transition-colors',
              tab === 'surah'
                ? 'text-emerald-700 border-b-2 border-emerald-600'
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
                ? 'text-emerald-700 border-b-2 border-emerald-600'
                : 'text-gray-500 hover:text-gray-700',
            ].join(' ')}
          >
            Juz
          </button>
        </div>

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

function SurahList({ surahs, activeSurah, onSelect }: {
  surahs: SurahMeta[];
  activeSurah: SurahMeta | null;
  onSelect: (s: SurahMeta) => void;
}) {
  return (
    <ul className="py-1">
      {surahs.map((s) => {
        const isActive = activeSurah?.number === s.number;
        return (
          <li key={s.number}>
            <button
              onClick={() => onSelect(s)}
              className={[
                'w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors',
                isActive
                  ? 'bg-emerald-50 text-emerald-800'
                  : 'hover:bg-gray-50 text-gray-700',
              ].join(' ')}
            >
              <span className={[
                'w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold shrink-0',
                isActive ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-500',
              ].join(' ')}>
                {s.number}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium truncate">{s.englishName}</span>
                  <span className="text-base font-arabic shrink-0 ml-2" dir="rtl">{s.name}</span>
                </div>
                <div className="text-xs text-gray-400">{s.numberOfAyahs} verses · {s.revelationType}</div>
              </div>
            </button>
          </li>
        );
      })}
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
                  ? 'bg-emerald-50 text-emerald-800'
                  : 'hover:bg-gray-50 text-gray-700',
              ].join(' ')}
            >
              <span className={[
                'w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold shrink-0',
                isActive ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-500',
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
