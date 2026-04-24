import { useState, useCallback, useRef } from 'react';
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

  // Drag resize for right panel
  const draggingRef = useRef(false);
  const handleResizeStart = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    draggingRef.current = true;
    const startX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const startWidth = rightPanelWidth;

    const onMove = (ev: MouseEvent | TouchEvent) => {
      const currentX = 'touches' in ev ? ev.touches[0].clientX : (ev as MouseEvent).clientX;
      const delta = startX - currentX;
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
  const gridCols = rightPanelCollapsed
    ? `${leftCol} 1fr ${rightCol}`
    : `${leftCol} 1fr auto ${rightCol}`;

  return (
    <div className="h-screen overflow-hidden bg-stone-100 flex flex-col">
      {/* Top banner */}
      <header className="bg-gradient-to-r from-emerald-900 via-emerald-800 to-emerald-900 text-white shrink-0 shadow-lg relative overflow-hidden" dir="ltr">
        {/* Decorative geometric pattern */}
        <div className="absolute inset-0 opacity-[0.07]" style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M30 0L60 30L30 60L0 30z' fill='none' stroke='white' stroke-width='1'/%3E%3Cpath d='M30 10L50 30L30 50L10 30z' fill='none' stroke='white' stroke-width='0.5'/%3E%3C/svg%3E")`,
          backgroundSize: '40px 40px',
        }} />
        <div className="relative flex items-center justify-between px-6 py-4">
          <div className="flex items-center gap-4">
            {/* Mobile sidebar toggle */}
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="lg:hidden text-emerald-200 hover:text-white p-1"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
                <path fillRule="evenodd" d="M3 6.75A.75.75 0 013.75 6h16.5a.75.75 0 010 1.5H3.75A.75.75 0 013 6.75zM3 12a.75.75 0 01.75-.75h16.5a.75.75 0 010 1.5H3.75A.75.75 0 013 12zm0 5.25a.75.75 0 01.75-.75h16.5a.75.75 0 010 1.5H3.75a.75.75 0 01-.75-.75z" clipRule="evenodd" />
              </svg>
            </button>
            <div>
              <h1 className="text-2xl font-bold tracking-tight leading-tight">
                <span className="font-arabic mr-3 text-3xl">القرآن الكريم</span>
                <span className="text-emerald-200 font-normal text-base hidden sm:inline">— The Noble Quran</span>
              </h1>
            </div>
          </div>
          {activeSurah && (
            <div className="text-right hidden sm:block">
              <span className="font-arabic text-emerald-100 text-xl" dir="rtl">{activeSurah.name}</span>
              <span className="text-emerald-300 text-sm block">{activeSurah.englishName} · Page {currentPage}</span>
            </div>
          )}
        </div>
      </header>

      {/* Main content grid */}
      <div className="flex-1 min-h-0" style={{ display: 'grid', gridTemplateColumns: gridCols }}>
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
            className="w-1.5 cursor-col-resize bg-gray-200 hover:bg-emerald-400 active:bg-emerald-500 transition-colors flex items-center justify-center group"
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
        />
      </div>

      {/* Audio bar */}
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
  );
}

export default App;
