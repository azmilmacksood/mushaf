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
    <div className="flex flex-col items-center min-h-full py-2 px-1 sm:py-4 sm:px-4">
      {/* Mushaf page image */}
      <MushafPageImage pageNumber={currentPage} />

      {/* Page navigation */}
      <div className="flex items-center gap-4 mt-3" dir="ltr">
        <button
          onClick={() => onPageChange(Math.max(1, currentPage - 1))}
          disabled={currentPage <= 1}
          className="px-4 py-2 text-sm rounded-lg bg-white border border-gray-200 shadow-sm disabled:opacity-30 hover:bg-emerald-50 hover:border-emerald-200 transition-colors"
        >
          ← Previous
        </button>
        <span className="text-sm text-gray-500 tabular-nums w-20 text-center font-medium">
          {currentPage} / {TOTAL_PAGES}
        </span>
        <button
          onClick={() => onPageChange(Math.min(TOTAL_PAGES, currentPage + 1))}
          disabled={currentPage >= TOTAL_PAGES}
          className="px-4 py-2 text-sm rounded-lg bg-white border border-gray-200 shadow-sm disabled:opacity-30 hover:bg-emerald-50 hover:border-emerald-200 transition-colors"
        >
          Next →
        </button>
      </div>
    </div>
  );
}
