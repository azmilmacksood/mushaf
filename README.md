# Mushaf Al-Qari

Read, listen to, and study the Quran on the web, iOS, and Android.

**Live app:** [quran.alqari.no](https://quran.alqari.no)

**Marketing version:** 1.0.63

**Native app ID:** `com.alqari.quran`

## Reading and study

- QCF4 Mushaf typography with page-based and flowing reading layouts.
- Surah, juz, page, and verse navigation, search, and shareable verse links.
- Verse and chapter audio, word highlighting, playback speed, repetition, and pauses.
- Word-by-word meanings, translations, and tafsir in the study panel.
- Bookmarks, favorites, verse notes, saved reading position, and reading preferences stored locally.
- System, light, and dark themes, responsive layouts, and first-run guidance.
- Installable PWA with cached app resources and Quran data; settings also offer offline downloads. Uncached resources, audio, and AI still require a connection.
- Optional Classic AI study tools grounded in classical tafsir, with a server-side allowance of 100 responses per day and additional rate limiting. AI can be turned off.
- Experimental recitation following and accuracy feedback, disabled by default. Recognition uses browser or native speech services and depends on platform support and microphone permission; do not assume recognition is always offline or on-device.

<p align="center">
  <img src="app-store/screenshots/iphone/01-beautiful-mushaf.png" width="200" alt="Mushaf reading view" />
  <img src="app-store/screenshots/iphone/03-translation-and-tafsir.png" width="200" alt="Translation and tafsir study tools" />
  <img src="app-store/screenshots/iphone/05-ai-study-companion.png" width="200" alt="AI study companion" />
</p>

## Repository layout

The frontend and speech-token API live at the repository root; there is no nested `quran-app` workspace.

| Path | Purpose |
| --- | --- |
| `src/` | React 19 and TypeScript application, components, hooks, and Quran API clients |
| `public/` | Web/PWA icons, manifest, static hosting configuration, privacy and support pages |
| `api/` | Azure Static Web Apps managed Node.js function for short-lived speech tokens |
| `quran-ai-func/` | .NET 8 isolated Azure Functions app for Classic AI (`POST /api/ask`, `GET /api/ping`) |
| `quran-whisper-api/` | Ancillary Python FastAPI transcription and verse-matching service, with its Quran corpus |
| `android/`, `ios/` | Capacitor 8 native projects |
| `e2e/` | Playwright reading, layout, AI, and browser-storage regressions |
| `scripts/` | QCF4 copying, native build numbering, artwork generation, and recitation tooling |
| `app-store/` | Required store screenshots, preview videos, listing artwork, and metadata |
| `licenses/` | Font license and artwork attribution |

Builds copy QCF4 fonts and all 604 pages from the locked `quran-qcf4` dependency into ignored `public/fonts/qcf4/` and `public/data/qcf4/` directories. Do not remove the copy step or commit its generated output.

## Local development

Use Node.js 22 and npm, matching CI:

```sh
npm ci
npm run dev
```

Vite prints the local URL. `predev` and `prebuild` prepare the QCF4 assets automatically. To build and serve the production bundle:

```sh
npm run build
npm run preview
```

The app uses Quran.com/Quran CDN services for reading resources and audio. Classic AI defaults to the existing Azure Function; set `VITE_AI_FUNCTION_URL` in an ignored `.env.local` file to point at a development backend. Vite variables are public browser configuration: never put credentials in `VITE_*` variables.

### Optional services

The Vite server does not host Azure Functions.

- **Classic AI:** install the .NET 8 SDK and Azure Functions Core Tools v4. Copy `quran-ai-func/local.settings.json.template` to an ignored `local.settings.json` in that directory, configure `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_KEY`, and `AZURE_OPENAI_DEPLOYMENT_SCHOLAR`, then run `func start` from `quran-ai-func/`. Use local storage emulation if required by `AzureWebJobsStorage`. The frontend Classic mode uses the backend's `scholar` tier; it is not a separate public mode.
- **Speech tokens:** the managed function reads `AZURE_SPEECH_KEY` and `AZURE_SPEECH_REGION` from server-side application settings. It returns short-lived tokens rather than embedding the Speech key in the browser.
- **Whisper:** follow the [Python service guide](quran-whisper-api/README.md) for a separate virtual environment, requirements, model download, and `uvicorn` startup. Its source and corpus are retained independently of frontend imports; it is not deployed by either Azure workflow below.

Keep all runtime credentials in ignored local settings or the hosting platform's secret settings, never in source control.

## Checks

Run from the root (on Windows, use `npm.cmd` and `npx.cmd` if PowerShell blocks the script shims):

```sh
npx tsc --noEmit
npm run lint
npm run build
node --test scripts/native-build-number.test.mjs
npx playwright install chromium
npx playwright test e2e/ai-modes.spec.ts --project=mobile
```

The targeted commands cover two native build-counter tests and eight Classic AI/mobile-storage regressions. `npm run test:e2e` runs the full configured Playwright suite across mobile and desktop viewports; Playwright starts Vite on port 5174. Test output belongs in ignored `test-results/` and `playwright-report/`, not in Git.

The full lint baseline currently contains 36 errors and 5 warnings in existing application source; do not treat that baseline as a passing check.

For backend changes, also publish with the .NET 8 SDK:

```sh
dotnet publish quran-ai-func/QuranAiFunc.csproj -c Release -o quran-ai-func/output
```

## Native apps and store assets

```sh
npm run android:sync
npm run android:open
npm run ios:sync
npm run ios:open
```

Sync builds the web app and copies it into the native project. Android needs Java 21 and Android tooling; iOS builds require macOS and Xcode. See the [Android build guide](ANDROID_BUILD_GUIDE.md), [iOS build guide](IOS_BUILD_GUIDE.md), and [store submission guide](app-store/README.md) for signing and publishing.

Both platforms retain app ID `com.alqari.quran` and marketing version `1.0.63`. CI computes the native build number as repository variable `NATIVE_BUILD_NUMBER_OFFSET` plus the workflow run number. Keep the offset at `1000` or higher: builds must remain above historical Android code 63 and iOS build 198. Do not lower the offset, submit an older run after a newer build, or treat a rerun as a new store build.

Store screenshots and listing artwork are maintained under `app-store/`, not among root-level diagnostic captures. Runtime icons and splash images are required even when selected indirectly by native resource names or asset catalogs.

| Task | Command |
| --- | --- |
| Regenerate web, native, and store icons/splashes | `node scripts/generate-icons.mjs` |
| Regenerate store screenshots | `npm run screenshots:app-store` |
| Regenerate Apple preview videos | `npm run preview:app-store` |
| Regenerate the Google Play banner | `npm run feature-graphic:google-play` |

Icon sources and font-shaping instructions live in [scripts/icons/README.md](scripts/icons/README.md). Preserve their inputs and the [font license](licenses/README.md).

## Publishing

Submit changes through a pull request targeting `main`, with approval from at least one collaborator before merging. Do not push directly to the publishing branch or bypass review.

Public visibility is a separate readiness decision. Removing signing material from the current tree does not remove it from preserved Git history; resolve that exposure before making this repository public.

| Workflow | Trigger | Destination |
| --- | --- | --- |
| `deploy-quran-app.yml` | Matching frontend/API path changes on `main`, or manual dispatch | Existing Azure Static Web App `rg-quran-app/quran-mushaf-app`, root `dist` plus `api` |
| `deploy-quran-ai-func.yml` | Backend path changes on `main`, or manual dispatch on `main` | Existing Azure Function `quran-ai-func` |
| `build-android-app.yml` | `v*` tags or manual dispatch | Debug APK or signed release AAB artifact; no Play Store upload |
| `build-ios-app.yml` | `v*` tags or manual dispatch | Simulator build or signed IPA; App Store upload requires explicit `upload_to_store=true` |

For native verification, manually select `build_type=release` and leave iOS `upload_to_store=false`. Do not create a release tag just to validate a change. Historical tags predate the root-layout migration; do not dispatch the current publishing process from them.

The production domain is `https://quran.alqari.no`, backed by `orange-forest-06e91030f.7.azurestaticapps.net`. Preserve the existing Azure resources, backend URLs, browser storage keys, app IDs, signing identities, and deployment targets.

### Azure authentication

The frontend workflow uses repository secret `QURAN_AZURE_STATIC_WEB_APPS_API_TOKEN`.

The AI backend uses scoped GitHub OIDC, not a publish profile. Its user-assigned managed identity needs **Website Contributor** only on the existing `quran-ai-func` function app. Configure the federated credential with:

- Issuer: `https://token.actions.githubusercontent.com`
- Audience: `api://AzureADTokenExchange`
- Subject: `repo:azmilmacksood@18195181/mushaf@1505926491:ref:refs/heads/main`

That subject includes immutable owner/repository IDs; the legacy name-only subject does not match the token issued for this repository. Set repository variables `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, and `AZURE_SUBSCRIPTION_ID` for the identity. The deployment job grants `id-token: write` and `contents: read` and runs only on `main`.

Preserve the Linux Consumption app's URL-valued `WEBSITE_RUN_FROM_PACKAGE`: external package storage is the supported default, and the setting must not be cleared to force ZIP deployment. See the [Functions action OIDC guidance](https://github.com/Azure/functions-action/tree/v1#use-oidc-recommended).

Azure OpenAI and Speech settings remain server-side Azure application settings. Native signing and optional Apple upload secret names are documented in the platform guides.

Android release CI recreates the ignored `android/app/release.keystore` from `ANDROID_KEYSTORE_BASE64` and removes it after the job. Keep local signing files out of Git; do not replace the existing signing identity.

## Privacy, support, and licensing

Preferences and reading annotations are stored in the browser/device. Network services are still used for uncached content, audio, AI, and platform-dependent speech recognition.

- [Privacy policy](https://quran.alqari.no/privacy.html)
- [Support](https://quran.alqari.no/support.html)
- [Font license and artwork attribution](licenses/README.md)
- Contact: [info@alqari.no](mailto:info@alqari.no)
