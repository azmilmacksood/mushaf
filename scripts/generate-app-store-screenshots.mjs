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
const aiQuestion = 'What do scholars say in tafsir about this verse?';

const devices = [
  {
    name: 'iphone',
    form: 'phone',
    cutout: 'island',
    viewport: { width: 414, height: 896 },
    deviceScaleFactor: 3,
    output: { width: 1242, height: 2688 },
    frameRadius: 82,
    screenRadius: 66,
    bezel: 25,
  },
  {
    name: 'ipad',
    form: 'tablet',
    cutout: 'camera',
    viewport: { width: 1024, height: 1366 },
    deviceScaleFactor: 2,
    output: { width: 2048, height: 2732 },
    frameRadius: 58,
    screenRadius: 38,
    bezel: 28,
  },
  {
    name: 'android-phone',
    form: 'phone',
    cutout: 'camera',
    viewport: { width: 412, height: 732 },
    deviceScaleFactor: 3,
    output: { width: 1080, height: 1920 },
    frameRadius: 72,
    screenRadius: 56,
    bezel: 23,
  },
  {
    name: 'android-tablet',
    form: 'tablet',
    cutout: 'camera',
    viewport: { width: 800, height: 1280 },
    deviceScaleFactor: 2,
    output: { width: 1600, height: 2560 },
    frameRadius: 52,
    screenRadius: 34,
    bezel: 26,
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
    id: 'reader-alt',
    path: '/55/1',
    theme: 'light',
    viewMode: 'mushaf',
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
      await page.locator('.resource-selector-scroll').evaluate((menu) => {
        const { top } = menu.getBoundingClientRect();
        menu.style.maxHeight = 'none';
        menu.style.height = `${window.innerHeight - top + 48}px`;
      });
      await page.waitForTimeout(300);
    },
  },
  {
    id: 'ai',
    path: '/2/255',
    theme: 'dark',
    viewMode: 'mushaf',
    aiTier: 'classic',
    action: async (page) => {
      await page.getByRole('button', { name: 'Open translation, tafsir, and AI study tools' })
        .evaluate((button) => button.click());
      await page.getByRole('button', { name: /AI$/ }).click();
      await page.getByRole('button', { name: aiQuestion }).click();
      await page.waitForFunction(
        () => (document.querySelector('.ai-response')?.textContent?.length ?? 0) >= 900,
        undefined,
        { timeout: 30_000 },
      );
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
      await page.waitForTimeout(300);
    },
  },
];

