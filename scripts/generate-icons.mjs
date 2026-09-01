/**
 * Regenerates every app icon from the baked wordmark outlines.
 *
 *   node scripts/generate-icons.mjs
 *
 * Covers the web/PWA icons in public/, the Android launcher icons in
 * android/app/src/main/res/mipmap-*, and the iOS app icon. Run it after
 * changing the mark, then commit the results.
 *
 * The outlines in scripts/icons/wordmarks.json were shaped once with HarfBuzz
 * from Scheherazade New Bold and flattened to SVG paths. SVG icons never load
 * webfonts, so a live <text> element would silently fall back to a system
 * serif; the paths have to be baked in. Shaping is not repeated at build time,
 * which keeps Python and HarfBuzz out of the toolchain. See scripts/icons/
 * README.md to regenerate the JSON itself.
 */
import sharp from 'sharp'
import { mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const marks = JSON.parse(readFileSync(join(root, 'scripts/icons/wordmarks.json'), 'utf8'))

const LIGHT = { top: '#10b981', bottom: '#065f46' }
const DARK = { top: '#059669', bottom: '#04372a' }
const RADIUS = 0.225

/**
 * The mark. WORD is the icon artwork; MONOGRAM is the favicon, because a whole
 * word is illegible in a 32px browser tab.
 */
const WORD = marks.alquran
const MONOGRAM = marks.qaf

/**
 * Fill fractions, tuned for al-Qurʾān's compact proportions (aspect 1.46).
 * A longer, flatter word would need these raised to hold the same stroke
 * weight, since the fraction applies to the longest bbox dimension.
 */
const FILL = {
  icon: 0.68, // web, iOS, and the legacy square launcher icon
  round: 0.615, // legacy round launcher icon, inset from the circle edge
  maskable: 0.55, // web maskable, inside the 80% safe circle
  adaptive: 0.523, // Android adaptive foreground, inset from the 66dp safe circle
  monogram: 0.62, // favicon
}

function placement(bbox, size, fill) {
  const [x0, y0, x1, y1] = bbox
  const width = x1 - x0
  const height = y1 - y0
  const scale = (fill * size) / Math.max(width, height)
  // Glyph space is y-up and SVG is y-down, so the vertical scale is negated.
  return {
    scale,
    tx: size / 2 - (x0 + width / 2) * scale,
    ty: size / 2 + (y0 + height / 2) * scale,
  }
}

function glyph(mark, size, fill, colour = '#ffffff') {
  const { scale, tx, ty } = placement(mark.bbox, size, fill)
  return (
    `<g fill="${colour}"><g transform="translate(${tx.toFixed(3)},${ty.toFixed(3)}) ` +
    `scale(${scale.toFixed(6)},${(-scale).toFixed(6)})"><path d="${mark.path}"/></g></g>`
  )
}

function plate(size, { fill, mark = WORD, gradient = LIGHT, shape = 'rounded' } = {}) {
  const background =
    shape === 'circle'
      ? `<circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="url(#g)"/>`
      : shape === 'square'
        ? `<rect width="${size}" height="${size}" fill="url(#g)"/>`
        : `<rect width="${size}" height="${size}" rx="${(size * RADIUS).toFixed(2)}" fill="url(#g)"/>`
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="${gradient.top}"/><stop offset="1" stop-color="${gradient.bottom}"/>` +
    `</linearGradient></defs>${background}${glyph(mark, size, fill)}</svg>`
  )
}

function foreground(size) {
  // Android composites this over its own gradient background layer, so the
  // plate is omitted and only the word is drawn.
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">` +
    `${glyph(WORD, size, FILL.adaptive)}</svg>`
  )
}

/**
 * Places the wordmark at a given centre and width, in banner coordinates.
 */
function wordmarkAt(cx, cy, drawnWidth) {
  const [x0, y0, x1, y1] = WORD.bbox
  const w = x1 - x0
  const h = y1 - y0
  const scale = drawnWidth / w
  const tx = cx - (x0 + w / 2) * scale
  const ty = cy + (y0 + h / 2) * scale
  return (
    `<g fill="#ffffff"><g transform="translate(${tx.toFixed(3)},${ty.toFixed(3)}) ` +
    `scale(${scale.toFixed(6)},${(-scale).toFixed(6)})"><path d="${WORD.path}"/></g></g>`
  )
}

