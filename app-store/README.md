# Store Submission Guide — Mushaf Al-Qari

## Directory Structure

```
app-store/
├── README.md              ← This file
├── screenshots/
│   ├── iphone/            ← 6 App Store screenshots at 1242×2688
│   ├── ipad/              ← 6 App Store screenshots at 2048×2732
│   ├── android-phone/     ← 6 Play Store screenshots at 1080×1920
│   └── android-tablet/    ← 6 Play Store screenshots at 1600×2560
├── previews/
│   ├── iphone/
│   │   └── app-preview-01.mov ← 886×1920 App Store preview
│   └── ipad/
│       └── app-preview-01.mov ← 1200×1600 App Store preview
├── apple/
│   └── metadata.md        ← App Store Connect listing
└── google-play/
    ├── metadata.md        ← Google Play Console listing
    ├── icon-512.png       ← 512×512 hi-res listing icon
    └── feature-graphic.png ← 1024×500 banner (required by Play Store)
```

## Shared Assets
- **iPhone screenshots** — 6 PNGs at 1242×2688
- **iPad screenshots** — 6 PNGs at 2048×2732
- **Android phone screenshots** — 6 PNGs at 1080×1920
- **Android tablet screenshots** — 6 PNGs at 1600×2560
- Regenerate both sets with `npm run screenshots:app-store`
- **iPhone App Preview** — H.264/AAC MOV at 886×1920, up to 30 seconds
- **iPad App Preview** — H.264/AAC MOV at 1200×1600, up to 30 seconds
- Regenerate both with `npm run preview:app-store`
- Regenerate one with `npm run preview:app-store -- --device=iphone` or `--device=ipad`
- **App icon** — the الْقُرْآن wordmark on emerald
- **Google Play feature graphic** — 1024×500 branded Mushaf composition
- Regenerate with `npm run feature-graphic:google-play`
- **Privacy policy** — deployed at `https://quran.alqari.no/privacy.html`
- **Contact** — info@alqari.no

## Changing the app icon

> **Neither store takes its listing icon from the uploaded build.** Shipping a
> new AAB or IPA changes the icon on the device home screen only. The logo shown
> on the store page comes from artwork uploaded by hand in the console, and will
> keep showing the old mark until someone replaces it.

After running `node scripts/generate-icons.mjs`, upload these by hand:

| Where | Asset |
|---|---|
| Play Console → Store presence → Main store listing → App icon | `google-play/icon-512.png` |
| Play Console → same page → Feature graphic | `google-play/feature-graphic.png` |
| App Store Connect → App Information | taken from the build, no upload needed |

Apple reads the icon from the IPA, so iOS updates itself on the next release.
Google does not.

---

## Apple App Store

See [`apple/metadata.md`](apple/metadata.md) for the full listing.

### Submission Checklist
1. [ ] Apple Developer account confirmed ($99/year)
2. [ ] Create App ID in Apple Developer portal
3. [ ] Set up signing certificate + provisioning profile
4. [ ] Add signing secrets to GitHub Actions
5. [ ] Create app in App Store Connect
6. [ ] Upload screenshots from `screenshots/`
7. [ ] Fill in metadata from `apple/metadata.md`
8. [ ] Set Privacy Policy URL: `https://quran.alqari.no/privacy.html`
9. [ ] Set Support URL: `mailto:info@alqari.no`
10. [ ] Build and upload IPA via CI
11. [ ] Submit for review

### Age Rating
- No objectionable content → 4+
- Category: Reference (primary), Education (secondary)

---

## Google Play Store

See [`google-play/metadata.md`](google-play/metadata.md) for the full listing.

### Submission Checklist
1. [ ] Google Play Developer account ($25 one-time)
2. [ ] Create app in Google Play Console
3. [ ] Upload screenshots from `screenshots/`
4. [ ] Upload feature graphic from `google-play/feature-graphic.png`
5. [ ] Upload hi-res icon: `google-play/icon-512.png`
6. [ ] Fill in listing from `google-play/metadata.md`
7. [ ] Set Privacy Policy URL: `https://quran.alqari.no/privacy.html`
8. [ ] Complete Data Safety form (no data collected)
9. [ ] Content rating questionnaire → Everyone
10. [ ] Build and upload signed AAB via CI
11. [ ] Submit for review
