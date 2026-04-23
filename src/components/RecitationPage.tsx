import { useEffect, useMemo, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useSurah, useSurahList } from '../hooks/useQuran';
import { useRecitation, RecitationProvider } from '../context/RecitationContext';
import type { DisplayToken } from '../context/RecitationContext';
import { useAudioPlayer } from '../hooks/useAudioPlayer';
import { useChapterAudio, usePageWords } from '../hooks/useQuran';
import { useQcfFont } from '../hooks/useQcfFont';
import { MushafPage } from './MushafPage';
import type { MushafLineType } from './MushafPage';
import type { PageWord } from '../api/quran';

const LINES_PER_PAGE = 15;
// Surah At-Tawbah (9) has no Bismillah; Al-Fatihah (1) IS the Bismillah
const NO_BISMILLAH_CHAPTERS = new Set([1, 9]);

/**
 * Convert PageWord[] (from other surahs) into display-only DisplayTokens.
 */
function pageWordsToTokens(words: PageWord[]): DisplayToken[] {
  return words.map((w) => ({
    text: w.text_uthmani,
    code_v2: w.code_v2,
    line_number: w.line_number,
    page_number: w.page_number,
    char_type: w.char_type_name,
    chapterNumber: w.chapterNumber,
    verseNumber: w.verseNumber,
    verseKey: w.verse_key,
    wordPosition: w.position,
    recitationIndex: null,
    revealed: false,
  }));
}

/**
 * Build the line slots (MushafLineType[]) for a single page,
 * merging selected-surah tokens with boundary fill-in words,
 * and inserting Bismillah / surah headers at ALL surah boundaries.
 */
function buildPageLineSlots(
  pageNum: number,
  surahTokens: DisplayToken[],
  boundaryWords: PageWord[] | undefined,
  selectedChapter: number,
  surahNameMap: Map<number, string>,
): MushafLineType[] {
  // Collect all tokens for this page, keyed by line number
  const lineMap = new Map<number, DisplayToken[]>();

  // Add selected surah tokens
  for (const t of surahTokens) {
    if (t.page_number !== pageNum) continue;
    if (!lineMap.has(t.line_number)) lineMap.set(t.line_number, []);
    lineMap.get(t.line_number)!.push(t);
  }

  // Add fill-in tokens from boundary page data (other surahs only)
  if (boundaryWords) {
    const fillIn = boundaryWords.filter((w) => w.chapterNumber !== selectedChapter);
    const fillTokens = pageWordsToTokens(fillIn);
    for (const t of fillTokens) {
      if (!lineMap.has(t.line_number)) lineMap.set(t.line_number, []);
      lineMap.get(t.line_number)!.push(t);
    }
  }

  // Track each chapter's first content line and whether verse 1 appears on this page
  const chapterFirstLine = new Map<number, number>();
  const chapterHasVerse1 = new Set<number>();

  for (const t of surahTokens) {
    if (t.page_number !== pageNum || !t.chapterNumber) continue;
    const cur = chapterFirstLine.get(t.chapterNumber);
    if (cur === undefined || t.line_number < cur) {
      chapterFirstLine.set(t.chapterNumber, t.line_number);
    }
    if (t.verseKey?.endsWith(':1')) chapterHasVerse1.add(t.chapterNumber);
  }
  if (boundaryWords) {
    for (const w of boundaryWords) {
      const cur = chapterFirstLine.get(w.chapterNumber);
      if (cur === undefined || w.line_number < cur) {
        chapterFirstLine.set(w.chapterNumber, w.line_number);
      }
      if (w.verse_key?.endsWith(':1')) chapterHasVerse1.add(w.chapterNumber);
    }
  }

  // Sort chapters by their first line on this page
  const chaptersInOrder = [...chapterFirstLine.entries()].sort((a, b) => a[1] - b[1]);

  // Determine which chapters need surah header / Bismillah decorations.
  // A chapter needs decorations if:
  //   (a) it's not the first chapter on the page (multi-chapter transition), OR
  //   (b) it IS the first chapter but verse 1 is present and first line > 1
  //       (solo surah start at top of page with reserved header lines)
  const headerLines = new Map<number, MushafLineType>();

  for (let i = 0; i < chaptersInOrder.length; i++) {
    const [chapter, firstLine] = chaptersInOrder[i];
    const isTransition = i > 0; // not the first chapter on the page
    const isSoloStart = i === 0 && chapterHasVerse1.has(chapter) && firstLine > 1;

    if (!isTransition && !isSoloStart) continue;
    if (NO_BISMILLAH_CHAPTERS.has(chapter)) {
      // At-Tawbah (9) / Al-Fatihah (1) — just header, no Bismillah
      headerLines.set(firstLine - 1, {
        kind: 'surahHeader',
        surahName: surahNameMap.get(chapter) ?? `سورة ${chapter}`,
      });
      continue;
    }

    const name = surahNameMap.get(chapter) ?? `سورة ${chapter}`;
    const emptyLinesAbove = firstLine - 1 - (i > 0
      ? (chaptersInOrder[i - 1][1] + countChapterLines(chaptersInOrder[i - 1][0], pageNum, lineMap))
      : 0);

    if (emptyLinesAbove >= 2) {
      // 2+ lines available: separate header and Bismillah
      headerLines.set(firstLine - 2, { kind: 'surahHeader', surahName: name });
      headerLines.set(firstLine - 1, { kind: 'bismillah' });
    } else {
      // Only 1 line available: combined header + Bismillah
      headerLines.set(firstLine - 1, { kind: 'surahBismillah', surahName: name });
    }
  }

  // Build 15 line slots
  const slots: MushafLineType[] = [];
  for (let line = 1; line <= LINES_PER_PAGE; line++) {
    const special = headerLines.get(line);
    if (special) {
      slots.push(special);
      continue;
    }
    const tokens = lineMap.get(line);
    if (tokens && tokens.length > 0) {
      slots.push({ kind: 'words', tokens });
    } else {
      slots.push({ kind: 'empty' });
    }
  }

  return slots;
}

