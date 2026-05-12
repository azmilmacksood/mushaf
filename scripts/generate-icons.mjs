import sharp from 'sharp';
import { writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = join(__dirname, '..', 'public');

const TEAL = '#0d9488';

function qafSvg(bgColor, size = 1024) {
  const fontSize = Math.round(size * 0.6);
  const yPos = Math.round(size * 0.68);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" fill="${bgColor}" rx="${Math.round(size * 0.18)}"/>
  <text x="${size / 2}" y="${yPos}" text-anchor="middle" font-family="'Noto Naskh Arabic', 'Arial', serif" font-size="${fontSize}" font-weight="700" fill="${TEAL}">ق</text>
</svg>`;
}

async function generate() {
  const size = 1024;

  await sharp(Buffer.from(qafSvg('#ffffff', size))).png().toFile(join(publicDir, 'apple-touch-icon.png'));
  console.log('Done: apple-touch-icon.png (light)');

  await sharp(Buffer.from(qafSvg('#000000', size))).png().toFile(join(publicDir, 'apple-touch-icon-dark.png'));
  console.log('Done: apple-touch-icon-dark.png (dark)');

  await sharp(Buffer.from(qafSvg('#ffffff', 512))).resize(192).png().toFile(join(publicDir, 'icon-192.png'));
  console.log('Done: icon-192.png');

  await sharp(Buffer.from(qafSvg('#ffffff', 512))).png().toFile(join(publicDir, 'icon-512.png'));
  console.log('Done: icon-512.png');

  const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">
  <text x="24" y="35" text-anchor="middle" font-family="'Noto Naskh Arabic', serif" font-size="32" font-weight="700" fill="${TEAL}">ق</text>
</svg>`;
  writeFileSync(join(publicDir, 'favicon.svg'), faviconSvg);
  console.log('Done: favicon.svg');

  writeFileSync(join(publicDir, 'icon-192.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192" width="192" height="192">
  <text x="96" y="130" text-anchor="middle" font-family="'Noto Naskh Arabic', serif" font-size="115" font-weight="700" fill="${TEAL}">ق</text>
</svg>`);

  writeFileSync(join(publicDir, 'icon-512.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <text x="256" y="348" text-anchor="middle" font-family="'Noto Naskh Arabic', serif" font-size="307" font-weight="700" fill="${TEAL}">ق</text>
</svg>`);
  console.log('Done: SVG icons');
}

generate().catch(console.error);
