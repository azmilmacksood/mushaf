import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// Detect Capacitor runtime and add class for Capacitor-only CSS
if ((window as unknown as { Capacitor?: unknown }).Capacitor) {
  document.documentElement.classList.add('capacitor');
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