/** Count how many lines a chapter occupies on a given page */
function countChapterLines(
  chapter: number,
  pageNum: number,
  lineMap: Map<number, DisplayToken[]>,
): number {
  let max = 0;
  for (const [line, tokens] of lineMap) {
    if (tokens.some((t) => t.chapterNumber === chapter && t.page_number === pageNum)) {
      if (line > max) max = line;
    }
  }
  return max;
}

function RecitationPageInner({ surahNumber }: { surahNumber: number }) {
  const navigate = useNavigate();
  const { data, loading, error } = useSurah(surahNumber);
  const { surahs: surahList } = useSurahList();
  const { chapterAudio, loading: audioLoading } = useChapterAudio(surahNumber);
  const { state, loadAyahs, reset, revealWordManually } = useRecitation();

  // Build chapter-number → Arabic-name lookup for all surahs
  const surahNameMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const s of surahList) map.set(s.number, s.name);
    return map;
  }, [surahList]);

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

  // Determine page range and boundary pages to fetch
  const { pageRange, boundaryPageNumbers } = useMemo(() => {
    if (!data) return { pageRange: [] as number[], boundaryPageNumbers: [] as number[] };
    const [startPage, endPage] = data.meta.pages;
    const range: number[] = [];
    for (let p = startPage; p <= endPage; p++) range.push(p);

    // Boundary pages: first and last if they might have other-surah content
    const boundaries: number[] = [];
    // First page: if surah starts mid-page (first word line > 1)
    const firstWordLine = data.ayahs[0]?.words[0]?.line_number ?? 1;
    if (firstWordLine > 1) boundaries.push(startPage);
    // Last page: check if surah ends before line 15
    const lastAyah = data.ayahs[data.ayahs.length - 1];
    const lastWordLine = lastAyah?.words[lastAyah.words.length - 1]?.line_number ?? 15;
    if (lastWordLine < 15 && endPage !== startPage) boundaries.push(endPage);

    return { pageRange: range, boundaryPageNumbers: [...new Set(boundaries)] };
  }, [data]);

  const { pages: boundaryPages } = usePageWords(boundaryPageNumbers);

  // Build display pages with boundary fill-in and Bismillah
  const displayPages = useMemo(() => {
    if (!data || state.tokens.length === 0) return [];
    return pageRange.map((pageNum) => ({
      pageNum,
      lineSlots: buildPageLineSlots(
        pageNum,
        state.tokens,
        boundaryPages.get(pageNum),
        surahNumber,
        surahNameMap,
      ),
    }));
  }, [pageRange, state.tokens, boundaryPages, surahNumber, data, surahNameMap]);

  // Collect unique page numbers for QCF font loading
  const fontPageNumbers = useMemo(
    () => displayPages.map((p) => p.pageNum),
    [displayPages]
  );
  const loadedFontPages = useQcfFont(fontPageNumbers);

  // Auto-advance page when the active word moves to the next page
  useEffect(() => {
    if (displayPages.length === 0 || activeWordIndex < 0) return;
    const activeToken = state.tokens.find(t => t.recitationIndex === activeWordIndex);
    if (!activeToken) return;
    const targetPageIdx = displayPages.findIndex(p => p.pageNum === activeToken.page_number);
    if (targetPageIdx >= 0 && targetPageIdx !== currentPageIdx) {
      setCurrentPageIdx(targetPageIdx);
    }
  }, [activeWordIndex, state.tokens, displayPages, currentPageIdx]);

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

  const currentPage = displayPages[currentPageIdx];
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
            Page {currentPage?.pageNum ?? '–'} · {currentPageIdx + 1} of {displayPages.length}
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
          lineSlots={currentPage.lineSlots}
          activeRecitationIndex={activeWordIndex}
          selectedChapter={surahNumber}
          onWordClick={revealWordManually}
          surahName={data.meta.name}
          isFontLoaded={loadedFontPages.has(currentPage.pageNum)}
        />
      )}

      {/* Page navigation */}
      {displayPages.length > 1 && (
        <div className="flex justify-center gap-4 mt-2 mb-4" dir="ltr">
          <button
            onClick={() => setCurrentPageIdx(Math.max(0, currentPageIdx - 1))}
            disabled={currentPageIdx === 0}
            className="px-4 py-2 text-sm rounded-lg bg-white border border-gray-300 shadow-sm disabled:opacity-30 hover:bg-gray-50 transition-colors"
          >
            ← Previous Page
          </button>
          <button
            onClick={() => setCurrentPageIdx(Math.min(displayPages.length - 1, currentPageIdx + 1))}
            disabled={currentPageIdx === displayPages.length - 1}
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
