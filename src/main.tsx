import { StrictMode, useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { preloadPageFont } from './hooks/usePageQcfData'
import { precacheAllFonts } from './utils/fontPrecache'

// Determine the user's starting page
const startPage = (() => {
  try {
    const hash = window.location.hash.slice(1);
    const match = hash.match(/page=(\d+)/);
    if (match) { const n = Number(match[1]); if (n >= 1 && n <= 604) return n; }
    const stored = localStorage.getItem('lastReadPage');
    if (stored) { const n = Number(stored); if (n >= 1 && n <= 604) return n; }
  } catch { /* ignore */ }
  return 1;
})();

// Preload 5 pages of fonts (current ±2) and collect their promises
const pagesToPreload = [startPage - 2, startPage - 1, startPage, startPage + 1, startPage + 2]
  .filter(p => p >= 1 && p <= 604);

const fontPromises = pagesToPreload.map(p => preloadPageFont(p));

// Wait for all 5 fonts before showing the app
const allFontsReady = Promise.all(fontPromises).catch(() => {});

function Root() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    allFontsReady.then(() => setReady(true));
    // Safety timeout: show app after 8s even if fonts haven't loaded
    const timer = setTimeout(() => setReady(true), 8000);
    return () => clearTimeout(timer);
  }, []);

  // Start background font download once app is ready
  useEffect(() => {
    if (!ready) return;
    // Delay to avoid competing with initial page load
    const delay = setTimeout(() => {
      precacheAllFonts().catch(() => {});
    }, 3000);
    return () => clearTimeout(delay);
  }, [ready]);

  if (!ready) {
    return (
      <div className="h-dvh flex flex-col items-center justify-center bg-stone-100 dark:bg-stone-900 gap-4">
        <div className="text-5xl">⏳</div>
        <p className="text-sm text-gray-500 dark:text-gray-400">Loading Mushaf fonts…</p>
      </div>
    );
  }

  return <App />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
