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

async function showCaption(page, title, detail, duration = 2800) {
  await page.evaluate(({ title, detail }) => {
    document.getElementById('app-preview-caption')?.remove();

    const caption = document.createElement('div');
    caption.id = 'app-preview-caption';
    Object.assign(caption.style, {
      position: 'fixed',
      left: '20px',
      right: '20px',
      bottom: '76px',
      zIndex: '9999',
      padding: '14px 18px',
      borderRadius: '18px',
      color: '#ffffff',
      background: 'linear-gradient(135deg, rgba(4,120,87,.97), rgba(5,150,105,.97))',
      boxShadow: '0 14px 35px rgba(6,78,59,.28)',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      textAlign: 'center',
      opacity: '0',
      transform: 'translateY(12px)',
      transition: 'opacity 280ms ease, transform 280ms ease',
      pointerEvents: 'none',
    });

    const heading = document.createElement('div');
    heading.textContent = title;
    Object.assign(heading.style, {
      fontSize: '21px',
      lineHeight: '1.2',
      fontWeight: '750',
      letterSpacing: '-0.01em',
    });
    caption.appendChild(heading);

    if (detail) {
      const supporting = document.createElement('div');
      supporting.textContent = detail;
      Object.assign(supporting.style, {
        marginTop: '5px',
        fontSize: '13px',
        lineHeight: '1.35',
        fontWeight: '500',
        opacity: '.9',
      });
      caption.appendChild(supporting);
    }

    document.body.appendChild(caption);
    requestAnimationFrame(() => {
      caption.style.opacity = '1';
      caption.style.transform = 'translateY(0)';
    });
  }, { title, detail });

  await page.waitForTimeout(duration);
  await page.evaluate(() => {
    const caption = document.getElementById('app-preview-caption');
    if (!caption) return;
    caption.style.opacity = '0';
    caption.style.transform = 'translateY(8px)';
  });
  await page.waitForTimeout(350);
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

  await showCaption(
    page,
    'Authentic Madinah Mushaf',
    'Beautiful reading, without ads, subscriptions, or paywalls.',
    3200,
  );

  await page.getByRole('button', { name: /Open Surah selection/ }).click();
  await page.waitForTimeout(500);
  await showCaption(page, 'Find any Surah or verse', 'Fast search and simple navigation.', 2200);
  await page.getByPlaceholder('Search Quran…').pressSequentially('Maryam', { delay: 90 });
  await page.waitForTimeout(1400);
  await page.getByRole('button', { name: /19\. Maryam/ }).first().click();
  await page.waitForTimeout(1200);

  await showCaption(page, 'Move through the Quran naturally', 'Navigate by Surah or Juz in a single touch.', 2600);

  await page.getByRole('button', { name: 'Open translation, tafsir, and AI study tools' })
    .evaluate((button) => button.click());
  await page.waitForTimeout(700);
  await showCaption(page, 'Translations and trusted tafsir', 'Study every verse with carefully selected resources.', 3000);

  await page.getByRole('button', { name: /Ibn Kathir \(Abridged\), تفسير ابن كثير/ }).click();
  await page.waitForTimeout(700);
  await showCaption(page, 'Choose the resources you trust', 'Translations and commentary in multiple languages.', 2800);

  await page.getByRole('button', { name: /AI/ }).click();
  await page.waitForTimeout(600);
  await showCaption(page, 'Ask with Quranic context', 'Thoughtful prompts for deeper study and reflection.', 3200);

  await page.waitForTimeout(500);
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
