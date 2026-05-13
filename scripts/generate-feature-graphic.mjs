/**
 * Generate Google Play Feature Graphic (1024×500)
 * Run: node scripts/generate-feature-graphic.mjs
 */
import sharp from 'sharp';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outputDir = path.join(__dirname, '..', 'app-store');

const WIDTH = 1024;
const HEIGHT = 500;

const svg = `<svg width="${WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1c1917"/>
      <stop offset="100%" stop-color="#292524"/>
    </linearGradient>
  </defs>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#bg)"/>
  <!-- Subtle decorative border -->
  <rect x="16" y="16" width="${WIDTH - 32}" height="${HEIGHT - 32}" rx="12" fill="none" stroke="#78716c" stroke-width="1" opacity="0.3"/>
  <!-- Qaf calligraphy -->
  <text x="300" y="310" font-family="serif" font-size="220" fill="#d6d3d1" text-anchor="middle" opacity="0.9">ق</text>
  <!-- App name -->
  <text x="640" y="220" font-family="sans-serif" font-size="52" fill="#fafaf9" text-anchor="middle" font-weight="bold">Mushaf Al-Qari</text>
  <!-- Tagline -->
  <text x="640" y="280" font-family="sans-serif" font-size="22" fill="#a8a29e" text-anchor="middle">The authentic Mushaf experience</text>
  <!-- Subtitle -->
  <text x="640" y="330" font-family="sans-serif" font-size="18" fill="#78716c" text-anchor="middle">Read · Listen · Reflect</text>
</svg>`;

async function generate() {
  await sharp(Buffer.from(svg))
    .png()
    .toFile(path.join(outputDir, 'feature-graphic.png'));
  console.log('✅ Generated feature-graphic.png (1024×500)');
}

generate().catch(console.error);
