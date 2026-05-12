# iOS App Build & Distribution Guide

## Overview

The Quran Al-Qari app uses **Capacitor** to wrap the web app into a native iOS application for App Store distribution.

---

## Prerequisites

- **Mac with Xcode 16+** (required for iOS builds)
- **Apple Developer Account** ($99/year) — [developer.apple.com](https://developer.apple.com)
- **Node.js 20+**

---

## Local Development

### Build & open in Xcode

```bash
cd quran-app
npm install
npm run ios:sync    # Build web app + sync to iOS project
npm run ios:open    # Opens Xcode
```

### In Xcode

1. Select your **Apple Developer Team** in *Signing & Capabilities*
2. Replace the default **App Icon** in `Assets.xcassets/AppIcon` with your 1024×1024 icon
3. Select a simulator or connected device
4. **Product → Run** (⌘R)

### After web code changes

```bash
npm run ios:sync    # Rebuilds web + syncs to iOS
```

Then rebuild in Xcode.

---

## GitHub Actions CI/CD

The workflow `.github/workflows/build-ios-app.yml` provides two build modes:

### 1. Development Build (automatic)

Runs on every push to `main` that touches `quran-app/`. Builds for iOS Simulator (no signing needed) to validate compilation.

### 2. Release Build (manual)

Trigger via **Actions tab → "Build Quran iOS App" → Run workflow → select "release"**.

Builds a signed `.ipa` archive and uploads it as a GitHub artifact (retained 14 days).

### Required GitHub Secrets for Release Builds

| Secret | Description | How to get it |
|--------|-------------|---------------|
| `IOS_BUILD_CERTIFICATE_BASE64` | Apple Distribution certificate (.p12) encoded as base64 | Export from Keychain Access, then `base64 -i cert.p12` |
| `IOS_P12_PASSWORD` | Password used when exporting the .p12 file | The password you set during export |
| `IOS_PROVISION_PROFILE_BASE64` | App Store provisioning profile encoded as base64 | Download from [Apple Developer Portal](https://developer.apple.com/account/resources/profiles/list), then `base64 -i profile.mobileprovision` |
| `IOS_KEYCHAIN_PASSWORD` | Temporary keychain password (any random string) | Generate any password, e.g. `openssl rand -base64 24` |
| `IOS_TEAM_ID` | Your Apple Developer Team ID (10-char alphanumeric) | Found at [developer.apple.com/account](https://developer.apple.com/account) under Membership |

### Setting up secrets

1. Go to your GitHub repo → **Settings → Secrets and variables → Actions**
2. Click **New repository secret** for each secret listed above

### Step-by-step: Generating the certificate & profile

1. **Apple Distribution Certificate**
   - Open Keychain Access on your Mac
   - Keychain Access → Certificate Assistant → Request a Certificate from a Certificate Authority
   - Upload the CSR at [developer.apple.com/account/resources/certificates](https://developer.apple.com/account/resources/certificates)
   - Download the certificate, double-click to install in Keychain
   - Right-click the certificate in Keychain → Export → save as `.p12` with a password
   - Encode: `base64 -i Certificates.p12 | pbcopy` (copies to clipboard)

2. **Provisioning Profile**
   - Go to [developer.apple.com/account/resources/profiles](https://developer.apple.com/account/resources/profiles)
   - Create a new **App Store** profile for bundle ID `com.alqari.quran`
   - Download the `.mobileprovision` file
   - Encode: `base64 -i profile.mobileprovision | pbcopy`

---

## App Store Submission

### From GitHub Actions

1. Download the `.ipa` artifact from the workflow run
2. Open **Transporter** app on your Mac (free from the Mac App Store)
3. Drag the `.ipa` into Transporter → Deliver

### From Xcode

1. **Product → Archive**
2. In the Organizer, select the archive → **Distribute App**
3. Choose **App Store Connect** → follow the prompts

### App Store Connect Setup

1. Go to [appstoreconnect.apple.com](https://appstoreconnect.apple.com)
2. Create a new app with bundle ID `com.alqari.quran`
3. Fill in app metadata: name, description, screenshots, category (Reference or Education)
4. Submit for review

---

## Project Structure

```
quran-app/
├── capacitor.config.ts      # Capacitor configuration
├── ios/                      # Native iOS project
│   ├── App/
│   │   ├── App.xcodeproj/   # Xcode project file
│   │   ├── App/
│   │   │   ├── AppDelegate.swift
│   │   │   ├── Info.plist    # iOS app config (background audio enabled)
│   │   │   └── Assets.xcassets/
│   │   └── CapApp-SPM/      # Swift Package Manager dependencies
│   └── .gitignore
├── package.json              # npm scripts: ios:sync, ios:open
└── dist/                     # Built web assets (synced to iOS)
```

---

## Configuration

### `capacitor.config.ts`

- **App ID**: `com.alqari.quran`
- **App Name**: `Quran Al-Qari`
- **Web Dir**: `dist` (Vite build output)

### `Info.plist` — Background Audio

Background audio is enabled so Quran playback continues when the screen is locked:

```xml
<key>UIBackgroundModes</key>
<array>
    <string>audio</string>
</array>
```
