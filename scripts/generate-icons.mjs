import sharp from 'sharp';
import { writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = join(__dirname, '..', 'public');

const TEAL = '#0d9488';

// Book SVG — filled with teal, spine line in contrasting color
function bookSvg(bgColor, spineColor, size = 1024) {
  const pad = size * 0.15;
  const bookL = pad;
  const bookR = size - pad;
  const cx = size / 2;
  const topY = size * 0.25;
  const botY = size * 0.78;
  const curveOff = size * 0.06;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" fill="${bgColor}" rx="${size * 0.18}"/>
  <path d="M${bookL} ${topY + curveOff} C${bookL} ${topY + curveOff} ${bookL + (cx - bookL) * 0.4} ${topY - curveOff} ${cx} ${topY + curveOff} C${cx + (bookR - cx) * 0.6} ${topY - curveOff} ${bookR} ${topY + curveOff} ${bookR} ${topY + curveOff} L${bookR} ${botY - curveOff} C${bookR} ${botY - curveOff} ${cx + (bookR - cx) * 0.6} ${botY + curveOff} ${cx} ${botY - curveOff} C${bookL + (cx - bookL) * 0.4} ${botY + curveOff} ${bookL} ${botY - curveOff} ${bookL} ${botY - curveOff} Z" fill="${TEAL}" stroke="${TEAL}" stroke-width="${size * 0.02}" stroke-linejoin="round"/>
  <line x1="${cx}" y1="${topY + curveOff}" x2="${cx}" y2="${botY - curveOff}" stroke="${spineColor}" stroke-width="${size * 0.018}" stroke-linecap="round"/>
</svg>`;
}

async function generate() {
  const size = 1024;

  // Light mode — white background, white spine
  const lightSvg = bookSvg('#ffffff', '#ffffff', size);
  await sharp(Buffer.from(lightSvg)).png().toFile(join(publicDir, 'apple-touch-icon.png'));
  console.log('Done: apple-touch-icon.png (light)');

  // Dark mode — black background, black spine
  const darkSvg = bookSvg('#000000', '#000000', size);
  await sharp(Buffer.from(darkSvg)).png().toFile(join(publicDir, 'apple-touch-icon-dark.png'));
  console.log('Done: apple-touch-icon-dark.png (dark)');

  // Favicon SVG (no rounded rect bg, just filled book)
  const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">
  <path d="M6 12 C6 12 14 8 24 12 C34 8 42 12 42 12 L42 38 C42 38 34 34 24 38 C14 34 6 38 6 38 Z" fill="${TEAL}" stroke="${TEAL}" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M24 12 L24 38" stroke="#ffffff" stroke-width="2"/>
</svg>`;
  writeFileSync(join(publicDir, 'favicon.svg'), faviconSvg);
  console.log('Done: favicon.svg (filled)');

  // PWA icons — filled book on white bg
  await sharp(Buffer.from(bookSvg('#ffffff', '#ffffff', 512))).resize(192).png().toFile(join(publicDir, 'icon-192.png'));
  console.log('Done: icon-192.png');

  await sharp(Buffer.from(bookSvg('#ffffff', '#ffffff', 512))).png().toFile(join(publicDir, 'icon-512.png'));
  console.log('Done: icon-512.png');

  // Update SVG icon files (filled book, no background)
  writeFileSync(join(publicDir, 'icon-192.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192" width="192" height="192">
  <path d="M24 48 C24 48 56 32 96 48 C136 32 168 48 168 48 L168 152 C168 152 136 136 96 152 C56 136 24 152 24 152 Z" fill="${TEAL}" stroke="${TEAL}" stroke-width="10" stroke-linejoin="round"/>
  <path d="M96 48 L96 152" stroke="#ffffff" stroke-width="8"/>
</svg>`);

  writeFileSync(join(publicDir, 'icon-512.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <path d="M64 128 C64 128 149 85 256 128 C363 85 448 128 448 128 L448 405 C448 405 363 362 256 405 C149 362 64 405 64 405 Z" fill="${TEAL}" stroke="${TEAL}" stroke-width="26" stroke-linejoin="round"/>
  <path d="M256 128 L256 405" stroke="#ffffff" stroke-width="22"/>
</svg>`);
  console.log('Done: SVG icons updated (filled)');
}

generate().catch(console.error);
