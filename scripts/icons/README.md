# Icon wordmarks

`wordmarks.json` holds the app mark as flattened SVG path data. Everything in
`public/`, `android/app/src/main/res/mipmap-*`, the Android splash screens and
the iOS app icon is generated from it by `scripts/generate-icons.mjs`:

```bash
node scripts/generate-icons.mjs
```

Run that after changing the mark, then commit the regenerated images.

## Why the outlines are baked

SVG icons never load webfonts. A live `<text>` element in an icon silently falls
back to a system serif, which is how an earlier version of these icons shipped
looking wrong. Shaping the Arabic once and storing the resulting outlines avoids
that, and keeps Python and HarfBuzz out of the normal build.

## Regenerating the JSON

Only needed if the words themselves change.

```bash
pip install uharfbuzz fonttools
# Scheherazade New Bold, SIL OFL 1.1:
# https://github.com/google/fonts/raw/main/ofl/scheherazadenew/ScheherazadeNew-Bold.ttf
python export.py          # writes wordmarks.json next to itself
```

The font is not vendored — only its licence, at
`licenses/ScheherazadeNew-OFL.txt`. `shape.py` expects `ScheherazadeNew-Bold.ttf`
in the working directory.

## What is in the file

| Key | Use |
|---|---|
| `mushaf` | مُصْحَف, the app mark, in pausal vocalisation |
| `mim` | م, the favicon monogram |
| `alquran` | الْقُرْآن, the previous mark |
| `qaf` | ق, the previous favicon monogram |

The two previous marks are kept deliberately. Shaping الْقُرْآن through this
pipeline reproduces the old icon's path data byte for byte, which is how the new
mark was confirmed to be built the same way as the one it replaces. That check
is worth being able to repeat.

## Sizing

Fill fractions live in `generate-icons.mjs`. They are not all the same number,
for two reasons.

مُصْحَف is long and flat (aspect 2.89) where الْقُرْآن was compact (1.46). Fitting
both to the same fraction of the frame would draw this word at roughly 80% of the
previous stroke weight and make it look thin next to its predecessor, so the
fractions are raised to compensate.

Platform safe zones then cap that. The Android adaptive foreground is limited by
the 66dp safe circle on the 108dp canvas, and the web maskable icon by the 80%
safe circle. Both are checked to sit inside their circle rather than assumed to.

A whole word is illegible below about 48px, so the favicon uses a single letter.
The isolated form of mīm is used rather than the initial form, which is bolder at
large sizes but collapses into a shapeless blob at 32px.
