import { useChapterAudio } from '../hooks/useQuran';
import { useAudioPlayer } from '../hooks/useAudioPlayer';
import { MushafPageImage } from './MushafPageImage';
import type { SurahMeta } from '../api/quran';

const TOTAL_PAGES = 604;

interface MushafViewerProps {
  currentPage: number;
  activeSurah: SurahMeta | null;
  onPageChange: (page: number) => void;
}

export function MushafViewer({ currentPage, activeSurah, onPageChange }: MushafViewerProps) {
  const { chapterAudio, loading: audioLoading } = useChapterAudio(activeSurah?.number ?? null);
  const { status: audioStatus, play, pause, stop: stopAudio } = useAudioPlayer(chapterAudio);

  const isPlaying = audioStatus === 'playing';
  const isAudioReady = !!chapterAudio && !audioLoading;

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

      {/* Audio player FAB */}
      <button
        onClick={() => {
          if (isPlaying) pause();
          else {
            stopAudio();
            play();
          }
        }}
        disabled={!isAudioReady}
        className={[
          'fixed bottom-8 right-8 z-50 flex items-center gap-2 px-5 py-3 rounded-full text-white font-semibold shadow-lg transition-all',
          !isAudioReady
            ? 'bg-gray-400 cursor-not-allowed'
            : isPlaying
            ? 'bg-red-500 hover:bg-red-600 ring-4 ring-red-300 animate-pulse'
            : 'bg-emerald-600 hover:bg-emerald-700',
        ].join(' ')}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
          {isPlaying ? (
            <>
              <rect x="6" y="4" width="4" height="16" rx="1" />
              <rect x="14" y="4" width="4" height="16" rx="1" />
            </>
          ) : (
            <path d="M8 5v14l11-7z" />
          )}
        </svg>
        <span dir="ltr">
          {audioLoading ? 'Loading…' : audioStatus === 'loading' ? 'Buffering…' : isPlaying ? 'Pause' : 'Play Recitation'}
        </span>
      </button>
    </div>
  );
}
