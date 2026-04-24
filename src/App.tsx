import { useState, useCallback } from 'react';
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
  const [sidebarOpen, setSidebarOpen] = useState(false);    // mobile overlay
  const [rightPanelOpen, setRightPanelOpen] = useState(false); // mobile overlay
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);    // desktop collapse
  const [rightPanelCollapsed, setRightPanelCollapsed] = useState(false); // desktop collapse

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

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-stone-100">
        <div className="w-10 h-10 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // Dynamic grid columns based on collapse state
  const leftCol = sidebarCollapsed ? '40px' : 'auto';
  const rightCol = rightPanelCollapsed ? '40px' : 'auto';

  return (
    <div className="h-screen overflow-hidden bg-stone-100 flex flex-col">
      <div className="flex-1 min-h-0" style={{ display: 'grid', gridTemplateColumns: `${leftCol} 1fr ${rightCol}` }}>
        {/* Mobile toggles */}
        <button
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="fixed top-3 left-3 z-50 lg:hidden bg-emerald-700 text-white p-2 rounded-lg shadow-md"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
            <path fillRule="evenodd" d="M3 6.75A.75.75 0 013.75 6h16.5a.75.75 0 010 1.5H3.75A.75.75 0 013 6.75zM3 12a.75.75 0 01.75-.75h16.5a.75.75 0 010 1.5H3.75A.75.75 0 013 12zm0 5.25a.75.75 0 01.75-.75h16.5a.75.75 0 010 1.5H3.75a.75.75 0 01-.75-.75z" clipRule="evenodd" />
          </svg>
        </button>
        <button
          onClick={() => setRightPanelOpen(!rightPanelOpen)}
          className="fixed top-3 right-3 z-50 xl:hidden bg-emerald-700 text-white p-2 rounded-lg shadow-md"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
            <path d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25" stroke="currentColor" strokeWidth="1.5" fill="none" />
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
        <main className="overflow-y-auto min-h-0">
          <MushafViewer
            currentPage={currentPage}
            activeSurah={activeSurah}
            onPageChange={handleSelectPage}
          />
        </main>

        {/* Right panel */}
        <RightPanel
          verses={verses}
          loading={dataLoading}
          activeVerseKey={audio.activeVerseKey}
          translationId={translationId}
          onTranslationChange={setTranslationId}
          onPlayVerse={audio.playVerse}
          onPlayFrom={audio.playFrom}
          open={rightPanelOpen}
          collapsed={rightPanelCollapsed}
          onClose={() => setRightPanelOpen(false)}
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
