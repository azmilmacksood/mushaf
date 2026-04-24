import { MushafPageImage } from './MushafPageImage';
import type { VerseBounds } from '../api/quran';

const TOTAL_PAGES = 604;

interface MushafViewerProps {
  currentPage: number;
  verseBounds: VerseBounds[];
  selectedVerseKey: string | null;
  onPageChange: (page: number) => void;
  onVerseSelect: (verseKey: string) => void;
}

export function MushafViewer({
  currentPage,
  verseBounds,
  selectedVerseKey,
  onPageChange,
  onVerseSelect,
}: MushafViewerProps) {
  return (
    <div className="flex flex-col items-center h-full py-1 px-1 sm:py-2 sm:px-4">
      {/* Mushaf page image with interactive verse overlay */}
      <div className="flex-1 min-h-0 flex items-center justify-center w-full">
        <MushafPageImage
          pageNumber={currentPage}
          verseBounds={verseBounds}
          selectedVerseKey={selectedVerseKey}
          onVerseSelect={onVerseSelect}
        />
      </div>

      {/* Page navigation */}
      <div className="flex items-center gap-4 mt-1 shrink-0" dir="ltr">
        <button
          onClick={() => onPageChange(Math.max(1, currentPage - 1))}
          disabled={currentPage <= 1}
          className="px-4 py-2 text-sm rounded-lg bg-white border border-gray-200 shadow-sm disabled:opacity-30 hover:bg-purple-50 hover:border-purple-200 transition-colors"
        >
          ← Previous
        </button>
        <span className="text-sm text-gray-500 tabular-nums w-20 text-center font-medium">
          {currentPage} / {TOTAL_PAGES}
        </span>
        <button
          onClick={() => onPageChange(Math.min(TOTAL_PAGES, currentPage + 1))}
          disabled={currentPage >= TOTAL_PAGES}
          className="px-4 py-2 text-sm rounded-lg bg-white border border-gray-200 shadow-sm disabled:opacity-30 hover:bg-purple-50 hover:border-purple-200 transition-colors"
        >
          Next →
        </button>
      </div>
    </div>
  );
}
