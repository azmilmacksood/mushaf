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

async function showCaption(page, title, detail, duration = 2400) {
  await page.evaluate(({ title, detail }) => {
    document.getElementById('app-preview-caption')?.remove();
    const isTablet = window.innerWidth >= 700;

    const caption = document.createElement('div');
    caption.id = 'app-preview-caption';
    Object.assign(caption.style, {
      position: 'fixed',
      left: '50%',
      width: 'calc(100% - 36px)',
      maxWidth: isTablet ? '560px' : '390px',
      top: isTablet ? '34px' : '28px',
      zIndex: '9999',
      padding: isTablet ? '15px 22px 16px' : '13px 18px 14px',
      border: '1px solid rgba(5,150,105,.18)',
      borderRadius: '18px',
      color: '#064e3b',
      background: 'linear-gradient(135deg, rgba(255,255,255,.96), rgba(236,253,245,.92))',
      boxShadow: '0 12px 32px rgba(6,78,59,.16), inset 0 1px 0 rgba(255,255,255,.8)',
      backdropFilter: 'blur(20px) saturate(1.2)',
      WebkitBackdropFilter: 'blur(20px) saturate(1.2)',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      textAlign: 'center',
      opacity: '0',
      transform: 'translate(-50%, -9px) scale(.985)',
      transition: 'opacity 320ms ease, transform 320ms cubic-bezier(.2,.8,.2,1)',
      pointerEvents: 'none',
    });

    const accent = document.createElement('div');
    Object.assign(accent.style, {
      width: isTablet ? '46px' : '38px',
      height: '3px',
      margin: '0 auto 8px',
      borderRadius: '999px',
      background: 'linear-gradient(90deg, #10b981, #047857)',
    });
    caption.appendChild(accent);

    const eyebrow = document.createElement('div');
    eyebrow.textContent = 'MUSHAF AL-QARI';
    Object.assign(eyebrow.style, {
      marginBottom: '4px',
      color: '#059669',
      fontSize: isTablet ? '10px' : '9px',
      lineHeight: '1',
      fontWeight: '800',
      letterSpacing: '.2em',
    });
    caption.appendChild(eyebrow);

    const heading = document.createElement('div');
    heading.textContent = title;
    Object.assign(heading.style, {
      fontSize: isTablet ? '23px' : '19px',
      lineHeight: '1.18',
      fontWeight: '760',
      letterSpacing: '-0.015em',
    });
    caption.appendChild(heading);

    if (detail) {
      const supporting = document.createElement('div');
      supporting.textContent = detail;
      Object.assign(supporting.style, {
        marginTop: '4px',
        color: '#286b59',
        fontSize: isTablet ? '15px' : '13px',
        lineHeight: '1.35',
        fontWeight: '500',
      });
      caption.appendChild(supporting);
    }

    document.body.appendChild(caption);
    requestAnimationFrame(() => {
      caption.style.opacity = '1';
      caption.style.transform = 'translate(-50%, 0) scale(1)';
    });
  }, { title, detail });

  await page.waitForTimeout(duration);
  await page.evaluate(() => {
    const caption = document.getElementById('app-preview-caption');
    if (!caption) return;
    caption.style.opacity = '0';
    caption.style.transform = 'translate(-50%, -6px) scale(.99)';
  });
  await page.waitForTimeout(380);
}

