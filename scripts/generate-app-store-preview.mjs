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

async function showCaption(page, message, duration = 2400) {
  await page.evaluate(({ message }) => {
    document.getElementById('app-preview-caption')?.remove();
    const isTablet = window.innerWidth >= 700;

    const caption = document.createElement('div');
    caption.id = 'app-preview-caption';
    Object.assign(caption.style, {
      position: 'fixed',
      left: '50%',
      width: 'calc(100% - 36px)',
      maxWidth: isTablet ? '600px' : '400px',
      top: isTablet ? '34px' : '28px',
      zIndex: '9999',
      padding: isTablet ? '21px 30px' : '18px 22px',
      border: '1px solid rgba(255,255,255,.2)',
      borderRadius: '20px',
      color: '#ffffff',
      background: 'linear-gradient(135deg, #059669, #047857)',
      boxShadow: '0 14px 34px rgba(6,78,59,.28), inset 0 1px 0 rgba(255,255,255,.2)',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      textAlign: 'center',
      opacity: '0',
      transform: 'translate(-50%, -9px) scale(.985)',
      transition: 'opacity 320ms ease, transform 320ms cubic-bezier(.2,.8,.2,1)',
      pointerEvents: 'none',
    });

    const heading = document.createElement('div');
    heading.textContent = message;
    Object.assign(heading.style, {
      fontSize: isTablet ? '30px' : '24px',
      lineHeight: '1.16',
      fontWeight: '780',
      letterSpacing: '-0.025em',
      textWrap: 'balance',
    });
    caption.appendChild(heading);

    document.body.appendChild(caption);
    requestAnimationFrame(() => {
      caption.style.opacity = '1';
      caption.style.transform = 'translate(-50%, 0) scale(1)';
    });
  }, { message });

  await page.waitForTimeout(duration);
  await page.evaluate(() => {
    const caption = document.getElementById('app-preview-caption');
    if (!caption) return;
    caption.style.opacity = '0';
    caption.style.transform = 'translate(-50%, -6px) scale(.99)';
  });
  await page.waitForTimeout(380);
}

async function showBrandCard(page, title, duration = 2400) {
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
      color: '#ecfdf5',
      background: 'radial-gradient(circle at 16% 18%, rgba(52,211,153,.34), transparent 34%), radial-gradient(circle at 86% 82%, rgba(110,231,183,.2), transparent 36%), linear-gradient(155deg, #022c22 0%, #065f46 54%, #047857 100%)',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      textAlign: 'center',
      opacity: '0',
      transition: 'opacity 420ms ease',
      pointerEvents: 'none',
    });

    const iconShell = document.createElement('div');
    Object.assign(iconShell.style, {
      width: isTablet ? '154px' : '124px',
      height: isTablet ? '154px' : '124px',
      display: 'grid',
      placeItems: 'center',
      padding: '10px',
      border: '1px solid rgba(255,255,255,.28)',
      borderRadius: isTablet ? '38px' : '31px',
      background: 'rgba(255,255,255,.12)',
      boxShadow: '0 20px 50px rgba(0,0,0,.2), inset 0 1px 0 rgba(255,255,255,.25)',
      backdropFilter: 'blur(18px)',
      WebkitBackdropFilter: 'blur(18px)',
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
  await page.evaluate(() => {
    const card = document.getElementById('app-preview-brand-card');
    if (card) card.style.opacity = '0';
  });
  await page.waitForTimeout(450);
  await page.evaluate(() => document.getElementById('app-preview-brand-card')?.remove());
}

async function recordPreview(browser, device) {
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
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('quranAppSettings', JSON.stringify({
      theme: 'light',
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
    localStorage.setItem('fabMode', 'play');
    localStorage.setItem(
      'quran-selected-resources',
      JSON.stringify(['translation:20', 'translation:85', 'tafsir:169', 'tafsir:14']),
    );
  });

  await page.goto(`http://127.0.0.1:${serverPort}/18/1`, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1200);
  const trimStartSeconds = Math.max(0, (Date.now() - recordingStartedAt) / 1000 - 0.2);

  await showBrandCard(page, 'The Quran, beautifully focused.', 2600);
  await page.waitForTimeout(800);

  await page.getByRole('button', { name: /Open Surah selection/ }).click();
  await page.waitForTimeout(500);
  await showCaption(page, 'Find any Surah or verse', 1700);
  await page.getByPlaceholder('Search Quran…').pressSequentially('Maryam', { delay: 90 });
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: /19\. Maryam/ }).first().click();
  await page.waitForTimeout(900);

  await showCaption(page, 'Move through the Quran naturally', 2000);

  await page.getByRole('button', { name: 'Open translation, tafsir, and AI study tools' })
    .evaluate((button) => button.click());
  await page.waitForTimeout(700);
  await showCaption(page, 'Translations and trusted tafsir', 2200);

  await page.getByRole('button', { name: /Ibn Kathir \(Abridged\), تفسير ابن كثير/ }).click();
  await page.waitForTimeout(700);
  await showCaption(page, 'Choose the resources you trust', 2000);

  await page.getByRole('button', { name: /AI/ }).click();
  await page.waitForTimeout(600);
  await showCaption(page, 'Ask with Quranic context', 2400);

  await showBrandCard(page, 'Read. Listen. Reflect.', 2200);
  const video = page.video();
  await context.close();
  if (!video) throw new Error('Playwright did not create an app preview recording.');

  const rawPath = path.join(deviceRawRoot, 'app-preview-01.webm');
  await video.saveAs(rawPath);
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

await rm(rawRoot, { recursive: true, force: true });
await mkdir(rawRoot, { recursive: true });

const server = await createServer({
  root,
  server: { host: '127.0.0.1', port: serverPort, strictPort: true },
  logLevel: 'error',
});
await server.listen();

const browser = await chromium.launch({ headless: true });
try {
  for (const device of selectedDevices) {
    const { rawPath, trimStartSeconds } = await recordPreview(browser, device);
    const outputPath = await convertToMov(rawPath, trimStartSeconds, device);
    console.log(`Created ${path.relative(root, outputPath)}`);
  }
} finally {
  await browser.close();
  await server.close();
  await rm(rawRoot, { recursive: true, force: true });
}
