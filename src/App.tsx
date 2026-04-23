import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { SurahSelector } from './components/SurahSelector'
import { RecitationPage } from './components/RecitationPage'
import './index.css'

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<SurahSelector />} />
        <Route path="/recite/:surahNumber" element={<RecitationPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
