import { useState, useCallback } from 'react';
import { useSurahList } from './hooks/useQuran';
import { Sidebar } from './components/Sidebar';
import { MushafViewer } from './components/MushafViewer';
import './index.css';

function App() {
  const { surahs, loading } = useSurahList();
  const [currentPage, setCurrentPage] = useState(1);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const activeSurah = surahs.find(
    (s) => currentPage >= s.pages[0] && currentPage <= s.pages[1]
  ) ?? null;

  const handleSelectPage = useCallback((page: number) => {
    setCurrentPage(page);
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-stone-100">
        <div className="w-10 h-10 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="h-screen overflow-hidden bg-stone-100" style={{ display: 'grid', gridTemplateColumns: 'auto 1fr' }}>
      {/* Sidebar toggle (mobile) */}
      <button
        onClick={() => setSidebarOpen(!sidebarOpen)}
        className="fixed top-3 left-3 z-50 lg:hidden bg-emerald-700 text-white p-2 rounded-lg shadow-md"
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
          <path fillRule="evenodd" d="M3 6.75A.75.75 0 013.75 6h16.5a.75.75 0 010 1.5H3.75A.75.75 0 013 6.75zM3 12a.75.75 0 01.75-.75h16.5a.75.75 0 010 1.5H3.75A.75.75 0 013 12zm0 5.25a.75.75 0 01.75-.75h16.5a.75.75 0 010 1.5H3.75a.75.75 0 01-.75-.75z" clipRule="evenodd" />
        </svg>
      </button>

      {/* Sidebar (left) */}
      <Sidebar
        surahs={surahs}
        currentPage={currentPage}
        activeSurah={activeSurah}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onSelectPage={handleSelectPage}
      />

      {/* Main content (right) */}
      <main className="overflow-y-auto">
        <MushafViewer
          currentPage={currentPage}
          activeSurah={activeSurah}
          onPageChange={setCurrentPage}
        />
      </main>
    </div>
  );
}

export default App;
