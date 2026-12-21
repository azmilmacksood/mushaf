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

## Standalone publishing

This repository is the publishing source for Mushaf. The former `quran-app/`
contents now live at the root, including the `api/` speech-token function.
The Classic AI backend remains in `quran-ai-func/`; the ancillary Python
service and its history remain in `quran-whisper-api/`.

| Workflow | Manual dispatch on `main` | Destination |
| --- | --- | --- |
| `deploy-quran-app.yml` | No inputs | Existing Azure Static Web App `rg-quran-app/quran-mushaf-app`, root `dist` plus `api` |
| `deploy-quran-ai-func.yml` | No inputs | Existing Azure Function `quran-ai-func` |
| `build-android-app.yml` | `build_type=release` | Signed AAB artifact only, no Google Play upload |
| `build-ios-app.yml` | `build_type=release`, `upload_to_store=false` | Signed IPA artifact only, no Apple/TestFlight upload |

Keep the production domain `https://quran.alqari.no`, Azure hostname
`orange-forest-06e91030f.7.azurestaticapps.net`, backend URLs, browser storage
keys, native ID `com.alqari.quran`, and existing signing identities unchanged.
Classic-only AI and its server-side 100/day quota are retained.

Native CI requires repository variable `NATIVE_BUILD_NUMBER_OFFSET=1000`.
Both platforms use validated offset + workflow run number, above the previous
Android code 63 and iOS build 198, without changing marketing version 1.0.63.
Do not lower the offset, submit older runs after newer builds, or reuse a rerun
as a new store build. See the [Android](ANDROID_BUILD_GUIDE.md) and
[iOS](IOS_BUILD_GUIDE.md) guides for continuity limits and explicit store publishing.

The frontend requires secret `QURAN_AZURE_STATIC_WEB_APPS_API_TOKEN`.
The backend uses Azure OIDC, not a publish-profile secret. Configure a
user-assigned managed identity with **Website Contributor** scoped only to
the existing `quran-ai-func` function app. Its federated credential must use
issuer `https://token.actions.githubusercontent.com`, audience
`api://AzureADTokenExchange`, and subject
`repo:azmilmacksood@18195181/mushaf@1505926491:ref:refs/heads/main`.
This is the subject actually issued by GitHub for this repository, including
immutable owner/repository IDs; the legacy name-only subject does not match.
Set repository variables
`AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, and `AZURE_SUBSCRIPTION_ID` for that identity.
The deployment job grants only `id-token: write` and `contents: read` and runs
only on `main`, including manual dispatches. `azure/login` authenticates before
`Azure/functions-action` resolves the existing Linux Consumption hosting plan.
Keep its URL-valued `WEBSITE_RUN_FROM_PACKAGE`: external package storage is the
supported default for that plan, and must not be cleared to force ZIP deployment.
See the [official Functions action guidance](https://github.com/Azure/functions-action/tree/v1#use-oidc-recommended).

The speech-token API also uses the existing
Azure application settings (not repository secrets). Native signing and optional
Apple upload secret names are listed in the native guides. Preserve Azure runtime
settings, including the Classic/Scholar deployment and speech configuration.

Before publishing changes, run from the repository root:

```bash
npx tsc --noEmit
npm run lint
npm run build
node --test scripts/native-build-number.test.mjs
npx playwright test e2e/ai-modes.spec.ts --project=mobile
dotnet publish quran-ai-func/QuranAiFunc.csproj -c Release -o quran-ai-func/output
```

The existing `v*` tags and filtered component history are retained. The migrated
`v1.0.63` GitHub Release preserves its original title, notes and signed AAB;
it is not a new store release. Do not dispatch native workflows from historical
tags during migration: those commits predate the standalone path changes.

## Privacy

Mushaf Al-Qari collects no personal data. See [Privacy Policy](https://quran.alqari.no/privacy.html).

## Contact

📧 [info@alqari.no](mailto:info@alqari.no)

