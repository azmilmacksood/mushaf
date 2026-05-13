# App Store Submission Guide

## Required Assets Checklist

### ✅ Generated (in this directory)
- [x] **metadata.md** — App name, subtitle, description, keywords, what's new
- [x] **privacy.html** — Privacy policy (also deployed at `/privacy.html`)

### 📸 Screenshots (need to capture)
Apple requires screenshots at these sizes (portrait):

| Device | Resolution | Required |
|--------|-----------|----------|
| iPhone 6.7" (16 Pro Max) | 1290 × 2796 | ✅ Yes |
| iPhone 6.5" (11 Pro Max) | 1242 × 2688 | ✅ Yes |
| iPad Pro 12.9" | 2048 × 2732 | Only if iPad supported |

**Recommended screenshots (5-8):**
1. Main Mushaf reading view (page 1 — Al-Fatiha)
2. Mushaf page with verse highlighted
3. Surah navigation sidebar
4. Translation panel showing Arabic + translation
5. Dark mode reading view
6. Audio player active with lock screen controls
7. Bookmarks / favorites view

**To capture automatically:**
```bash
cd quran-app
npm install playwright
npx playwright install chromium
npm run preview &
node scripts/capture-screenshots.mjs http://localhost:4173
```

**To capture manually (best quality):**
1. Open the live app on an iPhone
2. Navigate to each screen
3. Take native screenshots (Power + Volume Up)
4. These are at native device resolution — perfect for App Store

### 🔧 Before Submission
1. [ ] Apple Developer account confirmed
2. [ ] Create App ID in Apple Developer portal
3. [ ] Set up signing certificate + provisioning profile
4. [ ] Add signing secrets to GitHub Actions
5. [ ] Create app in App Store Connect
6. [ ] Upload screenshots
7. [ ] Fill in metadata from `metadata.md`
8. [ ] Set Privacy Policy URL to your deployed `/privacy.html`
9. [ ] Set Support URL to GitHub Issues
10. [ ] Build and upload IPA via CI
11. [ ] Submit for review

### Privacy Policy URL
After deployment: `https://<your-domain>/privacy.html`

### Age Rating
- No objectionable content → 4+
- Category: Reference (primary), Education (secondary)
