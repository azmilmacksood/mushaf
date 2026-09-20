import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputPath = path.join(root, 'app-store', 'google-play', 'feature-graphic.png');
const iconPath = path.join(root, 'app-store', 'google-play', 'icon-512.png');
const serverPort = 4176;
const width = 1024;
const height = 500;

function roundedMask(maskWidth, maskHeight, radius) {
  return Buffer.from(`
    <svg width="${maskWidth}" height="${maskHeight}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${maskWidth}" height="${maskHeight}" rx="${radius}" fill="#fff"/>
    </svg>
  `);
}

async function captureMushaf(browser) {
  const context = await browser.newContext({
    viewport: { width: 412, height: 732 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    colorScheme: 'light',
    locale: 'en-US',
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('quranAppSettings', JSON.stringify({
      theme: 'light',
      viewMode: 'mushaf',
      reciterId: 5,
      reciterName: 'Sheikh Hani ar-Rifai',
      translationId: 20,
      aiTier: 'classic',
      swipeDirection: 'horizontal',
      reciteHideVerses: false,
      reciteHideVersesDefault: false,
      recitationAccuracy: 'intermediate',
      showDiagnostics: false,
      showWordTooltip: true,
      showAccuracyColors: false,
      verseRepeat: 1,
      versePause: 'none',
    }));
    localStorage.setItem('quran-onboarding-complete', '1');
  });

  try {
    await page.goto(`http://127.0.0.1:${serverPort}/18/1`, { waitUntil: 'networkidle' });
    await page.locator('.mushaf-qcf4-word').first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(600);
    return await page.screenshot({ fullPage: false, scale: 'device' });
  } finally {
    await context.close();
  }
}

async function makePhone(screenCapture) {
  const frameWidth = 380;
  const bezel = 12;
  const screenWidth = frameWidth - bezel * 2;
  const rawMetadata = await sharp(screenCapture).metadata();
  const screenHeight = Math.round(screenWidth * rawMetadata.height / rawMetadata.width);
  const frameHeight = screenHeight + bezel * 2;

  const screen = await sharp(screenCapture)
    .resize(screenWidth, screenHeight, { fit: 'cover', position: 'top' })
    .composite([{ input: roundedMask(screenWidth, screenHeight, 34), blend: 'dest-in' }])
    .png()
    .toBuffer();

  const frame = Buffer.from(`
    <svg width="${frameWidth}" height="${frameHeight}" xmlns="http://www.w3.org/2000/svg">
      <rect x="1" y="1" width="${frameWidth - 2}" height="${frameHeight - 2}" rx="44"
        fill="#070b09" stroke="#33443e" stroke-width="3"/>
      <circle cx="${frameWidth / 2}" cy="7" r="3" fill="#52635d"/>
    </svg>
  `);

  const phone = await sharp({
    create: {
      width: frameWidth,
      height: frameHeight,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([
      { input: frame, left: 0, top: 0 },
      { input: screen, left: bezel, top: bezel },
    ])
    .png()
    .toBuffer();
  return sharp(phone)
    .extract({ left: 0, top: 0, width: frameWidth, height: 480 })
    .png()
    .toBuffer();
}

function backgroundSvg() {
  return Buffer.from(`
    <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="background" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#022c22"/>
          <stop offset="58%" stop-color="#065f46"/>
          <stop offset="100%" stop-color="#059669"/>
        </linearGradient>
        <radialGradient id="glow">
          <stop offset="0%" stop-color="#34d399" stop-opacity=".30"/>
          <stop offset="100%" stop-color="#34d399" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#background)"/>
      <circle cx="180" cy="70" r="280" fill="url(#glow)"/>
      <circle cx="850" cy="470" r="330" fill="url(#glow)" opacity=".7"/>
      <path d="M0 440 C220 370 390 485 610 418 C770 370 890 365 1024 395 L1024 500 L0 500 Z"
        fill="#10b981" opacity=".16"/>

      <text x="76" y="224" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif"
        font-size="50" font-weight="800" letter-spacing="-1.8" fill="#ffffff">Mushaf Al-Qari</text>
      <text x="76" y="292" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif"
        font-size="35" font-weight="720" letter-spacing="-1" fill="#d1fae5">Authentic Madinah Mushaf</text>
      <text x="76" y="340" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif"
        font-size="23" font-weight="500" fill="#a7f3d0">Beautifully focused. Completely free.</text>

      <rect x="76" y="378" width="314" height="52" rx="26" fill="rgba(255,255,255,.12)"
        stroke="rgba(255,255,255,.2)"/>
      <circle cx="113" cy="404" r="4" fill="#6ee7b7"/>
      <circle cx="205" cy="404" r="4" fill="#6ee7b7"/>
      <circle cx="309" cy="404" r="4" fill="#6ee7b7"/>
      <text x="127" y="412" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif"
        font-size="18" font-weight="650" fill="#ecfdf5">Read</text>
      <text x="219" y="412" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif"
        font-size="18" font-weight="650" fill="#ecfdf5">Listen</text>
      <text x="323" y="412" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif"
        font-size="18" font-weight="650" fill="#ecfdf5">Reflect</text>

      <rect x="70" y="62" width="108" height="108" rx="28" fill="rgba(255,255,255,.12)"
        stroke="rgba(255,255,255,.24)"/>
    </svg>
  `);
}

await mkdir(path.dirname(outputPath), { recursive: true });
const server = await createServer({
  root,
  server: { host: '127.0.0.1', port: serverPort, strictPort: true },
  logLevel: 'error',
});
await server.listen();

const browser = await chromium.launch({ headless: true });
try {
  const screenCapture = await captureMushaf(browser);
  const phone = await makePhone(screenCapture);
  const phoneShadow = await sharp(phone)
    .ensureAlpha()
    .modulate({ brightness: 0 })
    .blur(18)
    .png()
    .toBuffer();
  const icon = await sharp(iconPath).resize(88, 88).png().toBuffer();

  await sharp(backgroundSvg())
    .composite([
      { input: phoneShadow, left: 644, top: 18 },
      { input: phone, left: 630, top: 4 },
      { input: icon, left: 80, top: 72 },
    ])
    .png({ compressionLevel: 9 })
    .toFile(outputPath);

  console.log(`Created ${path.relative(root, outputPath)} (${width}x${height})`);
} finally {
  await browser.close();
  await server.close();
}
