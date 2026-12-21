# Android App Build & Distribution Guide

## Overview

The Al-Qari app uses **Capacitor** to wrap the web app into a native Android application for Google Play Store distribution.

---

## Prerequisites

- **Android Studio** (free) — [developer.android.com/studio](https://developer.android.com/studio)
- **Node.js 22+**
- **Google Play Developer Account** ($25 one-time) — only for Play Store publishing

---

## Local Development

### Build & open in Android Studio

```bash
cd mushaf
npm install
npm run android:sync    # Build web app + sync to Android project
npm run android:open    # Opens Android Studio
```

### In Android Studio

1. Wait for Gradle sync to complete
2. Select an emulator or connected device
3. Click **Run** (▶) or press Shift+F10

### After web code changes

```bash
npm run android:sync    # Rebuilds web + syncs to Android
```

Then rebuild in Android Studio.

### Testing on a physical device

1. Enable **Developer Options** on your Android phone (tap Build Number 7 times in Settings → About)
2. Enable **USB Debugging** in Developer Options
3. Connect via USB, allow debugging when prompted
4. Select your device in Android Studio → Run

No signing or fees required for sideloading debug builds.

---

## GitHub Actions CI/CD

The workflow `.github/workflows/build-android-app.yml` provides two build modes:

### 1. Development Build (manual)

Dispatch with `build_type=development`. Builds a **debug APK** and uploads it as a downloadable artifact. Native builds do not run on ordinary `main` pushes.

**To download:**
1. Go to **Actions** tab → click the workflow run
2. Scroll to **Artifacts** at the bottom
3. Download `al-qari-debug.apk`
4. Transfer to your Android device and install (enable "Install from unknown sources" if prompted)

### 2. Release Build (manual)

Trigger via **Actions tab → "Build Quran Android App" → Run workflow → select "release"**.

Builds a signed `.aab` (Android App Bundle) for Google Play Store upload.

Tags matching `v*` also build a signed release. Neither path uploads to Google Play; upload remains a separate, explicitly authorized operation. For migration verification, dispatch `build_type=release` on `main` without creating a tag.

CI overrides `versionCode` with the validated `NATIVE_BUILD_NUMBER_OFFSET + github.run_number` (repository variable `NATIVE_BUILD_NUMBER_OFFSET=1000`). This starts above the previous Android code 63 and iOS build 198 while preserving marketing version **1.0.63** and application ID **com.alqari.quran**. Never lower/reset the offset or reuse an older workflow run for a new store submission: reruns retain the same number. The shared counter fails outside 199-9999 to respect iOS build-number limits; plan a new numbering scheme before exhaustion. Local builds without `-PnativeBuildNumber` retain code 63.

Reuse the existing signing keystore and aliases during repository migration; do not generate replacement identities.

### Required GitHub Secrets for Release Builds

| Secret | Description |
|--------|-------------|
| `ANDROID_KEYSTORE_BASE64` | Your signing keystore file, base64-encoded |
| `ANDROID_KEYSTORE_PASSWORD` | Password for the keystore |
| `ANDROID_KEY_ALIAS` | Alias name for the signing key |
| `ANDROID_KEY_PASSWORD` | Password for the signing key |

### Setting up secrets

1. Go to your GitHub repo → **Settings → Secrets and variables → Actions**
2. Click **New repository secret** for each secret listed above

### Step-by-step: Generating the signing keystore

1. **Generate a keystore** (run once, keep the file safe forever):

   ```bash
   keytool -genkey -v \
     -keystore release.keystore \
     -alias al-qari \
     -keyalg RSA \
     -keysize 2048 \
     -validity 10000
   ```

   You'll be prompted for passwords and identity info. Remember the passwords!

2. **Encode as base64** for GitHub secrets:

   ```bash
   # macOS/Linux
   base64 -i release.keystore | pbcopy

   # Windows (PowerShell)
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("release.keystore")) | Set-Clipboard
   ```

3. **Add secrets** to GitHub:
   - `ANDROID_KEYSTORE_BASE64` → paste the base64 string
   - `ANDROID_KEYSTORE_PASSWORD` → the keystore password you chose
   - `ANDROID_KEY_ALIAS` → `al-qari` (or whatever alias you used)
   - `ANDROID_KEY_PASSWORD` → the key password you chose

⚠️ **Important**: Back up your `release.keystore` file securely. If you lose it, you cannot update your app on the Play Store.

---

## Google Play Store Submission

### First-time setup

1. Create a [Google Play Developer account](https://play.google.com/console) ($25 one-time fee)
2. Create a new app in the Play Console
3. Fill in the store listing: name, description, screenshots, category
4. Set up content rating questionnaire
5. Set pricing (free)

### Upload the AAB

1. Download the `.aab` artifact from the GitHub Actions release build
2. In Play Console → **Production → Create new release**
3. Upload the `.aab` file
4. Add release notes
5. **Review and roll out**

First review typically takes 1-3 days.

---

## Project Structure

```
mushaf/
├── capacitor.config.ts          # Capacitor configuration
├── android/                     # Native Android project
│   ├── app/
│   │   ├── build.gradle         # App-level Gradle config
│   │   ├── src/main/
│   │   │   ├── AndroidManifest.xml
│   │   │   ├── java/com/alqari/quran/
│   │   │   │   └── MainActivity.java
│   │   │   └── res/             # Icons, splash screens, layouts
│   │   └── proguard-rules.pro
│   ├── build.gradle             # Project-level Gradle config
│   ├── gradle/                  # Gradle wrapper
│   └── settings.gradle
├── package.json                 # npm scripts: android:sync, android:open
└── dist/                        # Built web assets (synced to Android)
```

---

## Configuration

### `capacitor.config.ts`

- **App ID**: `com.alqari.quran`
- **App Name**: `Al-Qari`
- **Web Dir**: `dist` (Vite build output)

### Customizing the app icon

Replace the icon files in `android/app/src/main/res/mipmap-*/` with your own icons. Use [Android Asset Studio](https://romannurik.github.io/AndroidAssetStudio/icons-launcher.html) to generate all required sizes from a single image.
