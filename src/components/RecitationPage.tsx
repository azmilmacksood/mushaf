import { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useSurah } from '../hooks/useQuran';
import { useRecitation, RecitationProvider } from '../context/RecitationContext';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { MushafPage } from './MushafPage';
import { MicButton } from './MicButton';
import type { DisplayToken } from '../context/RecitationContext';

function RecitationPageInner({ surahNumber }: { surahNumber: number }) {
  const navigate = useNavigate();
  const { data, loading, error } = useSurah(surahNumber);
  const { state, loadAyahs, handleSpokenWord, reset, revealWordManually } =
    useRecitation();

  const { status, start, stop } = useSpeechRecognition({
    onWord: handleSpokenWord,
  });

  const [currentPageIdx, setCurrentPageIdx] = useState(0);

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

  // Auto-advance page when the expected word moves to the next page
  useEffect(() => {
    if (pages.length === 0) return;
    const nextToken = state.tokens.find(
      t => t.recitationIndex === state.expectedRecitationIndex
    );
    if (!nextToken) return;
    const targetPageIdx = pages.findIndex(p => p.pageNum === nextToken.page_number);
    if (targetPageIdx >= 0 && targetPageIdx !== currentPageIdx) {
      setCurrentPageIdx(targetPageIdx);
    }
  }, [state.expectedRecitationIndex, state.tokens, pages, currentPageIdx]);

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

  return (
    <div className="min-h-screen bg-stone-100 pb-28">
      {/* Header */}
      <div className="bg-emerald-800 text-white py-4 px-4 shadow-md" dir="ltr">
        <div className="max-w-3xl mx-auto flex items-center justify-between">
          <button
            onClick={() => { stop(); navigate('/'); }}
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
            onClick={reset}
            className="text-emerald-200 hover:text-white transition-colors text-sm"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Browser support warning */}
      {status === 'unsupported' && (
        <div className="bg-orange-100 border-b border-orange-300 text-orange-800 text-sm px-4 py-2 text-center" dir="ltr">
          ⚠️ Speech recognition is not supported in your browser. Use Chrome or Edge. You can still tap words to reveal them.
        </div>
      )}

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
          expectedRecitationIndex={state.expectedRecitationIndex}
          onWordClick={revealWordManually}
          surahName={data.meta.name}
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

      <MicButton status={status} onStart={start} onStop={stop} />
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
