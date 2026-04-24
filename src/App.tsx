import { useState, useCallback, useRef, useEffect } from 'react';
import { useSurahList, usePageData } from './hooks/useQuran';
import { useVerseAudioPlayer } from './hooks/useAudioPlayer';
import { useFavorites } from './hooks/useFavorites';
import { useBookmarks } from './hooks/useBookmarks';
import { Sidebar } from './components/Sidebar';
import { MushafViewer } from './components/MushafViewer';
import { RightPanel } from './components/RightPanel';
import './index.css';

function App() {
  const { surahs, loading } = useSurahList();
  const [currentPage, setCurrentPage] = useState(1);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [rightPanelOpen, setRightPanelOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [rightPanelCollapsed, setRightPanelCollapsed] = useState(false);
  const [rightPanelWidth, setRightPanelWidth] = useState(320);
  const { favorites, toggleFavorite } = useFavorites();

  // Resource selections
  const [translationId, setTranslationId] = useState(20);
  const [reciterId, setReciterId] = useState(7);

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

  const handleSelectPage = useCallback((page: number) => {
    audio.stop();
    setSelectedVerseKey(null);
    setCurrentPage(page);
  }, [audio]);

  const handleReciterChange = useCallback((id: number) => {
    audio.stop();
    setReciterId(id);
  }, [audio]);

  // Banner height for mobile sidebar offset
  const bannerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (bannerRef.current) {
      document.documentElement.style.setProperty('--banner-h', `${bannerRef.current.offsetHeight}px`);
    }
  });

  // Drag resize for right panel
  const draggingRef = useRef(false);
  const handleResizeStart = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    draggingRef.current = true;
    const startX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const startWidth = rightPanelWidth;

    const onMove = (ev: MouseEvent | TouchEvent) => {
      const currentX = 'touches' in ev ? ev.touches[0].clientX : (ev as MouseEvent).clientX;
      const delta = startX - currentX; // dragging left = wider panel
      const newWidth = Math.max(200, Math.min(800, startWidth + delta));
      setRightPanelWidth(newWidth);
    };

    const onEnd = () => {
      draggingRef.current = false;
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onEnd);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onEnd);
    document.addEventListener('touchmove', onMove);
    document.addEventListener('touchend', onEnd);
  }, [rightPanelWidth]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-stone-100">
        <div className="w-10 h-10 border-4 border-purple-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const leftCol = sidebarCollapsed ? '40px' : 'auto';
  const rightCol = rightPanelCollapsed ? '40px' : `${rightPanelWidth}px`;
  const gridColsLg = rightPanelCollapsed
    ? `${leftCol} 1fr ${rightCol}`
    : `${leftCol} 1fr auto ${rightCol}`;

  // On desktop (lg+), offset FABs past the right panel so they don't overlap
  // On mobile, panel is overlay/hidden so no offset needed — handled via CSS variable
  const rpOffset = rightPanelCollapsed ? 40 : rightPanelWidth;
  const fabRight = 16; // base right in px
  const fabRightLg = rpOffset + 16;
  const stopFabRightLg = rpOffset + 80;

  return (
    <div
      className="h-screen overflow-hidden bg-stone-200 flex flex-col"
      style={{
        '--fab-right': `${fabRight}px`,
        '--fab-right-lg': `${fabRightLg}px`,
        '--stop-right-lg': `${stopFabRightLg}px`,
      } as React.CSSProperties}
    >
      <div className="max-w-[1600px] w-full mx-auto h-full flex flex-col bg-stone-100 shadow-xl">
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
              <p className="text-[9px] md:text-[10px] font-semibold tracking-[0.22em] text-amber-300 uppercase leading-none">Digital Mushaf</p>
              <h1 className="text-lg md:text-2xl lg:text-3xl font-bold tracking-tight leading-tight">The Noble Quran</h1>
              <p className="hidden sm:block text-[10px] md:text-xs text-purple-300 tracking-wide">Read · Listen · Reflect</p>
            </div>
          </div>

          {/* Centre: Bismillah (hidden on small screens) */}
          <div className="hidden lg:flex flex-col items-center gap-0.5 shrink-0">
            <span className="font-arabic text-lg md:text-xl text-amber-200/90 leading-relaxed" dir="rtl">
              بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ
            </span>
            <span className="text-[8px] tracking-[0.25em] text-purple-300 uppercase">In the name of Allah</span>
          </div>

          {/* Right: Arabic title */}
          <div className="text-right shrink-0">
            <p className="text-[9px] md:text-[10px] font-semibold tracking-[0.22em] text-amber-300 uppercase leading-none">المصحف الشريف</p>
            <span className="font-arabic text-2xl md:text-3xl lg:text-4xl font-bold leading-tight" dir="rtl">القرآن الكريم</span>
          </div>
        </div>
      </header>

      {/* Main content grid */}
      <div
        className="flex-1 min-h-0 grid grid-cols-[1fr] lg:grid-cols-[var(--grid-cols-lg)]"
        style={{ '--grid-cols-lg': gridColsLg } as React.CSSProperties}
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

        {/* Center: Mushaf viewer */}
        <main className="overflow-hidden min-h-0 min-w-0">
          <MushafViewer
            currentPage={currentPage}
            verseBounds={verseBounds}
            selectedVerseKey={selectedVerseKey}
            onPageChange={handleSelectPage}
            onVerseSelect={setSelectedVerseKey}
          />
        </main>

        {/* Resize handle */}
        {!rightPanelCollapsed && (
          <div
            className="w-1.5 cursor-col-resize bg-gray-200 hover:bg-purple-400 active:bg-purple-500 transition-colors items-center justify-center group hidden lg:flex"
            onMouseDown={handleResizeStart}
            onTouchStart={handleResizeStart}
            title="Drag to resize"
          >
            <div className="w-0.5 h-8 bg-gray-400 group-hover:bg-white rounded-full" />
          </div>
        )}

        {/* Right panel */}
        <RightPanel
          verses={verses}
          loading={dataLoading}
          activeVerseKey={audio.activeVerseKey}
          selectedVerseKey={selectedVerseKey}
          translationId={translationId}
          currentPage={currentPage}
          bookmarks={bookmarks}
          isBookmarked={isBookmarked}
          onToggleBookmark={toggleBookmark}
          onTranslationChange={setTranslationId}
          onPlayVerse={audio.playVerse}
          onPlayFrom={audio.playFrom}
          onNavigateToPage={handleSelectPage}
          collapsed={rightPanelCollapsed}
          onToggleCollapse={() => setRightPanelCollapsed((c) => !c)}
          open={rightPanelOpen}
          onClose={() => setRightPanelOpen(false)}
        />
      </div>

      {/* Mobile Translation/Tafsir FAB */}
      <button
        onClick={() => setRightPanelOpen(!rightPanelOpen)}
        className="lg:hidden fixed right-4 top-[calc(var(--banner-h,56px)+12px)] z-50 w-12 h-12 rounded-full bg-purple-700 text-white shadow-lg flex items-center justify-center hover:bg-purple-600 active:bg-purple-800 transition-colors"
        title="Translation / Tafsir"
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
          <path d="M11.25 4.533A9.707 9.707 0 006 3a9.735 9.735 0 00-3.25.555.75.75 0 00-.5.707v14.25a.75.75 0 001 .707A8.237 8.237 0 016 18.75c1.995 0 3.823.707 5.25 1.886V4.533zM12.75 20.636A8.214 8.214 0 0118 18.75c.966 0 1.89.166 2.75.47a.75.75 0 001-.708V4.262a.75.75 0 00-.5-.707A9.735 9.735 0 0018 3a9.707 9.707 0 00-5.25 1.533v16.103z" />
        </svg>
      </button>

      {/* Play/Pause FAB - bottom right, offset past RightPanel on desktop */}
      <button
        onClick={() => {
          if (audio.status === 'idle') audio.playAll();
          else if (audio.status === 'paused') audio.resume();
          else if (audio.status === 'playing') audio.pause();
        }}
        className="fixed right-4 lg:right-[var(--fab-right-lg)] bottom-6 z-50 w-14 h-14 rounded-full bg-purple-700 text-white shadow-lg flex items-center justify-center hover:bg-purple-600 active:bg-purple-800 transition-all"
        title={audio.status === 'playing' ? 'Pause' : 'Play'}
      >
        {audio.status === 'playing' ? (
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-7 h-7">
            <path d="M5.75 3a.75.75 0 00-.75.75v16.5c0 .414.336.75.75.75h2.5a.75.75 0 00.75-.75V3.75A.75.75 0 008.25 3h-2.5zM15.75 3a.75.75 0 00-.75.75v16.5c0 .414.336.75.75.75h2.5a.75.75 0 00.75-.75V3.75a.75.75 0 00-.75-.75h-2.5z" />
          </svg>
        ) : (
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-7 h-7">
            <path fillRule="evenodd" d="M4.5 5.653c0-1.426 1.529-2.33 2.779-1.643l11.54 6.348c1.295.712 1.295 2.573 0 3.285L7.28 19.991c-1.25.687-2.779-.217-2.779-1.643V5.653z" clipRule="evenodd" />
          </svg>
        )}
      </button>

      {/* Stop FAB - visible only when playing/paused */}
      {audio.status !== 'idle' && (
        <button
          onClick={audio.stop}
          className="fixed right-20 lg:right-[var(--stop-right-lg)] bottom-6 z-50 w-12 h-12 rounded-full bg-red-600 text-white shadow-lg flex items-center justify-center hover:bg-red-500 active:bg-red-700 transition-all"
          title="Stop"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
            <path fillRule="evenodd" d="M4.5 7.5a3 3 0 013-3h9a3 3 0 013 3v9a3 3 0 01-3 3h-9a3 3 0 01-3-3v-9z" clipRule="evenodd" />
          </svg>
        </button>
      )}

      </div>
    </div>
  );
}

export default App;
