import { execFile } from 'node:child_process';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const previewRoot = path.join(root, 'app-store', 'previews');
const rawRoot = path.join(previewRoot, '.raw');
const serverPort = 4175;
const aiQuestion = 'What do scholars say in tafsir about this verse?';
const devices = [
  {
    name: 'iphone',
    viewport: { width: 443, height: 960 },
    output: { width: 886, height: 1920 },
  },
  {
    name: 'ipad',
    viewport: { width: 768, height: 1024 },
    output: { width: 1200, height: 1600 },
  },
];

const deviceArgument = process.argv.find((argument) => argument.startsWith('--device='));
const requestedDevice = deviceArgument?.slice('--device='.length);
const selectedDevices = requestedDevice
  ? devices.filter((device) => device.name === requestedDevice)
  : devices;
if (selectedDevices.length === 0) {
  throw new Error(`Unknown preview device: ${requestedDevice}`);
}

async function showBrandCard(page, title, duration = 2400, persist = false) {
  await page.evaluate(({ title }) => {
    document.getElementById('app-preview-brand-card')?.remove();
    const isTablet = window.innerWidth >= 700;

    const card = document.createElement('div');
    card.id = 'app-preview-brand-card';
    Object.assign(card.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '10000',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      gap: isTablet ? '34px' : '28px',
      padding: '42px',
      color: '#064e3b',
      background: 'radial-gradient(circle at 16% 18%, rgba(167,243,208,.58), transparent 34%), radial-gradient(circle at 86% 72%, rgba(167,243,208,.42), transparent 36%), linear-gradient(180deg, #f0fdf7 0%, #d9f5e7 100%)',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      textAlign: 'center',
      opacity: '0',
      transition: 'opacity 420ms ease',
      pointerEvents: 'none',
    });

    const wave = document.createElement('div');
    Object.assign(wave.style, {
      position: 'absolute',
      left: '-10%',
      right: '-10%',
      bottom: '-13%',
      height: '38%',
      borderRadius: '52% 48% 0 0 / 38% 42% 0 0',
      background: 'linear-gradient(135deg, #a7dfc4 0%, #54ba91 100%)',
      opacity: '.78',
      transform: 'rotate(-2deg)',
    });
    card.appendChild(wave);

    const iconShell = document.createElement('div');
    Object.assign(iconShell.style, {
      position: 'relative',
      zIndex: '1',
      width: isTablet ? '128px' : '102px',
      height: isTablet ? '128px' : '102px',
      display: 'grid',
      placeItems: 'center',
      borderRadius: isTablet ? '30px' : '24px',
      overflow: 'hidden',
    });
    const icon = document.createElement('img');
    icon.src = '/icon-512.png';
    icon.alt = '';
    Object.assign(icon.style, {
      width: isTablet ? '128px' : '102px',
      height: isTablet ? '128px' : '102px',
      borderRadius: isTablet ? '30px' : '24px',
    });
    iconShell.appendChild(icon);
    card.appendChild(iconShell);

    const heading = document.createElement('div');
    heading.textContent = title;
    Object.assign(heading.style, {
      position: 'relative',
      zIndex: '1',
      maxWidth: isTablet ? '660px' : '380px',
      fontSize: isTablet ? '58px' : '43px',
      lineHeight: '1.05',
      fontWeight: '800',
      letterSpacing: '-.04em',
      textWrap: 'balance',
    });
    card.appendChild(heading);

    document.body.appendChild(card);
    requestAnimationFrame(() => {
      card.style.opacity = '1';
    });
  }, { title });

  await page.waitForTimeout(duration);
  if (persist) return;
  await page.evaluate(() => {
    const card = document.getElementById('app-preview-brand-card');
    if (card) card.style.opacity = '0';
  });
  await page.waitForTimeout(450);
  await page.evaluate(() => document.getElementById('app-preview-brand-card')?.remove());
}

