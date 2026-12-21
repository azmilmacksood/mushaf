# Mushaf Al-Qari

A Quran reading and study app with authentic Mushaf typography, audio recitation, translations, and tafsir.

**[Open Mushaf Al-Qari](https://mushaf.alqari.no)**

## Features

- **Read your way:** page-based and flowing QCF4 layouts, search, surah and verse navigation, and shareable verse links.
- **Listen and practise:** verse and chapter audio, word highlighting, playback speed, repetition, and pauses.
- **Study in context:** word-by-word meanings, translations, tafsir, and optional Classic AI study tools.
- **Keep your place:** bookmarks, favorites, verse notes, reading position, and preferences stored locally.
- **Make it comfortable:** responsive layouts, system/light/dark themes, and an installable PWA with offline downloads.

Uncached content, audio, and AI need a connection. Experimental recitation following is off by default and depends on microphone permission and browser/native speech support; recognition is not guaranteed to run offline.

<p align="center">
  <img src="app-store/screenshots/iphone/01-beautiful-mushaf.png" width="200" alt="Mushaf reading view" />
  <img src="app-store/screenshots/iphone/03-translation-and-tafsir.png" width="200" alt="Translation and tafsir" />
  <img src="app-store/screenshots/iphone/05-ai-study-companion.png" width="200" alt="AI study companion" />
</p>

## Quick start

Use **Node.js 22** and npm:

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Development and production builds automatically prepare QCF4 fonts and page data from the installed dependency.

```sh
npm run build       # Typecheck and build for production
npm run preview     # Serve the production build locally
```

Classic AI uses the hosted backend by default. To use a development backend, set `VITE_AI_FUNCTION_URL` in `.env.local`. Vite variables are public browser configuration: never put credentials in them. Vite does not host the Azure Functions APIs.

## Project structure

React, TypeScript, Tailwind CSS, and Vite power the frontend; Capacitor provides the iOS and Android wrappers.

| Path | Contents |
| --- | --- |
| `src/`, `public/` | Application, web assets, and PWA configuration |
| `api/`, `quran-ai-func/` | Speech-token API and .NET 8 Classic AI backend |
| `quran-whisper-api/` | Separate Python transcription and verse-matching service |
| `android/`, `ios/` | Native projects |
| `e2e/`, `scripts/` | Browser tests, build helpers, and artwork tooling |
| `app-store/`, `licenses/` | Store assets, metadata, and attribution |

## Development guides

- [Android builds](ANDROID_BUILD_GUIDE.md) and [iOS builds](IOS_BUILD_GUIDE.md)
- [Python service setup](quran-whisper-api/README.md)
- [Store assets and submission](app-store/README.md)
- [Icon generation](scripts/icons/README.md)
- Azure deployment workflows: [web and speech API](.github/workflows/deploy-quran-app.yml), [Classic AI backend](.github/workflows/deploy-quran-ai-func.yml)

For browser tests, install Chromium with `npx playwright install chromium`, then run `npm run test:e2e`. Run `npx tsc --noEmit` for the standalone typecheck and `npm run lint` for lint diagnostics.

## Privacy and attribution

See the [privacy policy](https://mushaf.alqari.no/privacy.html), [support page](https://mushaf.alqari.no/support.html), and [font licenses and artwork attribution](licenses/README.md).

Quran reading resources and audio use Quran.com/Quran CDN services; Mushaf rendering uses QCF4 fonts. Branding uses Scheherazade New glyph outlines under the SIL Open Font License.

Contact: [info@alqari.no](mailto:info@alqari.no)
