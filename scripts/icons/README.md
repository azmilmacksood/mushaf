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
| `alquran` | الْقُرْآن, the app mark |
| `qaf` | ق, the favicon monogram |
| `mushaf` | مُصْحَف, an alternate wordmark |
| `mim` | م, the monogram that pairs with it |

The alternate mark is kept deliberately. Shaping either word through this
pipeline reproduces the corresponding shipped icon's path geometry exactly,
which is how a new mark is confirmed to be built the same way as the one it
would replace. That check is worth being able to repeat.

## Sizing

Fill fractions live in `generate-icons.mjs`. They are not all the same number,
for two reasons.

The fraction applies to the longest dimension of the glyph bounding box, so a
word's proportions decide how heavy it looks at a given fraction. الْقُرْآن is
compact (aspect 1.46) and the fractions are tuned for it. A long, flat word such
as مُصْحَف (aspect 2.89) needs them raised by roughly a fifth to hold the same
stroke weight; swapping `WORD` without also revisiting `FILL` will make the mark
look thin.

Platform safe zones then cap that. The Android adaptive foreground is limited by
the 66dp safe circle on the 108dp canvas, and the web maskable icon by the 80%
safe circle. Both are checked to sit inside their circle rather than assumed to.

A whole word is illegible below about 48px, so the favicon uses a single letter.
