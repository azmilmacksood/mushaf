import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { preloadPageFont } from './hooks/usePageQcfData'

// Eagerly preload QCF fonts for the user's starting page and neighbors
// so the first page render is instant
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

preloadPageFont(startPage);
preloadPageFont(startPage - 1);
preloadPageFont(startPage + 1);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