async function showBrandCard(page, { title, detail, closing = false }, duration = 2400) {
  await page.evaluate(({ title, detail, closing }) => {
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
      padding: '36px',
      color: '#ecfdf5',
      background: 'radial-gradient(circle at 16% 18%, rgba(52,211,153,.34), transparent 34%), radial-gradient(circle at 86% 82%, rgba(110,231,183,.2), transparent 36%), linear-gradient(155deg, #022c22 0%, #065f46 54%, #047857 100%)',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      textAlign: 'center',
      opacity: '0',
      transition: 'opacity 420ms ease',
      pointerEvents: 'none',
    });

    const ring = document.createElement('div');
    Object.assign(ring.style, {
      position: 'absolute',
      width: '390px',
      height: '390px',
      border: '1px solid rgba(167,243,208,.16)',
      borderRadius: '50%',
      transform: 'translate(150px, -300px)',
    });
    card.appendChild(ring);

    const iconShell = document.createElement('div');
    Object.assign(iconShell.style, {
      width: isTablet ? '102px' : '82px',
      height: isTablet ? '102px' : '82px',
      display: 'grid',
      placeItems: 'center',
      padding: '8px',
      border: '1px solid rgba(255,255,255,.28)',
      borderRadius: '24px',
      background: 'rgba(255,255,255,.12)',
      boxShadow: '0 20px 50px rgba(0,0,0,.2), inset 0 1px 0 rgba(255,255,255,.25)',
      backdropFilter: 'blur(18px)',
      WebkitBackdropFilter: 'blur(18px)',
    });
    const icon = document.createElement('img');
    icon.src = '/icon-512.png';
    icon.alt = '';
    Object.assign(icon.style, {
      width: isTablet ? '82px' : '66px',
      height: isTablet ? '82px' : '66px',
      borderRadius: isTablet ? '21px' : '17px',
    });
    iconShell.appendChild(icon);
    card.appendChild(iconShell);

    const brand = document.createElement('div');
    brand.textContent = 'MUSHAF AL-QARI';
    Object.assign(brand.style, {
      marginTop: '24px',
      color: '#a7f3d0',
      fontSize: '10px',
      lineHeight: '1',
      fontWeight: '800',
      letterSpacing: '.28em',
    });
    card.appendChild(brand);

    const heading = document.createElement('div');
    heading.textContent = title;
    Object.assign(heading.style, {
      maxWidth: isTablet ? '560px' : '360px',
      marginTop: '14px',
      fontSize: isTablet ? (closing ? '46px' : '43px') : (closing ? '34px' : '32px'),
      lineHeight: '1.08',
      fontWeight: '780',
      letterSpacing: '-.035em',
      textWrap: 'balance',
    });
    card.appendChild(heading);

    const supporting = document.createElement('div');
    supporting.textContent = detail;
    Object.assign(supporting.style, {
      maxWidth: isTablet ? '520px' : '330px',
      marginTop: '14px',
      color: '#d1fae5',
      fontSize: isTablet ? '19px' : '15px',
      lineHeight: '1.45',
      fontWeight: '480',
      textWrap: 'balance',
    });
    card.appendChild(supporting);

    const footer = document.createElement('div');
    footer.textContent = closing ? 'COMPLETELY FREE' : 'READ  •  LISTEN  •  REFLECT';
    Object.assign(footer.style, {
      position: 'absolute',
      bottom: isTablet ? '66px' : '54px',
      color: '#a7f3d0',
      fontSize: isTablet ? '11px' : '9px',
      lineHeight: '1',
      fontWeight: '750',
      letterSpacing: '.2em',
    });
    card.appendChild(footer);

    document.body.appendChild(card);
    requestAnimationFrame(() => {
      card.style.opacity = '1';
    });
  }, { title, detail, closing });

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

  await showBrandCard(page, {
    title: 'The Quran, beautifully focused.',
    detail: 'An authentic Madinah Mushaf with powerful tools for reading, listening, and reflection.',
  }, 2600);
  await page.waitForTimeout(800);

  await page.getByRole('button', { name: /Open Surah selection/ }).click();
  await page.waitForTimeout(500);
  await showCaption(page, 'Find any Surah or verse', 'Fast search and simple navigation.', 1700);
  await page.getByPlaceholder('Search Quran…').pressSequentially('Maryam', { delay: 90 });
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: /19\. Maryam/ }).first().click();
  await page.waitForTimeout(900);

  await showCaption(page, 'Move through the Quran naturally', 'Navigate by Surah or Juz in a single touch.', 2000);

  await page.getByRole('button', { name: 'Open translation, tafsir, and AI study tools' })
    .evaluate((button) => button.click());
  await page.waitForTimeout(700);
  await showCaption(page, 'Translations and trusted tafsir', 'Study every verse with carefully selected resources.', 2200);

  await page.getByRole('button', { name: /Ibn Kathir \(Abridged\), تفسير ابن كثير/ }).click();
  await page.waitForTimeout(700);
  await showCaption(page, 'Choose the resources you trust', 'Translations and commentary in multiple languages.', 2000);

  await page.getByRole('button', { name: /AI/ }).click();
  await page.waitForTimeout(600);
  await showCaption(page, 'Ask with Quranic context', 'Thoughtful prompts for deeper study and reflection.', 2400);

  await showBrandCard(page, {
    title: 'Read. Listen. Reflect.',
    detail: 'No ads. No pop-ups. No subscriptions. No paywalls.',
    closing: true,
  }, 2200);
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