const layouts = [
  {
    file: '01-beautiful-mushaf.png',
    headingLines: ['Authentic Madinah', 'Mushaf'],
    pill: 'Beautiful. Focused. Free.',
    style: 'tilted',
    sources: ['reader'],
  },
  {
    file: '02-complete-mushaf.png',
    headingLines: ['Beautiful in', 'every mode'],
    pill: 'Light or dark',
    style: 'triple',
    sources: ['reader-dark', 'reader', 'reader-alt'],
  },
  {
    file: '03-translation-and-tafsir.png',
    headingLines: ['Understand', 'every verse'],
    pill: 'Translation & tafsir',
    style: 'feature',
    sources: ['resources', 'reader-dark'],
  },
  {
    file: '04-search-and-navigate.png',
    headingLines: ['Find any Surah', 'or verse'],
    pill: 'Search in seconds',
    style: 'dual',
    sources: ['search', 'reader-alt'],
  },
  {
    file: '05-ai-study-companion.png',
    headingLines: ['Ask. Learn.', 'Reflect.'],
    pill: 'Quran-guided AI',
    style: 'single',
    sources: ['ai'],
  },
  {
    file: '06-personalized-reading.png',
    headingLines: ['Make reading', 'your own'],
    pill: 'Thoughtful settings',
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

function backgroundSvg(device, layout, contentOffset) {
  const { width, height } = device.output;
  const isPhone = device.form === 'phone';
  const headingSize = isPhone ? 84 : 112;
  const pillSize = isPhone ? 64 : 82;
  const pillWidth = Math.min(width * 0.82, layout.pill.length * pillSize * 0.58 + 90);
  const pillX = (width - pillWidth) / 2;
  return Buffer.from(`
    <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="emeraldBackground" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#f0fdf7"/>
          <stop offset="100%" stop-color="#d9f5e7"/>
        </linearGradient>
        <linearGradient id="emeraldWave" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#a7dfc4"/>
          <stop offset="100%" stop-color="#54ba91"/>
        </linearGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#emeraldBackground)"/>
      <path d="M 0 ${height * 0.76} Q ${width * 0.32} ${height * 0.68}, ${width * 0.58} ${height * 0.79} T ${width} ${height * 0.73} L ${width} ${height} L 0 ${height} Z" fill="#c7ead8"/>
      <path d="M 0 ${height * 0.86} Q ${width * 0.34} ${height * 0.76}, ${width * 0.64} ${height * 0.88} T ${width} ${height * 0.82} L ${width} ${height} L 0 ${height} Z" fill="url(#emeraldWave)" opacity="0.78"/>
      <text x="${width / 2}" y="${(isPhone ? 112 : 98) + contentOffset}" text-anchor="middle" dominant-baseline="middle"
        font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif" font-size="${headingSize}" font-weight="780" fill="#064e3b">${escapeXml(layout.headingLines[0])}</text>
      <text x="${width / 2}" y="${(isPhone ? 202 : 218) + contentOffset}" text-anchor="middle" dominant-baseline="middle"
        font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif" font-size="${headingSize}" font-weight="780" fill="#064e3b">${escapeXml(layout.headingLines[1])}</text>
      <rect x="${pillX}" y="${(isPhone ? 268 : 280) + contentOffset}" width="${pillWidth}" height="${isPhone ? 92 : 116}" rx="20" fill="#047857"/>
      <text x="${width / 2}" y="${(isPhone ? 314 : 338) + contentOffset}" text-anchor="middle" dominant-baseline="middle"
        font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif" font-size="${pillSize}" font-weight="750" fill="#ecfdf5">${escapeXml(layout.pill)}</text>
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
      ${device.cutout === 'island'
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

async function buildLayers(device, layout, rawPaths, contentOffsetOverride) {
  const isPhone = device.form === 'phone';
  const referenceWidth = isPhone ? 1242 : 2048;
  const referenceHeight = isPhone ? 2688 : 2732;
  const widthScale = device.output.width / referenceWidth;
  const heightScale = device.output.height / referenceHeight;
  const baseSpecs = {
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
  const specs = baseSpecs.map((spec) => ({
    ...spec,
    width: Math.round(spec.width * widthScale),
    left: Math.round(spec.left * widthScale),
    top: Math.round(spec.top * heightScale),
  }));

  const renderedDevices = [];
  for (let index = 0; index < specs.length; index++) {
    const spec = specs[index];
    const source = rawPaths.get(layout.sources[Math.min(index, layout.sources.length - 1)]);
    const framed = await makeDevice(source, device, spec.width, spec.angle);
    const withShadow = await deviceWithShadow(framed);
    renderedDevices.push({ spec, framed, withShadow });
  }

  const textTop = isPhone ? 70 : 42;
  const textBottom = isPhone ? 360 : 396;
  const contentBottom = Math.max(
    textBottom,
    ...renderedDevices.map(({ spec, framed }) => spec.top + 28 + framed.height),
  );
  const centeredOffset = Math.round(
    (device.output.height - (contentBottom - textTop)) / 2 - textTop,
  );
  const contentOffset = contentOffsetOverride ?? centeredOffset;
  const topMargin = textTop + contentOffset;
  const bottomMargin = device.output.height - (contentBottom + contentOffset);
  if (contentOffsetOverride === undefined && Math.abs(topMargin - bottomMargin) > 1) {
    throw new Error(`${device.name}/${layout.file} is not vertically centered`);
  }

  const layers = [];
  for (const { spec, withShadow } of renderedDevices) {
    layers.push({
      input: withShadow.shadow,
      left: spec.left + 18,
      top: spec.top + 28 + contentOffset,
    });
    layers.push({
      input: withShadow.image,
      left: spec.left,
      top: spec.top + contentOffset,
    });
  }
  return { layers, contentOffset, topMargin, bottomMargin };
}

async function capture(browser, device, scene, cachedAiResponse) {
  const context = await browser.newContext({
    viewport: device.viewport,
    deviceScaleFactor: device.deviceScaleFactor,
    colorScheme: scene.theme === 'dark' ? 'dark' : 'light',
    locale: 'en-US',
  });
  const page = await context.newPage();
  await page.addInitScript(({ theme, viewMode, resources, aiTier, cachedAiResponse, aiQuestion, sceneId }) => {
    localStorage.clear();
    localStorage.setItem('quranAppSettings', JSON.stringify({
      theme,
      viewMode,
      reciterId: 5,
      reciterName: 'Sheikh Hani ar-Rifai',
      translationId: 20,
      aiTier: aiTier ?? 'quick',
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
    localStorage.setItem('fabMode', 'play');
    if (resources) localStorage.setItem('quran-selected-resources', JSON.stringify(resources));
    if (sceneId === 'ai' && cachedAiResponse) {
      const cacheInput = `${aiQuestion.toLowerCase().trim()}|2:255|scholar`;
      let hash = 0;
      for (let index = 0; index < cacheInput.length; index++) {
        hash = ((hash << 5) - hash) + cacheInput.charCodeAt(index);
        hash |= 0;
      }
      localStorage.setItem(`ai_cache_${Math.abs(hash).toString(36)}`, JSON.stringify({
        ...cachedAiResponse,
        timestamp: Date.now(),
      }));
      const nativeSetInterval = window.setInterval.bind(window);
      window.setInterval = (handler, timeout, ...args) => (
        nativeSetInterval(handler, timeout === 15 ? 1 : timeout, ...args)
      );
    }
  }, {
    theme: scene.theme,
    viewMode: scene.viewMode,
    resources: scene.resources,
    aiTier: scene.aiTier,
    cachedAiResponse,
    aiQuestion,
    sceneId: scene.id,
  });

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

async function fetchClassicTafsirResponse(browser) {
  const context = await browser.newContext({
    viewport: devices[0].viewport,
    colorScheme: 'dark',
    locale: 'en-US',
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('quranAppSettings', JSON.stringify({
      theme: 'dark',
      viewMode: 'mushaf',
      reciterId: 5,
      reciterName: 'Sheikh Hani ar-Rifai',
      translationId: 20,
      aiTier: 'scholar',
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
    await page.goto('https://quran.alqari.no/2/255', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Open translation, tafsir, and AI study tools' })
      .evaluate((button) => button.click());
    await page.getByRole('button', { name: /AI$/ }).click();
    await page.getByRole('button', { name: aiQuestion }).click();
    await page.getByTitle('Copy').waitFor({ timeout: 120_000 });

    const result = await page.evaluate(() => {
      for (let index = 0; index < localStorage.length; index++) {
        const key = localStorage.key(index);
        if (key?.startsWith('ai_cache_')) return JSON.parse(localStorage.getItem(key));
      }
      return null;
    });
    if (!result?.answer) throw new Error('The app did not cache the screenshot AI response.');
    console.log(`Fetched the screenshot AI response through the app (${result.answer.length} characters).`);
    return result;
  } finally {
    await context.close();
  }
}

const onlyArgument = process.argv.find((argument) => argument.startsWith('--only='));
const requestedFile = onlyArgument?.slice('--only='.length);
const selectedLayouts = requestedFile
  ? layouts.filter((layout) => layout.file === requestedFile)
  : layouts;
if (selectedLayouts.length === 0) {
  throw new Error(`Unknown screenshot layout: ${requestedFile}`);
}
const requiredSources = new Set(selectedLayouts.flatMap((layout) => layout.sources));

await rm(rawRoot, { recursive: true, force: true });
await mkdir(rawRoot, { recursive: true });
for (const device of devices) {
  const deviceOutput = path.join(outputRoot, device.name);
  if (!requestedFile) await rm(deviceOutput, { recursive: true, force: true });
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
  const cachedAiResponse = requiredSources.has('ai')
    ? await fetchClassicTafsirResponse(browser)
    : undefined;
  for (const device of devices) {
    const rawPaths = new Map();
    const deviceSources = new Set(requiredSources);
    deviceSources.add(layouts[0].sources[0]);
    for (const scene of captures.filter((capture) => deviceSources.has(capture.id))) {
      rawPaths.set(scene.id, await capture(browser, device, scene, cachedAiResponse));
      console.log(`Captured ${device.name}/${scene.id}`);
    }
    const templateResult = await buildLayers(device, layouts[0], rawPaths);
    for (const layout of selectedLayouts) {
      const outputPath = path.join(outputRoot, device.name, layout.file);
      const { layers, contentOffset, topMargin, bottomMargin } = layout === layouts[0]
        ? templateResult
        : await buildLayers(device, layout, rawPaths, templateResult.contentOffset);
      await sharp(backgroundSvg(device, layout, contentOffset))
        .composite(layers)
        .png({ compressionLevel: 9 })
        .toFile(outputPath);
      console.log(
        `Created ${path.relative(root, outputPath)} (${topMargin}px headline top, ${bottomMargin}px bottom)`,
      );
    }
  }
} finally {
  await browser.close();
  await server.close();
  await rm(rawRoot, { recursive: true, force: true });
}
