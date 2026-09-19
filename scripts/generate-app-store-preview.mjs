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
const outputPath = path.join(previewRoot, 'iphone', 'app-preview-01.mov');
const serverPort = 4175;

async function showCaption(page, title, detail, duration = 2400, bottom = 42) {
  await page.evaluate(({ title, detail, bottom }) => {
    document.getElementById('app-preview-caption')?.remove();

    const caption = document.createElement('div');
    caption.id = 'app-preview-caption';
    Object.assign(caption.style, {
      position: 'fixed',
      left: '18px',
      right: '18px',
      bottom: `${bottom}px`,
      zIndex: '9999',
      display: 'grid',
      gridTemplateColumns: '4px 1fr',
      columnGap: '12px',
      padding: '12px 14px',
      border: '1px solid rgba(5,150,105,.18)',
      borderRadius: '16px',
      color: '#064e3b',
      background: 'linear-gradient(135deg, rgba(255,255,255,.96), rgba(236,253,245,.92))',
      boxShadow: '0 12px 32px rgba(6,78,59,.16), inset 0 1px 0 rgba(255,255,255,.8)',
      backdropFilter: 'blur(20px) saturate(1.2)',
      WebkitBackdropFilter: 'blur(20px) saturate(1.2)',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      opacity: '0',
      transform: 'translateY(9px) scale(.985)',
      transition: 'opacity 320ms ease, transform 320ms cubic-bezier(.2,.8,.2,1)',
      pointerEvents: 'none',
    });

    const accent = document.createElement('div');
    Object.assign(accent.style, {
      width: '4px',
      height: '100%',
      minHeight: '42px',
      borderRadius: '999px',
      background: 'linear-gradient(180deg, #10b981, #047857)',
    });
    caption.appendChild(accent);

    const copy = document.createElement('div');
    const eyebrow = document.createElement('div');
    eyebrow.textContent = 'MUSHAF AL-QARI';
    Object.assign(eyebrow.style, {
      marginBottom: '3px',
      color: '#059669',
      fontSize: '8px',
      lineHeight: '1',
      fontWeight: '800',
      letterSpacing: '.18em',
    });
    copy.appendChild(eyebrow);

    const heading = document.createElement('div');
    heading.textContent = title;
    Object.assign(heading.style, {
      fontSize: '17px',
      lineHeight: '1.18',
      fontWeight: '760',
      letterSpacing: '-0.015em',
    });
    copy.appendChild(heading);

    if (detail) {
      const supporting = document.createElement('div');
      supporting.textContent = detail;
      Object.assign(supporting.style, {
        marginTop: '4px',
        color: '#286b59',
        fontSize: '11.5px',
        lineHeight: '1.3',
        fontWeight: '500',
      });
      copy.appendChild(supporting);
    }

    caption.appendChild(copy);
    document.body.appendChild(caption);
    requestAnimationFrame(() => {
      caption.style.opacity = '1';
      caption.style.transform = 'translateY(0) scale(1)';
    });
  }, { title, detail, bottom });

  await page.waitForTimeout(duration);
  await page.evaluate(() => {
    const caption = document.getElementById('app-preview-caption');
    if (!caption) return;
    caption.style.opacity = '0';
    caption.style.transform = 'translateY(6px) scale(.99)';
  });
  await page.waitForTimeout(380);
}

async function showBrandCard(page, { title, detail, closing = false }, duration = 2400) {
  await page.evaluate(({ title, detail, closing }) => {
    document.getElementById('app-preview-brand-card')?.remove();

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
      width: '82px',
      height: '82px',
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
      width: '66px',
      height: '66px',
      borderRadius: '17px',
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
      maxWidth: '360px',
      marginTop: '14px',
      fontSize: closing ? '34px' : '32px',
      lineHeight: '1.08',
      fontWeight: '780',
      letterSpacing: '-.035em',
      textWrap: 'balance',
    });
    card.appendChild(heading);

    const supporting = document.createElement('div');
    supporting.textContent = detail;
    Object.assign(supporting.style, {
      maxWidth: '330px',
      marginTop: '14px',
      color: '#d1fae5',
      fontSize: '15px',
      lineHeight: '1.45',
      fontWeight: '480',
      textWrap: 'balance',
    });
    card.appendChild(supporting);

    const footer = document.createElement('div');
    footer.textContent = closing ? 'COMPLETELY FREE' : 'READ  •  LISTEN  •  REFLECT';
    Object.assign(footer.style, {
      position: 'absolute',
      bottom: '54px',
      color: '#a7f3d0',
      fontSize: '9px',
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

async function recordPreview(browser) {
  const recordingStartedAt = Date.now();
  const context = await browser.newContext({
    viewport: { width: 443, height: 960 },
    screen: { width: 443, height: 960 },
    deviceScaleFactor: 1,
    hasTouch: true,
    isMobile: true,
    colorScheme: 'light',
    locale: 'en-US',
    recordVideo: {
      dir: rawRoot,
      size: { width: 443, height: 960 },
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
  await showCaption(page, 'Ask with Quranic context', 'Thoughtful prompts for deeper study and reflection.', 2400, 166);

  await showBrandCard(page, {
    title: 'Read. Listen. Reflect.',
    detail: 'No ads. No pop-ups. No subscriptions. No paywalls.',
    closing: true,
  }, 2200);
  const video = page.video();
  await context.close();
  if (!video) throw new Error('Playwright did not create an app preview recording.');

  const rawPath = path.join(rawRoot, 'app-preview-01.webm');
  await video.saveAs(rawPath);
  return { rawPath, trimStartSeconds };
}

async function convertToMov(rawPath, trimStartSeconds) {
  await mkdir(path.dirname(outputPath), { recursive: true });
  await execFileAsync('ffmpeg', [
    '-y',
    '-ss', trimStartSeconds.toFixed(3),
    '-i', rawPath,
    '-f', 'lavfi',
    '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000',
    '-shortest',
    '-t', '30',
    '-vf', 'scale=886:1920:flags=lanczos,setsar=1,fps=30,format=yuv420p',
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
  const { rawPath, trimStartSeconds } = await recordPreview(browser);
  await convertToMov(rawPath, trimStartSeconds);
  console.log(`Created ${path.relative(root, outputPath)}`);
} finally {
  await browser.close();
  await server.close();
  await rm(rawRoot, { recursive: true, force: true });
}
