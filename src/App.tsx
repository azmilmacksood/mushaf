import { useState, useCallback, useRef, useEffect } from 'react';
import { useSurahList, usePageData } from './hooks/useQuran';
import { useVerseAudioPlayer } from './hooks/useAudioPlayer';
import { Sidebar } from './components/Sidebar';
import { MushafViewer } from './components/MushafViewer';
import { RightPanel } from './components/RightPanel';
import { AudioBar } from './components/AudioBar';
import './index.css';

function App() {
  const { surahs, loading } = useSurahList();
  const [currentPage, setCurrentPage] = useState(1);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [rightPanelOpen, setRightPanelOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [rightPanelCollapsed, setRightPanelCollapsed] = useState(false);
  const [rightPanelWidth, setRightPanelWidth] = useState(320);
  const [audioBarCollapsed, setAudioBarCollapsed] = useState(false);

  // Resource selections
  const [translationId, setTranslationId] = useState(20);
  const [reciterId, setReciterId] = useState(7);

  const activeSurah = surahs.find(
    (s) => currentPage >= s.pages[0] && currentPage <= s.pages[1]
  ) ?? null;

  const { verses, loading: dataLoading } = usePageData(currentPage, translationId, reciterId);
  const audio = useVerseAudioPlayer(verses);

  const handleSelectPage = useCallback((page: number) => {
    audio.stop();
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
        <div className="w-10 h-10 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const leftCol = sidebarCollapsed ? '40px' : 'auto';
  const rightCol = rightPanelCollapsed ? '40px' : `${rightPanelWidth}px`;
  const gridColsLg = rightPanelCollapsed
    ? `${leftCol} 1fr ${rightCol}`
    : `${leftCol} 1fr auto ${rightCol}`;

  return (
    <div className="h-screen overflow-hidden bg-stone-200 flex flex-col">
      <div className="max-w-[1600px] w-full mx-auto h-full flex flex-col bg-stone-100 shadow-xl">
      {/* Professional banner */}
      <header ref={bannerRef} className="bg-gradient-to-r from-emerald-900 via-emerald-800 to-emerald-900 text-white shrink-0 shadow-lg relative overflow-hidden" dir="ltr">
        <div className="absolute inset-0 opacity-[0.07]" style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M30 0L60 30L30 60L0 30z' fill='none' stroke='white' stroke-width='1'/%3E%3Cpath d='M30 10L50 30L30 50L10 30z' fill='none' stroke='white' stroke-width='0.5'/%3E%3C/svg%3E")`,
          backgroundSize: '40px 40px',
        }} />
        <div className="relative flex items-center justify-between px-6 py-4">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="lg:hidden text-emerald-200 hover:text-white p-1"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
                <path fillRule="evenodd" d="M3 6.75A.75.75 0 013.75 6h16.5a.75.75 0 010 1.5H3.75A.75.75 0 013 6.75zM3 12a.75.75 0 01.75-.75h16.5a.75.75 0 010 1.5H3.75A.75.75 0 013 12zm0 5.25a.75.75 0 01.75-.75h16.5a.75.75 0 010 1.5H3.75a.75.75 0 01-.75-.75z" clipRule="evenodd" />
              </svg>
            </button>
            <span className="text-2xl font-bold tracking-tight">The Noble Quran</span>
          </div>
          <span className="font-arabic text-3xl font-bold" dir="rtl">القرآن الكريم</span>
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
        />

        {/* Center: Mushaf viewer */}
        <main className="overflow-y-auto min-h-0 min-w-0">
          <MushafViewer
            currentPage={currentPage}
            activeSurah={activeSurah}
            onPageChange={handleSelectPage}
          />
        </main>

        {/* Resize handle */}
        {!rightPanelCollapsed && (
          <div
            className="w-1.5 cursor-col-resize bg-gray-200 hover:bg-emerald-400 active:bg-emerald-500 transition-colors items-center justify-center group hidden lg:flex"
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
          translationId={translationId}
          onTranslationChange={setTranslationId}
          onPlayVerse={audio.playVerse}
          onPlayFrom={audio.playFrom}
          collapsed={rightPanelCollapsed}
          onToggleCollapse={() => setRightPanelCollapsed((c) => !c)}
          open={rightPanelOpen}
          onClose={() => setRightPanelOpen(false)}
        />
      </div>

      {/* Mobile Translation/Tafsir FAB */}
      <button
        onClick={() => setRightPanelOpen(!rightPanelOpen)}
        className="lg:hidden fixed right-4 top-[calc(var(--banner-h,56px)+12px)] z-20 w-12 h-12 rounded-full bg-emerald-700 text-white shadow-lg flex items-center justify-center hover:bg-emerald-600 active:bg-emerald-800 transition-colors"
        title="Translation / Tafsir"
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
          <path d="M11.25 4.533A9.707 9.707 0 006 3a9.735 9.735 0 00-3.25.555.75.75 0 00-.5.707v14.25a.75.75 0 001 .707A8.237 8.237 0 016 18.75c1.995 0 3.823.707 5.25 1.886V4.533zM12.75 20.636A8.214 8.214 0 0118 18.75c.966 0 1.89.166 2.75.47a.75.75 0 001-.708V4.262a.75.75 0 00-.5-.707A9.735 9.735 0 0018 3a9.707 9.707 0 00-5.25 1.533v16.103z" />
        </svg>
      </button>

      {/* Mobile bottom recite bar */}
      <div className="lg:hidden shrink-0 bg-emerald-800 text-white flex items-center justify-between px-4 py-2">
        <span className="text-sm font-medium truncate">
          {audio.status === 'playing' && audio.activeVerseKey
            ? `Playing ${audio.activeVerseKey}`
            : audio.status === 'paused'
            ? 'Paused'
            : 'Recitation'}
        </span>
        <div className="flex items-center gap-2">
          {audio.status === 'playing' ? (
            <>
              <button onClick={audio.pause} className="p-2 rounded-full hover:bg-emerald-700 transition-colors" title="Pause">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
                  <path d="M5.75 3a.75.75 0 00-.75.75v12.5c0 .414.336.75.75.75h1.5a.75.75 0 00.75-.75V3.75A.75.75 0 007.25 3h-1.5zM12.75 3a.75.75 0 00-.75.75v12.5c0 .414.336.75.75.75h1.5a.75.75 0 00.75-.75V3.75a.75.75 0 00-.75-.75h-1.5z" />
                </svg>
              </button>
              <button onClick={audio.stop} className="p-2 rounded-full hover:bg-emerald-700 transition-colors" title="Stop">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
                  <path fillRule="evenodd" d="M4.5 2A1.5 1.5 0 003 3.5v13A1.5 1.5 0 004.5 18h11a1.5 1.5 0 001.5-1.5v-13A1.5 1.5 0 0015.5 2h-11z" clipRule="evenodd" />
                </svg>
              </button>
            </>
          ) : audio.status === 'paused' ? (
            <>
              <button onClick={audio.resume} className="p-2 rounded-full hover:bg-emerald-700 transition-colors" title="Resume">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
                  <path d="M6.3 2.84A1.5 1.5 0 004 4.11v11.78a1.5 1.5 0 002.3 1.27l9.344-5.891a1.5 1.5 0 000-2.538L6.3 2.84z" />
                </svg>
              </button>
              <button onClick={audio.stop} className="p-2 rounded-full hover:bg-emerald-700 transition-colors" title="Stop">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
                  <path fillRule="evenodd" d="M4.5 2A1.5 1.5 0 003 3.5v13A1.5 1.5 0 004.5 18h11a1.5 1.5 0 001.5-1.5v-13A1.5 1.5 0 0015.5 2h-11z" clipRule="evenodd" />
                </svg>
              </button>
            </>
          ) : (
            <button onClick={audio.playAll} className="px-4 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-500 transition-colors text-sm font-medium" title="Play all">
              ▶ Recite
            </button>
          )}
        </div>
      </div>

      {/* Desktop Audio bar */}
      <div className="hidden lg:block">
      <AudioBar
        status={audio.status}
        activeVerseKey={audio.activeVerseKey}
        reciterId={reciterId}
        collapsed={audioBarCollapsed}
        onReciterChange={handleReciterChange}
        onPlayAll={audio.playAll}
        onPause={audio.pause}
        onResume={audio.resume}
        onStop={audio.stop}
        onToggleCollapse={() => setAudioBarCollapsed((c) => !c)}
      />
      </div>
      </div>
    </div>
  );
}

export default App;
