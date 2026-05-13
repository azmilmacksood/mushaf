/**
 * App Store Screenshot Generator
 * 
 * Captures screenshots at iPhone 6.7" (1290×2796) resolution.
 * Run: node scripts/capture-screenshots.mjs <base-url>
 * 
 * Requires: npx playwright install chromium
 */
import { chromium } from 'playwright';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outputDir = path.join(__dirname, '..', 'app-store', 'screenshots');

const BASE_URL = process.argv[2] || 'http://localhost:4173';

// iPhone 16 Pro Max — 6.7" (required by App Store)
const VIEWPORT = { width: 430, height: 932 };
const DEVICE_SCALE = 3; // → 1290×2796 actual pixels

const SCREENS = [
  { name: '01-mushaf-page', desc: 'Main Mushaf reading view', actions: async (page) => {
    await page.waitForSelector('[class*="font-p"]', { timeout: 30000 });
    await page.waitForTimeout(1000);
  }},
  { name: '02-surah-list', desc: 'Surah navigation sidebar', actions: async (page) => {
    await page.waitForSelector('[class*="font-p"]', { timeout: 30000 });
    // Open sidebar
    const menuBtn = page.locator('button').filter({ hasText: /menu|☰/ }).first();
    if (await menuBtn.isVisible()) await menuBtn.click();
    else await page.locator('[aria-label*="menu"], [aria-label*="sidebar"], button:has(svg)').first().click();
    await page.waitForTimeout(500);
  }},
  { name: '03-translation', desc: 'Translation panel open', actions: async (page) => {
    await page.waitForSelector('[class*="font-p"]', { timeout: 30000 });
    // Click a verse to show translation
    const verse = page.locator('[class*="font-p"] span').first();
    if (await verse.isVisible()) await verse.click();
    await page.waitForTimeout(1000);
  }},
  { name: '04-dark-mode', desc: 'Dark mode Mushaf view', actions: async (page) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForSelector('[class*="font-p"]', { timeout: 30000 });
    await page.waitForTimeout(1000);
  }},
];

async function captureScreenshots() {
  const browser = await chromium.launch();
  
  for (const screen of SCREENS) {
    console.log(`📸 Capturing: ${screen.name} — ${screen.desc}`);
    const context = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: DEVICE_SCALE,
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    
    try {
      await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 60000 });
      await screen.actions(page);
      await page.screenshot({
        path: path.join(outputDir, `${screen.name}.png`),
        fullPage: false,
      });
      console.log(`  ✅ Saved ${screen.name}.png`);
    } catch (err) {
      console.error(`  ❌ Failed: ${err.message}`);
    }
    
    await context.close();
  }
  
  await browser.close();
  console.log(`\nDone! Screenshots saved to app-store/screenshots/`);
}

captureScreenshots().catch(console.error);
