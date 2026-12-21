# iOS App Build & Distribution Guide (No Mac Required)

## Overview

The Mushaf Al-Qari app uses **Capacitor** to wrap the web app into a native iOS application. All building, signing, and uploading is handled by **GitHub Actions** on a macOS runner — no Mac hardware needed.

---

## Prerequisites

- **Apple Developer Account** ($99/year) — [developer.apple.com](https://developer.apple.com)
- **OpenSSL** (pre-installed on Windows via Git Bash, or install via `winget install ShiningLight.OpenSSL`)
- **GitHub repository** with Actions enabled

---

## Step 1: Generate a Certificate Signing Request (CSR)

For the repository migration, reuse the existing certificate, provisioning profile, team and App Store record. The initial-setup instructions below are not instructions to replace existing signing identities.

Open PowerShell or Git Bash and run:

```bash
openssl req -nodes -newkey rsa:2048 -keyout ios_distribution.key -out ios_distribution.csr -subj "/CN=Mushaf Al-Qari/emailAddress=info@alqari.no"
```

This creates two files:
- `ios_distribution.key` — your private key (keep this safe, never share it)
- `ios_distribution.csr` — the signing request to upload to Apple

---

## Step 2: Create an Apple Distribution Certificate

1. Go to [developer.apple.com/account/resources/certificates](https://developer.apple.com/account/resources/certificates)
2. Click **+** → select **Apple Distribution**
3. Upload your `ios_distribution.csr` file
4. Download the resulting `.cer` file (e.g., `distribution.cer`)

---

## Step 3: Convert to .p12 Format

Convert the Apple certificate + your private key into a `.p12` bundle:

```bash
# First convert .cer (DER) to .pem
openssl x509 -inform DER -in distribution.cer -out distribution.pem

# Then create .p12 (you'll be asked to set a password — remember it!)
openssl pkcs12 -export -inkey ios_distribution.key -in distribution.pem -out distribution.p12
```

---

## Step 4: Create an App ID

1. Go to [developer.apple.com/account/resources/identifiers](https://developer.apple.com/account/resources/identifiers)
2. Click **+** → **App IDs** → **App**
3. Set:
   - **Description**: Mushaf Al-Qari
   - **Bundle ID** (Explicit): `com.alqari.quran`
4. Under **Capabilities**, enable **Background Modes** (for audio)
5. Click **Register**

---

## Step 5: Create a Provisioning Profile

1. Go to [developer.apple.com/account/resources/profiles](https://developer.apple.com/account/resources/profiles)
2. Click **+** → **App Store Connect** (under Distribution)
3. Select your App ID: `com.alqari.quran`
4. Select your Distribution certificate
5. Name it: `Mushaf Al-Qari App Store`
6. Download the `.mobileprovision` file

---

## Step 6: Encode Secrets as Base64

In PowerShell:

```powershell
# Encode the .p12 certificate
[Convert]::ToBase64String([IO.File]::ReadAllBytes("distribution.p12")) | Set-Clipboard
# Paste this as IOS_BUILD_CERTIFICATE_BASE64

# Encode the provisioning profile
[Convert]::ToBase64String([IO.File]::ReadAllBytes("Mushaf_Al_Qari_App_Store.mobileprovision")) | Set-Clipboard
# Paste this as IOS_PROVISION_PROFILE_BASE64
```

Or in Git Bash:

```bash
base64 -w 0 distribution.p12 | clip          # → IOS_BUILD_CERTIFICATE_BASE64
base64 -w 0 *.mobileprovision | clip          # → IOS_PROVISION_PROFILE_BASE64
```

---

## Step 7: Add GitHub Secrets

Go to your repo → **Settings → Secrets and variables → Actions** → **New repository secret**:

| Secret | Value |
|--------|-------|
| `IOS_BUILD_CERTIFICATE_BASE64` | Base64-encoded `.p12` file |
| `IOS_P12_PASSWORD` | Password you set when creating the `.p12` |
| `IOS_PROVISION_PROFILE_BASE64` | Base64-encoded `.mobileprovision` file |
| `IOS_KEYCHAIN_PASSWORD` | Any random string (e.g., `openssl rand -base64 24`) |
| `IOS_TEAM_ID` | Your 10-char Team ID from [developer.apple.com/account](https://developer.apple.com/account) → Membership |

---

## Step 8: Build via GitHub Actions

### Development Build (manual)
Dispatch with `build_type=development` and `upload_to_store=false`. Builds for iOS Simulator (no signing) to validate compilation. Ordinary `main` pushes do not build native apps.

### Release Build (manual)
1. Go to **Actions** tab → **"Build Quran iOS App"**
2. Click **Run workflow** → select **"release"**, keeping **upload_to_store=false**
3. The workflow builds a signed `.ipa` and uploads it as a GitHub artifact only. This is the migration verification path; it does not contact App Store Connect or TestFlight.

CI sets `CURRENT_PROJECT_VERSION` to the validated `NATIVE_BUILD_NUMBER_OFFSET + github.run_number`. Set the repository variable `NATIVE_BUILD_NUMBER_OFFSET=1000` so fresh workflow counters exceed the previous iOS build **198** (and Android code **63**). Marketing version **1.0.63**, bundle ID **com.alqari.quran**, and provisioning specifier **Mushaf AlQari AppStore** stay unchanged. Never lower/reset this offset or submit an old rerun: reruns reuse the original build number. The shared counter allows 199-9999 (Apple's first build-number component is four digits); revise the scheme before exhaustion.

---

## Step 9: Upload to App Store Connect

### Option A: Automated via CI (recommended)

Add an App Store Connect API key for automated uploads:

1. Go to [appstoreconnect.apple.com/access/integrations/api](https://appstoreconnect.apple.com/access/integrations/api)
2. Click **+** to generate a new key with **App Manager** role
3. Download the `.p8` key file and note the **Key ID** and **Issuer ID**
4. Add these GitHub secrets:

| Secret | Value |
|--------|-------|
| `ASC_API_KEY_ID` | API Key ID |
| `ASC_API_ISSUER_ID` | Issuer ID |
| `ASC_API_KEY_BASE64` | Base64-encoded `.p8` file |

An explicitly authorized manual release with `upload_to_store=true` uploads using `xcrun altool`. Future pushes of `v*` tags retain automatic signed release and App Store Connect upload behavior. Do not push a new tag or enable upload for migration verification.

### Option B: Manual upload via web

1. Download the `.ipa` artifact from the GitHub Actions workflow run
2. Go to [appstoreconnect.apple.com](https://appstoreconnect.apple.com)
3. Use **Transporter for Web** (if available) or ask someone with a Mac to upload via Transporter app

---

## Step 10: Submit for Review

1. Go to [appstoreconnect.apple.com](https://appstoreconnect.apple.com)
2. Create a new app:
   - **Name**: Mushaf Al-Qari
   - **Bundle ID**: `com.alqari.quran`
   - **SKU**: `mushaf-al-qari`
3. Fill in metadata from `app-store/apple/metadata.md`
4. Upload screenshots from `app-store/screenshots/`
5. Set **Privacy Policy URL**: `https://quran.alqari.no/privacy.html`
6. Set **Support URL**: `mailto:info@alqari.no`
7. Select the uploaded build
8. **Submit for Review**

---

## Secure Your Files

After adding secrets to GitHub, **securely store** these files and **delete local copies**:

- `ios_distribution.key` — your private key (most sensitive)
- `distribution.p12` — your signing certificate
- `*.mobileprovision` — your provisioning profile
- `*.p8` — App Store Connect API key

> ⚠️ Never commit these files to your repository.

---

## Project Structure

```
mushaf/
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

## Configuration

### `capacitor.config.ts`

- **App ID**: `com.alqari.quran`
- **App Name**: `Mushaf Al-Qari`
- **Web Dir**: `dist` (Vite build output)

### `Info.plist` — Background Audio

Background audio is enabled so Quran playback continues when the screen is locked:

```xml
<key>UIBackgroundModes</key>
<array>
    <string>audio</string>
</array>
```
