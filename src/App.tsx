import { useState, useCallback, useEffect } from 'react';
import { useSurahList, usePageData } from './hooks/useQuran';
import { useVerseAudioPlayer } from './hooks/useAudioPlayer';
import { usePageQcfData } from './hooks/usePageQcfData';
import { useChapterAudioPlayer } from './hooks/useChapterAudioPlayer';
import { useFavorites } from './hooks/useFavorites';
import { useBookmarks } from './hooks/useBookmarks';
import { useVerseNotes } from './hooks/useVerseNotes';
import { Sidebar } from './components/Sidebar';
import { MushafViewer } from './components/MushafViewer';
import { RightPanel } from './components/RightPanel';
import './index.css';

function App() {
  const { surahs, loading } = useSurahList();
  const [currentPage, setCurrentPage] = useState(() => {
    // Check URL hash first, then localStorage
    const hash = window.location.hash.slice(1);
    const pageMatch = hash.match(/page=(\d+)/);
    if (pageMatch) { const n = Number(pageMatch[1]); if (n >= 1 && n <= 604) return n; }
    try {
      const stored = localStorage.getItem('lastReadPage');
      if (stored) { const n = Number(stored); if (n >= 1 && n <= 604) return n; }
    } catch { /* ignore */ }
    return 1;
  });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [rightPanelOpen, setRightPanelOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [rightPanelCollapsed, setRightPanelCollapsed] = useState(true);
  const [rightPanelFullscreen, setRightPanelFullscreen] = useState(false);
  const [mushafFullscreen, setMushafFullscreen] = useState(false);
  const [rightPanelWidth, setRightPanelWidth] = useState(() => {
    try {
      const stored = localStorage.getItem('rightPanelWidth');
      if (stored) return Math.max(250, Math.min(600, Number(stored)));
    } catch { /* ignore */ }
    return 360;
  });
  const { favorites, toggleFavorite } = useFavorites();

  // Resource selections
  const [translationId, setTranslationId] = useState(20);
  const [reciterId] = useState(7);

  // Selected verse (via word click)
  const [selectedVerseKey, setSelectedVerseKey] = useState<string | null>(null);

  // Requested tab for right panel
  const [requestedTab, setRequestedTab] = useState<'verses' | 'bookmarks' | null>(null);

  const activeSurah = surahs.findLast(
    (s) => currentPage >= s.pages[0] && currentPage <= s.pages[1]
  ) ?? null;

  const TOTAL_PAGES = 604;

  const handlePageEnd = useCallback(() => {
    setCurrentPage((p) => Math.min(TOTAL_PAGES, p + 1));
  }, []);

  const { verses, loading: dataLoading } = usePageData(currentPage, translationId, reciterId);
  const audio = useVerseAudioPlayer(verses, handlePageEnd);
  const { bookmarks, toggleBookmark, setBookmarkColor, isBookmarked, getBookmarkColor } = useBookmarks();
  const verseNotes = useVerseNotes();

  // QCF font-based rendering data
  const { words: pageWords } = usePageQcfData(currentPage);

  // Chapter-level audio with word timing
  const chapterNumber = activeSurah?.number ?? null;
  const chapterAudio = useChapterAudioPlayer(chapterNumber, reciterId);

  const handleSelectPage = useCallback((page: number, verseKey?: string) => {
    audio.stop();
    chapterAudio.stop();
    setSelectedVerseKey(verseKey ?? null);
    setCurrentPage(page);
    if (!verseKey) setRightPanelOpen(false);
  }, [audio, chapterAudio]);

  const handleVerseLongPress = useCallback((verseKey: string) => {
    setSelectedVerseKey(verseKey);
    setRightPanelCollapsed(false);
    setRightPanelOpen(true);
  }, []);


  // Persist right panel width
  useEffect(() => {
    try { localStorage.setItem('rightPanelWidth', String(rightPanelWidth)); } catch { /* ignore */ }
  }, [rightPanelWidth]);

  // Persist last-read page and sync URL hash
  useEffect(() => {
    try { localStorage.setItem('lastReadPage', String(currentPage)); } catch { /* ignore */ }
    const newHash = `page=${currentPage}`;
    if (window.location.hash !== `#${newHash}`) {
      window.history.replaceState(null, '', `#${newHash}`);
    }
  }, [currentPage]);

  // Listen for hash changes (browser back/forward)
  useEffect(() => {
    const handler = () => {
      const hash = window.location.hash.slice(1);
      const pageMatch = hash.match(/page=(\d+)/);
      if (pageMatch) {
        const n = Number(pageMatch[1]);
        if (n >= 1 && n <= 604) setCurrentPage(n);
      }
    };
    window.addEventListener('hashchange', handler);
    return () => window.removeEventListener('hashchange', handler);
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-stone-100 dark:bg-stone-900">
        <div className="w-10 h-10 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const leftCol = sidebarCollapsed ? '40px' : '280px';
  const gridColsLg = rightPanelCollapsed
    ? `${leftCol} 1fr 40px`
    : rightPanelFullscreen
      ? `${leftCol} 1fr`
      : `${leftCol} minmax(0,1fr) ${rightPanelWidth}px`;

  // Mobile grid: panel always takes full screen on mobile
  const mobileGridCols = !rightPanelOpen
    ? '1fr'
    : '1fr';

  // Mushaf fullscreen: just the viewer, no chrome
  if (mushafFullscreen) {
    return (
      <div className="h-screen overflow-auto bg-stone-900 flex flex-col">
        <main className="flex-1 min-h-0">
          <MushafViewer
            currentPage={currentPage}
            fullscreen={true}
            pageWords={pageWords}
            activeVerseKey={chapterAudio.activeVerseKey}
            selectedVerseKey={selectedVerseKey}
            activeSurahName={activeSurah?.englishName}
            isBookmarked={isBookmarked}
            getBookmarkColor={getBookmarkColor}
            onPageChange={handleSelectPage}
            onVerseSelect={setSelectedVerseKey}
            onVerseLongPress={handleVerseLongPress}
            onToggleFullscreen={() => setMushafFullscreen(false)}
          />
        </main>
      </div>
    );
  }

  return (
    <div className="h-screen bg-stone-200 dark:bg-stone-900 flex flex-col overflow-hidden max-lg:overflow-hidden">
      <div className="max-w-[1600px] w-full mx-auto flex flex-col bg-stone-100 dark:bg-stone-800 shadow-xl min-h-screen max-lg:min-h-0 max-lg:h-screen">
      {/* Main content grid */}
      <div
        className="flex-1 grid grid-cols-[var(--grid-cols)] lg:grid-cols-[var(--grid-cols-lg)]"
        style={{ display: 'grid', '--grid-cols': mobileGridCols, '--grid-cols-lg': gridColsLg, minHeight: '500px' } as React.CSSProperties}
      >
        {/* Left sidebar */}
        <Sidebar
          surahs={surahs}
          currentPage={currentPage}
          activeSurah={activeSurah}
          open={sidebarOpen}
          collapsed={sidebarCollapsed}
          onClose={() => setSidebarOpen(false)}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          onSelectPage={handleSelectPage}
          favorites={favorites}
          onToggleFavorite={toggleFavorite}
        />

        {/* Center: Mushaf viewer (hidden when panel is fullscreen on desktop, or open on mobile) */}
        <main className={[
          'min-h-0 min-w-0 overflow-visible',
          rightPanelFullscreen ? 'lg:hidden' : '',
          rightPanelOpen ? 'max-lg:hidden' : '',
        ].join(' ')}>
          <MushafViewer
            currentPage={currentPage}
            fullscreen={false}
            pageWords={pageWords}
            activeVerseKey={chapterAudio.activeVerseKey}
            selectedVerseKey={selectedVerseKey}
            activeSurahName={activeSurah?.englishName}
            isBookmarked={isBookmarked}
            getBookmarkColor={getBookmarkColor}
            onPageChange={handleSelectPage}
            onVerseSelect={setSelectedVerseKey}
            onVerseLongPress={handleVerseLongPress}
            onToggleFullscreen={() => setMushafFullscreen(true)}
          />
        </main>

        {/* Right panel */}
        <RightPanel
          verses={verses}
          loading={dataLoading}
          activeVerseKey={audio.activeVerseKey}
          selectedVerseKey={selectedVerseKey}
          translationId={translationId}
          currentPage={currentPage}
          surahs={surahs}
          bookmarks={bookmarks}
          isBookmarked={isBookmarked}
          onToggleBookmark={toggleBookmark}
          onSetBookmarkColor={setBookmarkColor}
          onTranslationChange={setTranslationId}
          onPlayFrom={audio.playFrom}
          onStop={audio.stop}
          onNavigateToPage={handleSelectPage}
          onVerseSelect={setSelectedVerseKey}
          collapsed={rightPanelCollapsed}
          onToggleCollapse={() => {
            if (rightPanelFullscreen) {
              setRightPanelFullscreen(false);
            } else {
              setRightPanelCollapsed((c) => !c);
            }
          }}
          fullscreen={rightPanelFullscreen}
          onToggleFullscreen={() => setRightPanelFullscreen((f) => !f)}
          open={rightPanelOpen}
          onClose={() => { setRightPanelFullscreen(false); setRightPanelOpen(false); }}
          width={rightPanelWidth}
          onWidthChange={setRightPanelWidth}
          getNote={verseNotes.getNote}
          setNote={verseNotes.setNote}
          hasNote={verseNotes.hasNote}
          requestedTab={requestedTab}
          onTabShown={() => setRequestedTab(null)}
        />
      </div>

      {/* Mobile FABs — always visible, toggle panels */}
      <button
        className="lg:hidden fixed z-50 w-12 h-12 rounded-full bg-emerald-800 text-white shadow-lg flex items-center justify-center active:scale-95 transition-transform"
        style={{ left: 'max(1.5rem, env(safe-area-inset-left, 0px))', bottom: 'calc(1.5rem + env(safe-area-inset-bottom, 0px))' }}
        onClick={() => { setRightPanelOpen(false); setSidebarOpen((o) => !o); }}
        aria-label="Surah selection"
      >
        <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>
      <button
        className="lg:hidden fixed z-50 w-12 h-12 rounded-full bg-emerald-800 text-white shadow-lg flex items-center justify-center active:scale-95 transition-transform"
        style={{ right: 'max(1.5rem, env(safe-area-inset-right, 0px))', bottom: 'calc(1.5rem + env(safe-area-inset-bottom, 0px))' }}
        onClick={() => { setSidebarOpen(false); setRightPanelOpen((o) => !o); }}
        aria-label="Translation & Tafsir"
      >
        <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.746 0 3.332.477 4.5 1.253v13C19.832 18.477 18.246 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
        </svg>
      </button>

      </div>
    </div>
  );
}

export default App;
