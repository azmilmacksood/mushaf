import { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useSurah, useChapterAudio } from '../hooks/useQuran';
import { useAudioPlayer } from '../hooks/useAudioPlayer';
import { MushafPageImage } from './MushafPageImage';

export function RecitationPage() {
  const { surahNumber: surahParam } = useParams<{ surahNumber: string }>();
  const surahNumber = parseInt(surahParam ?? '1', 10);
  const navigate = useNavigate();
  const { data, loading, error } = useSurah(surahNumber);
  const { chapterAudio, loading: audioLoading } = useChapterAudio(surahNumber);
  const { status: audioStatus, play, pause, stop: stopAudio } = useAudioPlayer(chapterAudio);

  const [currentPageIdx, setCurrentPageIdx] = useState(0);

  useEffect(() => {
    if (data) setCurrentPageIdx(0);
  }, [data]);

  const pageRange = useMemo(() => {
    if (!data) return [] as number[];
    const [startPage, endPage] = data.meta.pages;
    const range: number[] = [];
    for (let p = startPage; p <= endPage; p++) range.push(p);
    return range;
  }, [data]);

  const currentPageNum = pageRange[currentPageIdx] ?? null;

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="w-10 h-10 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-red-500">{error ?? 'Unknown error'}</p>
      </div>
    );
  }

  const isPlaying = audioStatus === 'playing';
  const isAudioReady = !!chapterAudio && !audioLoading;

  return (
    <div className="min-h-screen bg-stone-100 pb-28">
      {/* Header */}
      <div className="bg-emerald-800 text-white py-4 px-4 shadow-md" dir="ltr">
        <div className="max-w-3xl mx-auto flex items-center justify-between">
          <button
            onClick={() => { stopAudio(); navigate('/'); }}
            className="text-emerald-200 hover:text-white transition-colors"
          >
            ← Back
          </button>
          <div className="text-center">
            <div className="text-lg font-arabic" dir="rtl">{data.meta.name}</div>
            <div className="text-xs text-emerald-200">
              {data.meta.englishName} · {data.meta.numberOfAyahs} verses
            </div>
          </div>
          <div className="w-12" />
        </div>
      </div>

      {/* Page info */}
      <div className="max-w-2xl mx-auto px-4 pt-4 pb-1 text-right" dir="ltr">
        <span className="text-xs text-gray-500">
          Page {currentPageNum ?? '–'} · {currentPageIdx + 1} of {pageRange.length}
        </span>
      </div>

      {/* Mushaf page image */}
      {currentPageNum && (
        <div className="px-4 my-4">
          <MushafPageImage pageNumber={currentPageNum} />
        </div>
      )}

      {/* Page navigation */}
      {pageRange.length > 1 && (
        <div className="flex justify-center gap-4 mt-2 mb-4" dir="ltr">
          <button
            onClick={() => setCurrentPageIdx(Math.max(0, currentPageIdx - 1))}
            disabled={currentPageIdx === 0}
            className="px-4 py-2 text-sm rounded-lg bg-white border border-gray-300 shadow-sm disabled:opacity-30 hover:bg-gray-50 transition-colors"
          >
            ← Previous Page
          </button>
          <button
            onClick={() => setCurrentPageIdx(Math.min(pageRange.length - 1, currentPageIdx + 1))}
            disabled={currentPageIdx === pageRange.length - 1}
            className="px-4 py-2 text-sm rounded-lg bg-white border border-gray-300 shadow-sm disabled:opacity-30 hover:bg-gray-50 transition-colors"
          >
            Next Page →
          </button>
        </div>
      )}

      {/* Audio player FAB */}
      <button
        onClick={isPlaying ? pause : play}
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
            <>{/* Pause icon */}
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
