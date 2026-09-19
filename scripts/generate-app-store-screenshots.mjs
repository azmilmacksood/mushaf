import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputRoot = path.join(root, 'app-store', 'screenshots');
const rawRoot = path.join(outputRoot, '.raw');
const serverPort = 4174;

const devices = [
  {
    name: 'iphone',
    viewport: { width: 414, height: 896 },
    deviceScaleFactor: 3,
    output: { width: 1242, height: 2688 },
    frameRadius: 82,
    screenRadius: 66,
    bezel: 25,
  },
  {
    name: 'ipad',
    viewport: { width: 1024, height: 1366 },
    deviceScaleFactor: 2,
    output: { width: 2048, height: 2732 },
    frameRadius: 58,
    screenRadius: 38,
    bezel: 28,
  },
];

const captures = [
  {
    id: 'reader',
    path: '/18/1',
    theme: 'light',
    viewMode: 'mushaf',
  },
  {
    id: 'reader-dark',
    path: '/18/1',
    theme: 'dark',
    viewMode: 'mushaf',
  },
  {
    id: 'flowing',
    path: '/36/1',
    theme: 'light',
    viewMode: 'flowing',
  },
  {
    id: 'search',
    path: '/1/1',
    theme: 'light',
    viewMode: 'mushaf',
    action: async (page) => {
      await page.locator('button[data-corner-btn]').first().click();
      await page.getByPlaceholder('Search Quran…').fill('Maryam');
      await page.waitForTimeout(300);
    },
  },
  {
    id: 'resources',
    path: '/18/1',
    theme: 'light',
    viewMode: 'mushaf',
    resources: ['translation:20', 'translation:85', 'tafsir:169', 'tafsir:14'],
    action: async (page) => {
      await page.getByRole('button', { name: 'Open translation, tafsir, and AI study tools' })
        .evaluate((button) => button.click());
      await page.getByRole('button', { name: /Ibn Kathir \(Abridged\), تفسير ابن كثير/ }).click();
      await page.waitForTimeout(300);
    },
  },
  {
    id: 'ai',
    path: '/2/255',
    origin: 'https://quran.alqari.no',
    theme: 'dark',
    viewMode: 'mushaf',
    action: async (page) => {
      await page.getByRole('button', { name: 'Open translation, tafsir, and AI study tools' })
        .evaluate((button) => button.click());
      await page.getByRole('button', { name: /AI/ }).click();
      await page.getByRole('button', { name: /Explain the Arabic words/i }).click();
      await page.locator('.ai-response').waitFor({ timeout: 120_000 });
      await page.getByRole('button', { name: 'Increase AI font size' }).click();
      await page.waitForTimeout(500);
    },
  },
  {
    id: 'settings',
    path: '/1/1',
    theme: 'light',
    viewMode: 'mushaf',
    action: async (page) => {
      await page.locator('button[data-corner-btn]').first().click();
      await page.getByRole('button', { name: 'Settings' }).click();
      await page.getByRole('button', { name: 'Free Flowing' }).click();
      await page.waitForTimeout(300);
    },
  },
];

const layouts = [
  {
    file: '01-beautiful-mushaf.png',
    heading: 'A beautiful connection',
    pill: 'with the Qur’an',
    detail: 'Elegant reading in light and dark',
    style: 'tilted',
    sources: ['reader'],
    badges: ['114 Surahs', 'Offline ready'],
  },
  {
    file: '02-complete-mushaf.png',
    heading: 'The complete Mushaf',
    pill: 'in your pocket',
    detail: 'Mushaf pages and continuous reading',
    style: 'triple',
    sources: ['reader-dark', 'reader', 'flowing'],
  },
  {
    file: '03-translation-and-tafsir.png',
    heading: 'Read, translate',
    pill: '& explore tafsir',
    detail: 'Trusted resources beside every verse',
    style: 'feature',
    sources: ['resources', 'reader-dark'],
  },
  {
    file: '04-search-and-navigate.png',
    heading: 'Find every Surah',
    pill: 'and verse',
    detail: 'Fast navigation across the entire Qur’an',
    style: 'dual',
    sources: ['search', 'flowing'],
  },
  {
    file: '05-ai-study-companion.png',
    heading: 'Study deeper with',
    pill: 'AI guidance',
    detail: 'Ask questions grounded in the verse',
    style: 'single',
    sources: ['ai'],
  },
  {
    file: '06-personalized-reading.png',
    heading: 'Your reading,',
    pill: 'your way',
    detail: 'Reading mode, appearance, and reciter settings',
    style: 'feature',
    sources: ['settings', 'reader'],
  },
];

