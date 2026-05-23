# Mushaf Al-Qari

A beautiful, pixel-perfect Quran Mushaf web application with authentic Arabic typography, verse-by-verse audio recitation, translations, tafsir, and AI-powered verse exploration.

🌐 **Live:** [quran.alqari.no](https://quran.alqari.no)

## Screenshots

<p align="center">
  <img src="app-store/screenshots/screenshot-6.png" width="200" alt="Mushaf Page" />
  <img src="app-store/screenshots/screenshot-5.png" width="200" alt="Surah Navigation" />
  <img src="app-store/screenshots/screenshot-3.png" width="200" alt="Word-by-Word Translation" />
</p>
<p align="center">
  <img src="app-store/screenshots/screenshot-4.png" width="200" alt="Settings" />
  <img src="app-store/screenshots/screenshot-2.png" width="200" alt="Bookmarks" />
  <img src="app-store/screenshots/screenshot-1.png" width="200" alt="AI Verse Explorer" />
</p>

## Features

- **Authentic Mushaf Layout** — Pixel-perfect rendering using QCF v2 fonts from the King Fahd Quran Complex
- **Recitation Mode** — Real-time word-by-word recitation tracking using on-device speech recognition. Follows your voice as you recite, highlighting each word in sequence. Supports all 14 Ḥurūf Muqaṭṭaʿāt (disconnected letters) and seamless cross-page recitation. All processing happens locally on your device — no audio is sent to the cloud.
- **Verse-by-Verse Audio** — Listen with word highlighting and auto page-advance
- **Word-by-Word Breakdown** — Arabic text with transliteration and English meaning
- **Translations & Tafsir** — Multiple translations with tafsir panel
- **AI Verse Explorer** — Ask questions about any verse with AI-powered context
- **Bookmarks & Favorites** — Save and organize your reading progress
- **Offline PWA** — Install on your phone, works without internet after first load
- **Dark Mode** — Comfortable reading in any lighting
- **Swipe Navigation** — Horizontal or vertical page navigation

## Tech Stack

- React 19 + TypeScript
- Tailwind CSS 4
- Vite + VitePWA (Service Worker with offline caching)
- Capacitor (iOS & Android native wrappers)
- [quran.com API v4](https://api-docs.quran.com/)

## Development

```bash
npm install
npm run dev      # Start dev server
npm run build    # Production build
npm run preview  # Preview production build
```

## Privacy

Mushaf Al-Qari collects no personal data. See [Privacy Policy](https://quran.alqari.no/privacy.html).

## Contact

📧 [info@alqari.no](mailto:info@alqari.no)

