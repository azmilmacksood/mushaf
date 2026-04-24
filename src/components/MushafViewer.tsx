import { MushafPageImage } from './MushafPageImage';
import type { SurahMeta } from '../api/quran';

const TOTAL_PAGES = 604;

interface MushafViewerProps {
  currentPage: number;
  activeSurah: SurahMeta | null;
  onPageChange: (page: number) => void;
}

export function MushafViewer({ currentPage, activeSurah, onPageChange }: MushafViewerProps) {
  return (
    <div className="flex flex-col items-center min-h-full py-6 px-4">
      {/* Page info bar */}
      <div className="w-full max-w-xl flex items-center justify-between mb-3 text-sm text-gray-500" dir="ltr">
        <span>
          Page {currentPage} of {TOTAL_PAGES}
        </span>
        {activeSurah && (
          <span className="font-arabic text-gray-700" dir="rtl">
            {activeSurah.name} — {activeSurah.englishName}
          </span>
        )}
      </div>

      {/* Mushaf page image */}
      <MushafPageImage pageNumber={currentPage} />

      {/* Page navigation */}
      <div className="flex items-center gap-4 mt-4" dir="ltr">
        <button
          onClick={() => onPageChange(Math.max(1, currentPage - 1))}
          disabled={currentPage <= 1}
          className="px-4 py-2 text-sm rounded-lg bg-white border border-gray-300 shadow-sm disabled:opacity-30 hover:bg-gray-50 transition-colors"
        >
          ← Previous
        </button>
        <span className="text-sm text-gray-500 tabular-nums w-20 text-center">
          {currentPage} / {TOTAL_PAGES}
        </span>
        <button
          onClick={() => onPageChange(Math.min(TOTAL_PAGES, currentPage + 1))}
          disabled={currentPage >= TOTAL_PAGES}
          className="px-4 py-2 text-sm rounded-lg bg-white border border-gray-300 shadow-sm disabled:opacity-30 hover:bg-gray-50 transition-colors"
        >
          Next →
        </button>
      </div>
    </div>
  );
}
