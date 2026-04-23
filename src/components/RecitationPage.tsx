import { useEffect, useMemo, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useSurah } from '../hooks/useQuran';
import { useRecitation, RecitationProvider } from '../context/RecitationContext';
import { useAudioPlayer } from '../hooks/useAudioPlayer';
import { useChapterAudio } from '../hooks/useQuran';
import { useQcfFont } from '../hooks/useQcfFont';
import { MushafPage } from './MushafPage';

function RecitationPageInner({ surahNumber }: { surahNumber: number }) {
  const navigate = useNavigate();
  const { data, loading, error } = useSurah(surahNumber);
  const { chapterAudio, loading: audioLoading } = useChapterAudio(surahNumber);
  const { state, loadAyahs, reset, revealWordManually } = useRecitation();

  const [currentPageIdx, setCurrentPageIdx] = useState(0);
  const [activeWordIndex, setActiveWordIndex] = useState<number>(-1);

  const onHighlightWord = useCallback((recitationIndex: number) => {
    revealWordManually(recitationIndex);
    setActiveWordIndex(recitationIndex);
  }, [revealWordManually]);

  const { status: audioStatus, play, pause, stop: stopAudio } = useAudioPlayer({
    chapterAudio,
    tokens: state.tokens,
    onHighlightWord,
  });

  // Load ayahs when data arrives
  useEffect(() => {
    if (data) {
      loadAyahs(data.ayahs);
      setCurrentPageIdx(0);
    }
  }, [data, loadAyahs]);

  // Group tokens by page → line
  const pages = useMemo(() => {
    const pageMap = new Map<number, Map<number, DisplayToken[]>>();
    for (const token of state.tokens) {
      if (!pageMap.has(token.page_number)) {
        pageMap.set(token.page_number, new Map());
      }
      const lineMap = pageMap.get(token.page_number)!;
      if (!lineMap.has(token.line_number)) {
        lineMap.set(token.line_number, []);
      }
      lineMap.get(token.line_number)!.push(token);
    }
    return Array.from(pageMap.entries())
      .sort(([a], [b]) => a - b)
      .map(([pageNum, lines]) => ({ pageNum, lines }));
  }, [state.tokens]);

  // Collect unique page numbers for QCF font loading
  const pageNumbers = useMemo(
    () => pages.map((p) => p.pageNum),
    [pages]
  );
  const loadedFontPages = useQcfFont(pageNumbers);

  // Auto-advance page when the active word moves to the next page
  useEffect(() => {
    if (pages.length === 0 || activeWordIndex < 0) return;
    const activeToken = state.tokens.find(t => t.recitationIndex === activeWordIndex);
    if (!activeToken) return;
    const targetPageIdx = pages.findIndex(p => p.pageNum === activeToken.page_number);
    if (targetPageIdx >= 0 && targetPageIdx !== currentPageIdx) {
      setCurrentPageIdx(targetPageIdx);
    }
  }, [activeWordIndex, state.tokens, pages, currentPageIdx]);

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

  const currentPage = pages[currentPageIdx];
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
          <button
            onClick={() => { stopAudio(); reset(); setActiveWordIndex(-1); }}
            className="text-emerald-200 hover:text-white transition-colors text-sm"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Progress bar */}
      <div className="max-w-2xl mx-auto px-4 pt-4 pb-1" dir="ltr">
        <div className="flex items-center justify-between text-xs text-gray-500 mb-1">
          <span>
            Words: {state.revealedCount} / {state.totalRecitableWords}
          </span>
          <span>
            Page {currentPage?.pageNum ?? '–'} · {currentPageIdx + 1} of {pages.length}
          </span>
        </div>
        <div className="h-1.5 bg-gray-200 rounded-full overflow-hidden">
          <div
            className="h-full bg-emerald-500 transition-all duration-500"
            style={{
              width: `${state.totalRecitableWords ? (state.revealedCount / state.totalRecitableWords) * 100 : 0}%`,
            }}
          />
        </div>
      </div>

      {/* Mushaf page */}
      {currentPage && (
        <MushafPage
          pageNumber={currentPage.pageNum}
          lines={currentPage.lines}
          activeRecitationIndex={activeWordIndex}
          onWordClick={revealWordManually}
          surahName={data.meta.name}
          isFontLoaded={loadedFontPages.has(currentPage.pageNum)}
        />
      )}

      {/* Page navigation */}
      {pages.length > 1 && (
        <div className="flex justify-center gap-4 mt-2 mb-4" dir="ltr">
          <button
            onClick={() => setCurrentPageIdx(Math.max(0, currentPageIdx - 1))}
            disabled={currentPageIdx === 0}
            className="px-4 py-2 text-sm rounded-lg bg-white border border-gray-300 shadow-sm disabled:opacity-30 hover:bg-gray-50 transition-colors"
          >
            ← Previous Page
          </button>
          <button
            onClick={() => setCurrentPageIdx(Math.min(pages.length - 1, currentPageIdx + 1))}
            disabled={currentPageIdx === pages.length - 1}
            className="px-4 py-2 text-sm rounded-lg bg-white border border-gray-300 shadow-sm disabled:opacity-30 hover:bg-gray-50 transition-colors"
          >
            Next Page →
          </button>
        </div>
      )}

      {/* Completion message */}
      {state.revealedCount > 0 && state.revealedCount === state.totalRecitableWords && (
        <div className="text-center py-8 text-emerald-700 font-semibold text-lg animate-bounce">
          🎉 Surah Complete!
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
            /* Play icon */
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

export function RecitationPage() {
  const { surahNumber } = useParams<{ surahNumber: string }>();
  const num = parseInt(surahNumber ?? '1', 10);

  return (
    <RecitationProvider>
      <RecitationPageInner surahNumber={num} />
    </RecitationProvider>
  );
}