/**
 * Social/marketing banner: wordmark over the app name and tagline.
 *
 * Latin text is drawn with <text> rather than baked outlines, unlike the
 * wordmark. That is safe here because the result is rasterised to PNG at
 * generation time and the PNG is what ships; nothing renders this SVG later.
 * Geometry matches the banner that was previously produced by hand, so the
 * artwork is unchanged but is now reproducible.
 */
function banner(width, height) {
  const cy = height * 0.3675
  const ruleY = Math.round(height * 0.717)
  const ruleHalf = width * 0.071
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="${LIGHT.top}"/><stop offset="1" stop-color="${LIGHT.bottom}"/>` +
    `</linearGradient></defs><rect width="${width}" height="${height}" fill="url(#g)"/>` +
    wordmarkAt(width / 2, cy, width * 0.466) +
    `<line x1="${(width / 2 - ruleHalf).toFixed(1)}" y1="${ruleY}" ` +
    `x2="${(width / 2 + ruleHalf).toFixed(1)}" y2="${ruleY}" stroke="#ffffff" ` +
    `stroke-width="2" opacity="0.35"/>` +
    `<text x="${width / 2}" y="${Math.round(height * 0.838)}" text-anchor="middle" ` +
    `font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="${Math.round(width * 0.0392)}" ` +
    `font-weight="700" letter-spacing="${(width * 0.005).toFixed(1)}" fill="#ffffff">MUSHAF AL-QARI</text>` +
    `<text x="${width / 2}" y="${Math.round(height * 0.933)}" text-anchor="middle" ` +
    `font-family="Georgia, Times New Roman, serif" font-size="${Math.round(width * 0.0217)}" ` +
    `fill="#ffffff" opacity="0.88">Read, listen &amp; learn the Quran</text></svg>`
  )
}

/**
 * Launch screen: the wordmark on white.
 *
 * These images replace the stock Capacitor logo that shipped in the template.
 * White matches the app's own background, so there is no colour flash when the
 * web view takes over. The mark is kept small relative to the canvas because
 * Android stretches this bitmap to fill the window, and a smaller mark makes
 * the distortion on unusual aspect ratios less visible.
 */
function splash(width, height) {
  const short = Math.min(width, height)
  const [x0, y0, x1, y1] = WORD.bbox
  const w = x1 - x0
  const h = y1 - y0
  const scale = (0.5 * short) / Math.max(w, h)
  const tx = width / 2 - (x0 + w / 2) * scale
  const ty = height / 2 + (y0 + h / 2) * scale
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">` +
    `<rect width="${width}" height="${height}" fill="#ffffff"/>` +
    `<g fill="${LIGHT.bottom}"><g transform="translate(${tx.toFixed(3)},${ty.toFixed(3)}) ` +
    `scale(${scale.toFixed(6)},${(-scale).toFixed(6)})"><path d="${WORD.path}"/></g></g></svg>`
  )
}

/**
 * Rasterise at 4x and downsample, so the hairline diacritics stay smooth
 * instead of breaking up at small sizes.
 */ async function png(svg, { width, height, opaque = false, palette = true }) {
  let pipeline = sharp(Buffer.from(svg), { density: 288 })
    .resize(width * 4, height * 4, { fit: 'fill' })
    .resize(width, height, { fit: 'fill', kernel: 'lanczos3' })
  // App Store icons are rejected if they carry an alpha channel.
  if (opaque) pipeline = pipeline.flatten({ background: LIGHT.bottom })
   // Large gradients band badly when quantised, so they stay truecolour.
   return pipeline.png(palette ? { palette: true, colours: 256 } : {}).toBuffer()
 }

function square(svg, size, options = {}) {
  return png(svg, { width: size, height: size, ...options })
}