async function installPreviewState(page, cachedAiResponse, aiTier = 'classic') {
  await page.addInitScript(({ aiQuestion, cachedAiResponse, aiTier }) => {
    localStorage.clear();
    localStorage.setItem('quranAppSettings', JSON.stringify({
      theme: 'light',
      viewMode: 'mushaf',
      reciterId: 6,
      reciterName: 'Sheikh Mahmoud Khalil al-Husary',
      translationId: 20,
      aiTier,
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
    localStorage.setItem(
      'quran-selected-resources',
      JSON.stringify(['translation:20', 'translation:85', 'tafsir:169', 'tafsir:14']),
    );
    localStorage.setItem('quran-ai-font-scale', '1.3');

    if (cachedAiResponse) {
      const nativeSetInterval = window.setInterval.bind(window);
      window.setInterval = (handler, timeout, ...args) => (
        nativeSetInterval(handler, timeout === 15 ? 1 : timeout, ...args)
      );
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
    }
  }, { aiQuestion, cachedAiResponse, aiTier });
}

async function fetchClassicTafsirResponse(browser) {
  const context = await browser.newContext({
    viewport: devices[0].viewport,
    colorScheme: 'light',
    locale: 'en-US',
  });
  const page = await context.newPage();
  await installPreviewState(page, undefined, 'scholar');

  try {
    await page.goto('https://quran.alqari.no/2/255', { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.getByRole('button', { name: 'Open translation, tafsir, and AI study tools' })
      .evaluate((button) => button.click());
    await page.getByRole('button', { name: /AI$/ }).click();
    await page.getByRole('button', { name: aiQuestion }).click();
    await page.getByTitle('Copy').waitFor({ timeout: 120_000 });

    const result = await page.evaluate(() => {
      let cachedResponse = null;
      for (let index = 0; index < localStorage.length; index++) {
        const key = localStorage.key(index);
        if (key?.startsWith('ai_cache_')) {
          cachedResponse = JSON.parse(localStorage.getItem(key));
          break;
        }
      }
      const responses = document.querySelectorAll('.ai-response');
      return {
        cachedResponse,
        displayedResponse: responses.item(responses.length - 1)?.textContent?.trim() ?? '',
      };
    });
    if (!result.cachedResponse?.answer) {
      throw new Error(`The app did not cache the classical tafsir response: ${result.displayedResponse}`);
    }
    console.log(`Fetched the App Preview AI response through the app (${result.cachedResponse.answer.length} characters).`);
    return result.cachedResponse;
  } finally {
    await context.close();
  }
}

async function recordPreview(browser, device, cachedAiResponse) {
  const recordingStartedAt = Date.now();
  const deviceRawRoot = path.join(rawRoot, device.name);
  await mkdir(deviceRawRoot, { recursive: true });
  const context = await browser.newContext({
    viewport: device.viewport,
    screen: device.viewport,
    deviceScaleFactor: 1,
    hasTouch: true,
    isMobile: true,
    colorScheme: 'light',
    locale: 'en-US',
    recordVideo: {
      dir: deviceRawRoot,
      size: device.viewport,
    },
  });

  const page = await context.newPage();
  await installPreviewState(page, cachedAiResponse);

  await page.goto(`http://127.0.0.1:${serverPort}/18/1`, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1200);
  const trimStartSeconds = Math.max(0, (Date.now() - recordingStartedAt) / 1000 - 0.2);

  await showBrandCard(page, 'Mushaf Al-Qari', 2600);
  await page.waitForTimeout(1200);

  await page.getByRole('button', { name: /Open Surah selection/ }).click();
  await page.waitForTimeout(900);
  await page.getByPlaceholder('Search Quran…').pressSequentially('Maryam', { delay: 90 });
  await page.waitForTimeout(1100);
  await page.getByRole('button', { name: /19\. Maryam/ }).first().click();
  await page.waitForTimeout(2000);

  await page.getByRole('button', { name: 'Open translation, tafsir, and AI study tools' })
    .evaluate((button) => button.click());
  await page.waitForTimeout(1300);
  await page.getByRole('button', { name: 'Choose translations and tafsir' }).click();
  await page.waitForTimeout(2200);
  await page.getByRole('button', { name: 'Close reader menu' }).last().click();
  await page.waitForTimeout(500);

  await page.evaluate(() => {
    window.history.pushState({}, '', '/2/255');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await page.getByText('Page 42', { exact: true }).waitFor();
  await page.waitForTimeout(1800);
  await page.getByRole('button', { name: 'Open translation, tafsir, and AI study tools' })
    .evaluate((button) => button.click());
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: /AI$/ }).click();
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: aiQuestion }).click();
  await page.waitForFunction(
    () => (document.querySelector('.ai-response')?.textContent?.length ?? 0) >= 900,
    undefined,
    { timeout: 30_000 },
  );
  await page.waitForTimeout(2600);

  await showBrandCard(page, 'Mushaf Al-Qari', 2600, true);
  const video = page.video();
  await context.close();
  if (!video) throw new Error('Playwright did not create an app preview recording.');

  const rawPath = await video.path();
  return { rawPath, trimStartSeconds };
}

async function convertToMov(rawPath, trimStartSeconds, device) {
  const outputPath = path.join(previewRoot, device.name, 'app-preview-01.mov');
  await mkdir(path.dirname(outputPath), { recursive: true });
  await execFileAsync('ffmpeg', [
    '-y',
    '-ss', trimStartSeconds.toFixed(3),
    '-i', rawPath,
    '-f', 'lavfi',
    '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000',
    '-shortest',
    '-t', '30',
    '-vf', `scale=${device.output.width}:${device.output.height}:flags=lanczos,setsar=1,fps=30,format=yuv420p`,
    '-c:v', 'libx264',
    '-profile:v', 'high',
    '-level:v', '4.0',
    '-preset', 'slow',
    '-crf', '18',
    '-c:a', 'aac',
    '-b:a', '128k',
    '-movflags', '+faststart',
    outputPath,
  ]);
  return outputPath;
}

await rm(rawRoot, { recursive: true, force: true, maxRetries: 6, retryDelay: 500 });
await mkdir(rawRoot, { recursive: true });

const server = await createServer({
  root,
  server: { host: '127.0.0.1', port: serverPort, strictPort: true },
  logLevel: 'error',
});
await server.listen();

const browser = await chromium.launch({ headless: true });
try {
  const cachedAiResponse = await fetchClassicTafsirResponse(browser);
  for (const device of selectedDevices) {
    const { rawPath, trimStartSeconds } = await recordPreview(browser, device, cachedAiResponse);
    const outputPath = await convertToMov(rawPath, trimStartSeconds, device);
    console.log(`Created ${path.relative(root, outputPath)}`);
  }
} finally {
  await browser.close();
  await server.close();
  await rm(rawRoot, { recursive: true, force: true, maxRetries: 6, retryDelay: 500 });
}