function escapeXml(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function backgroundSvg(device, layout) {
  const { width, height } = device.output;
  const headingSize = device.name === 'iphone' ? 58 : 76;
  const pillSize = device.name === 'iphone' ? 54 : 70;
  const detailSize = device.name === 'iphone' ? 29 : 36;
  const pillWidth = Math.min(width * 0.82, layout.pill.length * pillSize * 0.58 + 90);
  const pillX = (width - pillWidth) / 2;
  const badgeY = height - (device.name === 'iphone' ? 120 : 105);
  const badges = (layout.badges ?? []).map((badge, index) => {
    const x = width / 2 + (index - 0.5) * (device.name === 'iphone' ? 310 : 420);
    return `
      <circle cx="${x}" cy="${badgeY - 22}" r="${device.name === 'iphone' ? 38 : 44}" fill="#f7ecd6" stroke="#6b4939" stroke-width="3"/>
      <path d="M ${x - 18} ${badgeY - 22} l 12 12 l 25 -29" fill="none" stroke="#6b4939" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="${x}" y="${badgeY + 48}" text-anchor="middle" font-family="Arial, sans-serif" font-size="${device.name === 'iphone' ? 25 : 31}" font-weight="700" fill="#4a3428">${escapeXml(badge)}</text>
    `;
  }).join('');

  return Buffer.from(`
    <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="cream" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#fffaf1"/>
          <stop offset="100%" stop-color="#f7eddb"/>
        </linearGradient>
        <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#ead7aa"/>
          <stop offset="100%" stop-color="#d8bc7e"/>
        </linearGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#cream)"/>
      <path d="M 0 ${height * 0.76} Q ${width * 0.32} ${height * 0.68}, ${width * 0.58} ${height * 0.79} T ${width} ${height * 0.73} L ${width} ${height} L 0 ${height} Z" fill="#f0dfb9"/>
      <path d="M 0 ${height * 0.86} Q ${width * 0.34} ${height * 0.76}, ${width * 0.64} ${height * 0.88} T ${width} ${height * 0.82} L ${width} ${height} L 0 ${height} Z" fill="url(#gold)" opacity="0.72"/>
      <text x="${width / 2}" y="${device.name === 'iphone' ? 100 : 90}" text-anchor="middle"
        font-family="Arial, sans-serif" font-size="${device.name === 'iphone' ? 22 : 27}" font-weight="700"
        letter-spacing="5" fill="#9a7b55">MUSHAF AL-QARI</text>
      <text x="${width / 2}" y="${device.name === 'iphone' ? 175 : 185}" text-anchor="middle"
        font-family="Arial, sans-serif" font-size="${headingSize}" font-weight="700" fill="#4a3428">${escapeXml(layout.heading)}</text>
      <rect x="${pillX}" y="${device.name === 'iphone' ? 215 : 235}" width="${pillWidth}" height="${device.name === 'iphone' ? 78 : 94}" rx="18" fill="#684838"/>
      <text x="${width / 2}" y="${device.name === 'iphone' ? 271 : 303}" text-anchor="middle"
        font-family="Arial, sans-serif" font-size="${pillSize}" font-weight="700" fill="#fff8ea">${escapeXml(layout.pill)}</text>
      <text x="${width / 2}" y="${device.name === 'iphone' ? 355 : 385}" text-anchor="middle"
        font-family="Arial, sans-serif" font-size="${detailSize}" fill="#745d4f">${escapeXml(layout.detail)}</text>
      ${badges}
    </svg>
  `);
}

function roundedMask(width, height, radius) {
  return Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><rect width="${width}" height="${height}" rx="${radius}" fill="#fff"/></svg>`);
}

async function makeDevice(rawPath, device, targetWidth, angle = 0) {
  const screenWidth = targetWidth - device.bezel * 2;
  const rawMeta = await sharp(rawPath).metadata();
  const screenHeight = Math.round(screenWidth * rawMeta.height / rawMeta.width);
  const frameHeight = screenHeight + device.bezel * 2;
  const screen = await sharp(rawPath)
    .resize(screenWidth, screenHeight, { fit: 'cover', position: 'top' })
    .composite([{ input: roundedMask(screenWidth, screenHeight, device.screenRadius), blend: 'dest-in' }])
    .png()
    .toBuffer();

  const frame = Buffer.from(`
    <svg width="${targetWidth}" height="${frameHeight}" xmlns="http://www.w3.org/2000/svg">
      <rect x="1" y="1" width="${targetWidth - 2}" height="${frameHeight - 2}" rx="${device.frameRadius}" fill="#090909" stroke="#333" stroke-width="3"/>
      ${device.name === 'iphone'
        ? `<rect x="${targetWidth / 2 - targetWidth * 0.13}" y="${device.bezel + 10}" width="${targetWidth * 0.26}" height="${Math.max(28, targetWidth * 0.035)}" rx="${targetWidth * 0.02}" fill="#050505"/>`
        : `<circle cx="${targetWidth / 2}" cy="${device.bezel / 2}" r="${Math.max(4, targetWidth * 0.004)}" fill="#303030"/>`}
    </svg>
  `);

  let rendered = await sharp({
    create: { width: targetWidth, height: frameHeight, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  }).composite([
    { input: frame, left: 0, top: 0 },
    { input: screen, left: device.bezel, top: device.bezel },
  ]).png().toBuffer();

  if (angle !== 0) {
    rendered = await sharp(rendered)
      .rotate(angle, { background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
  }
  const metadata = await sharp(rendered).metadata();
  return { input: rendered, width: metadata.width, height: metadata.height };
}

async function deviceWithShadow(deviceImage) {
  const shadow = await sharp(deviceImage.input)
    .ensureAlpha()
    .modulate({ brightness: 0 })
    .blur(24)
    .png()
    .toBuffer();
  return { shadow, image: deviceImage.input };
}

async function buildLayers(device, layout, rawPaths) {
  const isPhone = device.name === 'iphone';
  const specs = {
    tilted: isPhone
      ? [{ width: 880, angle: -7, left: 185, top: 445 }]
      : [{ width: 1370, angle: -6, left: 340, top: 455 }],
    triple: isPhone
      ? [
          { width: 620, angle: -5, left: 40, top: 720 },
          { width: 700, angle: 0, left: 271, top: 455 },
          { width: 620, angle: 5, left: 585, top: 720 },
        ]
      : [
          { width: 1040, angle: -4, left: 70, top: 730 },
          { width: 1150, angle: 0, left: 449, top: 455 },
          { width: 1040, angle: 4, left: 938, top: 730 },
        ],
    dual: isPhone
      ? [
          { width: 710, angle: -4, left: 70, top: 590 },
          { width: 710, angle: 4, left: 465, top: 675 },
        ]
      : [
          { width: 1320, angle: -3, left: 80, top: 560 },
          { width: 1120, angle: 4, left: 850, top: 780 },
        ],
    feature: isPhone
      ? [
          { width: 880, angle: 0, left: 181, top: 455 },
          { width: 470, angle: 5, left: 710, top: 1080 },
        ]
      : [
          { width: 1540, angle: 0, left: 254, top: 455 },
          { width: 820, angle: 4, left: 1130, top: 1050 },
        ],
    single: isPhone
      ? [{ width: 940, angle: 0, left: 151, top: 430 }]
      : [{ width: 1580, angle: 0, left: 234, top: 435 }],
  }[layout.style];

  const layers = [];
  for (let index = 0; index < specs.length; index++) {
    const spec = specs[index];
    const source = rawPaths.get(layout.sources[Math.min(index, layout.sources.length - 1)]);
    const framed = await makeDevice(source, device, spec.width, spec.angle);
    const withShadow = await deviceWithShadow(framed);
    layers.push({ input: withShadow.shadow, left: spec.left + 18, top: spec.top + 28 });
    layers.push({ input: withShadow.image, left: spec.left, top: spec.top });
  }
  return layers;
}

async function capture(browser, device, scene) {
  const context = await browser.newContext({
    viewport: device.viewport,
    deviceScaleFactor: device.deviceScaleFactor,
    colorScheme: scene.theme === 'dark' ? 'dark' : 'light',
    locale: 'en-US',
  });
  const page = await context.newPage();
  await page.addInitScript(({ theme, viewMode, resources }) => {
    localStorage.clear();
    localStorage.setItem('quranAppSettings', JSON.stringify({
      theme,
      viewMode,
      reciterId: 5,
      reciterName: 'Sheikh Hani ar-Rifai',
      translationId: 20,
      aiTier: 'quick',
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
    localStorage.setItem('fabMode', 'play');
    if (resources) localStorage.setItem('quran-selected-resources', JSON.stringify(resources));
  }, { theme: scene.theme, viewMode: scene.viewMode, resources: scene.resources });

  const origin = scene.origin ?? `http://127.0.0.1:${serverPort}`;
  await page.goto(`${origin}${scene.path}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.body.innerText.trim().length > 20);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1800);
  if (scene.action) await scene.action(page);
  await page.waitForTimeout(500);

  const rawPath = path.join(rawRoot, `${device.name}-${scene.id}.png`);
  await page.screenshot({ path: rawPath, fullPage: false, scale: 'device' });
  await context.close();
  return rawPath;
}

await rm(rawRoot, { recursive: true, force: true });
await mkdir(rawRoot, { recursive: true });
for (const device of devices) {
  const deviceOutput = path.join(outputRoot, device.name);
  await rm(deviceOutput, { recursive: true, force: true });
  await mkdir(deviceOutput, { recursive: true });
}

const server = await createServer({
  root,
  server: { host: '127.0.0.1', port: serverPort, strictPort: true },
  logLevel: 'error',
});
await server.listen();

const browser = await chromium.launch({ headless: true });
try {
  for (const device of devices) {
    const rawPaths = new Map();
    for (const scene of captures) {
      rawPaths.set(scene.id, await capture(browser, device, scene));
      console.log(`Captured ${device.name}/${scene.id}`);
    }
    for (const layout of layouts) {
      const outputPath = path.join(outputRoot, device.name, layout.file);
      const layers = await buildLayers(device, layout, rawPaths);
      await sharp(backgroundSvg(device, layout))
        .composite(layers)
        .png({ compressionLevel: 9 })
        .toFile(outputPath);
      console.log(`Created ${path.relative(root, outputPath)}`);
    }
  }
} finally {
  await browser.close();
  await server.close();
  await rm(rawRoot, { recursive: true, force: true });
}
