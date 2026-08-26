# Third-party asset licenses

## Scheherazade New (SIL Open Font License 1.1)

The app icon and social image render the word **الْقُرْآن** ("al-Qurʾān", pausal form)
using outlines extracted from **Scheherazade New Bold** by SIL International.

- License: [`ScheherazadeNew-OFL.txt`](./ScheherazadeNew-OFL.txt)
- Source: https://github.com/google/fonts/tree/main/ofl/scheherazadenew

The font itself is **not** redistributed by this app. Only static glyph outlines are
embedded in the icon artwork, which the OFL permits (the outlines are not distributed
as a font, and the reserved font name is not used).

Affected files:

- `public/favicon.svg`
- `public/icon-192.svg`, `public/icon-512.svg`
- `public/icon-192.png`, `public/icon-512.png`, `public/icon-maskable-512.png`
- `public/apple-touch-icon.png`, `public/apple-touch-icon-dark.png`
- `public/og-image.png`
- `ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png`
- `ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732*.png`
- `android/app/src/main/res/mipmap-*/ic_launcher*.png`

## KFGQPC QCF4 (Mushaf rendering only)

The QCF4 fonts in `public/fonts/qcf4/` are used solely to render Quranic text within
the app, which is their intended purpose. They are **not** used in any branding,
icon, or trademark asset.
