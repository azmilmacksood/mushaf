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
  const gridCols = rightPanelCollapsed
    ? `${leftCol} 1fr ${rightCol}`
    : `${leftCol} 1fr auto ${rightCol}`;

  return (
    <div className="h-screen overflow-hidden bg-stone-100 flex flex-col">
      <div className="flex-1 min-h-0" style={{ display: 'grid', gridTemplateColumns: gridCols }}>
        {/* Mobile sidebar toggle */}
        <button
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="fixed top-3 left-3 z-50 lg:hidden bg-emerald-700 text-white p-2 rounded-lg shadow-md"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
            <path fillRule="evenodd" d="M3 6.75A.75.75 0 013.75 6h16.5a.75.75 0 010 1.5H3.75A.75.75 0 013 6.75zM3 12a.75.75 0 01.75-.75h16.5a.75.75 0 010 1.5H3.75A.75.75 0 013 12zm0 5.25a.75.75 0 01.75-.75h16.5a.75.75 0 010 1.5H3.75a.75.75 0 01-.75-.75z" clipRule="evenodd" />
          </svg>
        </button>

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

      <AudioBar
        status={audio.status}
        activeVerseKey={audio.activeVerseKey}
        reciterId={reciterId}
        onReciterChange={handleReciterChange}
        onPlayAll={audio.playAll}
        onPause={audio.pause}
        onResume={audio.resume}
        onStop={audio.stop}
      />
    </div>
  );
}

export default App;