function write(path, buffer) {
  const full = join(root, path)
  mkdirSync(dirname(full), { recursive: true })
  writeFileSync(full, buffer)
  const size = typeof buffer === 'string' ? Buffer.byteLength(buffer) : buffer.length
  console.log(`  ${path} (${(size / 1024).toFixed(1)} KiB)`)
}

const ANDROID_DENSITIES = [
  ['mdpi', 48, 108],
  ['hdpi', 72, 162],
  ['xhdpi', 96, 216],
  ['xxhdpi', 144, 324],
  ['xxxhdpi', 192, 432],
]

// Sizes are taken from the files already in the tree, so the resource layout is
// unchanged and only the artwork is replaced.
const ANDROID_SPLASHES = [
  ['drawable', 480, 320],
  ['drawable-land-mdpi', 480, 320],
  ['drawable-land-hdpi', 800, 480],
  ['drawable-land-xhdpi', 1280, 720],
  ['drawable-land-xxhdpi', 1600, 960],
  ['drawable-land-xxxhdpi', 1920, 1280],
  ['drawable-port-mdpi', 320, 480],
  ['drawable-port-hdpi', 480, 800],
  ['drawable-port-xhdpi', 720, 1280],
  ['drawable-port-xxhdpi', 960, 1600],
  ['drawable-port-xxxhdpi', 1280, 1920],
]

const IOS_SPLASHES = [
  'splash-2732x2732.png',
  'splash-2732x2732-1.png',
  'splash-2732x2732-2.png',
]

async function main() {
  console.log('web')
  write('public/favicon.svg', plate(64, { fill: FILL.monogram, mark: MONOGRAM }))
  for (const size of [192, 512]) {
    const svg = plate(size, { fill: FILL.icon })
    write(`public/icon-${size}.svg`, svg)
    write(`public/icon-${size}.png`, await square(svg, size))
  }
  write(
    'public/icon-maskable-512.png',
    await square(plate(512, { fill: FILL.maskable, shape: 'square' }), 512),
  )
  write('public/apple-touch-icon.png', await square(plate(180, { fill: FILL.icon }), 180))
  write(
    'public/apple-touch-icon-dark.png',
    await square(plate(180, { fill: FILL.icon, gradient: DARK }), 180),
  )
  write(
    'public/og-image.png',
    await png(banner(1200, 630), { width: 1200, height: 630, palette: false }),
  )

  console.log('android')
  for (const [density, legacy, adaptive] of ANDROID_DENSITIES) {
    const dir = `android/app/src/main/res/mipmap-${density}`
    write(`${dir}/ic_launcher.png`, await square(plate(legacy, { fill: FILL.icon }), legacy))
    write(
      `${dir}/ic_launcher_round.png`,
      await square(plate(legacy, { fill: FILL.round, shape: 'circle' }), legacy),
    )
    write(`${dir}/ic_launcher_foreground.png`, await square(foreground(adaptive), adaptive))
  }
  for (const [dir, width, height] of ANDROID_SPLASHES) {
    write(
      `android/app/src/main/res/${dir}/splash.png`,
      await png(splash(width, height), { width, height }),
    )
  }

  console.log('ios')
  write(
    'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png',
    await square(plate(1024, { fill: FILL.icon, shape: 'square' }), 1024, { opaque: true }),
  )
  const iosSplash = await square(splash(2732, 2732), 2732)
  for (const name of IOS_SPLASHES) {
    write(`ios/App/App/Assets.xcassets/Splash.imageset/${name}`, iosSplash)
  }

  // Store listing artwork. Neither store takes its listing icon from the
  // uploaded build, so these have to be re-uploaded by hand whenever the mark
  // changes, or the store keeps showing the old logo. See app-store/README.md.
  console.log('store listings')
  write(
    'app-store/google-play/icon-512.png',
    await square(plate(512, { fill: FILL.icon, shape: 'square' }), 512, { opaque: true }),
  )
  write(
    'app-store/google-play/feature-graphic.png',
    await png(banner(1024, 500), { width: 1024, height: 500, palette: false, opaque: true }),
  )
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
