import { useState, useCallback, useRef, useEffect } from 'react';
import { useSurahList, usePageData } from './hooks/useQuran';
import { useVerseAudioPlayer } from './hooks/useAudioPlayer';
import { useFavorites } from './hooks/useFavorites';
import { useBookmarks } from './hooks/useBookmarks';
import { useVerseNotes } from './hooks/useVerseNotes';
import { Sidebar } from './components/Sidebar';
import { MushafViewer } from './components/MushafViewer';
import { RightPanel } from './components/RightPanel';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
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
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [rightPanelCollapsed, setRightPanelCollapsed] = useState(true);
  const [rightPanelFullscreen, setRightPanelFullscreen] = useState(false);
  const [mushafFullscreen, setMushafFullscreen] = useState(false);
  const [dualPage, setDualPage] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(() => {
    try {
      const stored = localStorage.getItem('darkMode');
      if (stored !== null) return stored === 'true';
    } catch { /* ignore */ }
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });
  const [visitedPages, setVisitedPages] = useState<Set<number>>(() => {
    try {
      const stored = localStorage.getItem('visitedPages');
      if (stored) return new Set(JSON.parse(stored) as number[]);
    } catch { /* ignore */ }
    return new Set();
  });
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

  // Selected verse (via image overlay click)
  const [selectedVerseKey, setSelectedVerseKey] = useState<string | null>(null);

  const activeSurah = surahs.find(
    (s) => currentPage >= s.pages[0] && currentPage <= s.pages[1]
  ) ?? null;

  const TOTAL_PAGES = 604;

  const handlePageEnd = useCallback(() => {
    setCurrentPage((p) => Math.min(TOTAL_PAGES, p + 1));
  }, []);

  const { verses, verseBounds, loading: dataLoading } = usePageData(currentPage, translationId, reciterId);
  const audio = useVerseAudioPlayer(verses, handlePageEnd);
  const { bookmarks, toggleBookmark, isBookmarked } = useBookmarks();
  const verseNotes = useVerseNotes();

  const handleSelectPage = useCallback((page: number, verseKey?: string) => {
    audio.stop();
    setSelectedVerseKey(verseKey ?? null);
    setCurrentPage(page);
  }, [audio]);


  // Banner height for mobile sidebar offset
  const bannerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (bannerRef.current) {
      document.documentElement.style.setProperty('--banner-h', `${bannerRef.current.offsetHeight}px`);
    }
  });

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
    setVisitedPages((prev) => {
      if (prev.has(currentPage)) return prev;
      const next = new Set(prev);
      next.add(currentPage);
      try { localStorage.setItem('visitedPages', JSON.stringify([...next])); } catch { /* ignore */ }
      return next;
    });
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

  // Apply dark mode class to <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try { localStorage.setItem('darkMode', String(darkMode)); } catch { /* ignore */ }
  }, [darkMode]);

  // Global '?' key to toggle shortcuts modal
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-stone-100 dark:bg-stone-900">
        <div className="w-10 h-10 border-4 border-purple-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const leftCol = sidebarCollapsed ? '40px' : 'auto';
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
            verseBounds={verseBounds}
            fullscreen={true}
            dualPage={dualPage}
            onPageChange={handleSelectPage}
            onVerseSelect={setSelectedVerseKey}
            onToggleFullscreen={() => setMushafFullscreen(false)}
            onToggleDualPage={() => setDualPage((d) => !d)}
          />
        </main>
      </div>
    );
  }

  return (
    <div className="h-screen bg-stone-200 dark:bg-stone-900 flex flex-col overflow-auto">
      <div className="max-w-[1600px] w-full mx-auto flex flex-col bg-stone-100 dark:bg-stone-800 shadow-xl min-h-screen">
      {/* Professional banner */}
      <header ref={bannerRef} className="bg-gradient-to-r from-purple-950 via-purple-800 to-purple-950 text-white shrink-0 shadow-2xl relative overflow-hidden" dir="ltr">
        {/* Geometric pattern overlay */}
        <div className="absolute inset-0 opacity-[0.08]" style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg width='80' height='80' viewBox='0 0 80 80' xmlns='http://www.w3.org/2000/svg'%3E%3Cpolygon points='40,4 76,22 76,58 40,76 4,58 4,22' fill='none' stroke='white' stroke-width='1'/%3E%3Cpolygon points='40,16 64,28 64,52 40,64 16,52 16,28' fill='none' stroke='white' stroke-width='0.6'/%3E%3Cpolygon points='40,28 52,34 52,46 40,52 28,46 28,34' fill='none' stroke='white' stroke-width='0.4'/%3E%3C/svg%3E")`,
          backgroundSize: '80px 80px',
        }} />
        {/* Gold top accent line */}
        <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-amber-400 to-transparent" />
        {/* Gold bottom accent line */}
        <div className="absolute bottom-0 inset-x-0 h-[1px] bg-gradient-to-r from-transparent via-amber-500/60 to-transparent" />

        <div className="relative flex items-center justify-between px-4 py-2 md:px-6 md:py-3 gap-4">
          {/* Left: menu + English title */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="lg:hidden text-purple-200 hover:text-white p-1 shrink-0"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
                <path fillRule="evenodd" d="M3 6.75A.75.75 0 013.75 6h16.5a.75.75 0 010 1.5H3.75A.75.75 0 013 6.75zM3 12a.75.75 0 01.75-.75h16.5a.75.75 0 010 1.5H3.75A.75.75 0 013 12zm0 5.25a.75.75 0 01.75-.75h16.5a.75.75 0 010 1.5H3.75a.75.75 0 01-.75-.75z" clipRule="evenodd" />
              </svg>
            </button>
            <div className="min-w-0">
              <h1 className="text-lg md:text-2xl lg:text-3xl font-bold tracking-tight leading-tight">The Noble Quran</h1>
            </div>
          </div>

          {/* Centre: Bismillah (hidden on small screens) */}
          <div className="hidden lg:flex flex-col items-center gap-0.5 shrink-0">
            <span className="font-arabic text-lg md:text-xl text-amber-200/90 leading-relaxed" dir="rtl">
              بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ
            </span>
            <span className="text-[8px] tracking-[0.25em] text-purple-300 uppercase">In the name of Allah, the Most Gracious, the Most Merciful</span>
          </div>

          {/* Right: controls + Arabic title */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setDarkMode((d) => !d)}
              className="text-purple-300 hover:text-white p-1 rounded transition-colors"
              title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {darkMode ? (
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
                  <path d="M10 2a.75.75 0 01.75.75v1.5a.75.75 0 01-1.5 0v-1.5A.75.75 0 0110 2zM10 15a.75.75 0 01.75.75v1.5a.75.75 0 01-1.5 0v-1.5A.75.75 0 0110 15zM10 7a3 3 0 100 6 3 3 0 000-6zM15.657 5.404a.75.75 0 10-1.06-1.06l-1.061 1.06a.75.75 0 001.06 1.06l1.06-1.06zM6.464 14.596a.75.75 0 10-1.06-1.06l-1.06 1.06a.75.75 0 001.06 1.06l1.06-1.06zM18 10a.75.75 0 01-.75.75h-1.5a.75.75 0 010-1.5h1.5A.75.75 0 0118 10zM5 10a.75.75 0 01-.75.75h-1.5a.75.75 0 010-1.5h1.5A.75.75 0 015 10zM14.596 15.657a.75.75 0 001.06-1.06l-1.06-1.061a.75.75 0 10-1.06 1.06l1.06 1.06zM5.404 6.464a.75.75 0 001.06-1.06l-1.06-1.06a.75.75 0 10-1.06 1.06l1.06 1.06z" />
                </svg>
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
                  <path fillRule="evenodd" d="M7.455 2.004a.75.75 0 01.26.77 7 7 0 009.958 7.967.75.75 0 011.067.853A8.5 8.5 0 116.647 1.921a.75.75 0 01.808.083z" clipRule="evenodd" />
                </svg>
              )}
            </button>
            <button
              onClick={() => setShortcutsOpen(true)}
              className="text-purple-300 hover:text-white p-1 rounded transition-colors"
              title="Keyboard shortcuts (?)"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
                <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zM8.94 6.94a.75.75 0 11-1.061-1.061 3.75 3.75 0 015.304 5.304l-1.06 1.06a1.5 1.5 0 00-.44 1.061v.25a.75.75 0 01-1.5 0v-.25a3 3 0 01.879-2.122l1.06-1.06a2.25 2.25 0 00-3.182-3.182zM10 15a.75.75 0 100-1.5.75.75 0 000 1.5z" clipRule="evenodd" />
              </svg>
            </button>
            <span className="font-arabic text-2xl md:text-3xl lg:text-4xl font-bold leading-tight" dir="rtl">القرآن الكريم</span>
          </div>
        </div>
      </header>

      {/* Main content grid */}
      <div
        className="flex-1 grid grid-cols-[var(--grid-cols)] lg:grid-cols-[var(--grid-cols-lg)]"
        style={{ '--grid-cols': mobileGridCols, '--grid-cols-lg': gridColsLg, minHeight: '500px' } as React.CSSProperties}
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
          visitedPages={visitedPages}
        />

        {/* Center: Mushaf viewer (hidden when panel is fullscreen on desktop, or open on mobile) */}
        <main className={[
          'min-h-0 min-w-0 overflow-visible',
          rightPanelFullscreen ? 'lg:hidden' : '',
          rightPanelOpen ? 'max-lg:hidden' : '',
        ].join(' ')}>
          <MushafViewer
            currentPage={currentPage}
            verseBounds={verseBounds}
            fullscreen={false}
            dualPage={dualPage}
            onPageChange={handleSelectPage}
            onVerseSelect={setSelectedVerseKey}
            onToggleFullscreen={() => setMushafFullscreen(true)}
            onToggleDualPage={() => setDualPage((d) => !d)}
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
          playbackRate={audio.playbackRate}
          onPlaybackRateChange={audio.setPlaybackRate}
          repeatMode={audio.repeatMode}
          onRepeatModeChange={audio.setRepeatMode}
          getNote={verseNotes.getNote}
          setNote={verseNotes.setNote}
          hasNote={verseNotes.hasNote}
        />
      </div>

      {/* Mobile Translation/Tafsir FAB (hidden when panel is open) */}
      {!rightPanelOpen && (
        <button
          onClick={() => setRightPanelOpen(true)}
          className="lg:hidden fixed right-4 top-[calc(var(--banner-h,56px)+12px)] z-50 w-12 h-12 rounded-full bg-purple-700 text-white shadow-lg flex items-center justify-center hover:bg-purple-600 active:bg-purple-800 transition-colors"
          title="Translation / Tafsir"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
            <path d="M11.25 4.533A9.707 9.707 0 006 3a9.735 9.735 0 00-3.25.555.75.75 0 00-.5.707v14.25a.75.75 0 001 .707A8.237 8.237 0 016 18.75c1.995 0 3.823.707 5.25 1.886V4.533zM12.75 20.636A8.214 8.214 0 0118 18.75c.966 0 1.89.166 2.75.47a.75.75 0 001-.708V4.262a.75.75 0 00-.5-.707A9.735 9.735 0 0018 3a9.707 9.707 0 00-5.25 1.533v16.103z" />
          </svg>
        </button>
      )}

      </div>

      <KeyboardShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}

export default App;
