import { test, expect } from '@playwright/test';

// Wait for the Mushaf page to render (QCF4 font glyphs appear)
async function waitForMushaf(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    localStorage.setItem('quran-onboarding-complete', '1');
  });
  await page.goto('/');
  await page.waitForSelector('.mushaf-qcf4-word', { timeout: 15000 });
}

// ---------------------------------------------------------------------------
// All viewports — Mushaf always renders
// ---------------------------------------------------------------------------

test.describe('Mushaf viewer', () => {
  test('renders QCF4 glyphs', async ({ page }) => {
    await waitForMushaf(page);
    const words = page.locator('.mushaf-qcf4-word');
    await expect(words.first()).toBeVisible();
    expect(await words.count()).toBeGreaterThan(0);
  });

  test('surah and juz labels are visible', async ({ page }) => {
    await waitForMushaf(page);
    await expect(page.locator('[data-corner-btn]').first()).toBeVisible();
    await expect(page.locator('[data-corner-btn]').last()).toBeVisible();
  });
});

// ---------------------------------------------------------------------------
// Mobile (390px) — drawers, no nav zones, no persistent panels
// ---------------------------------------------------------------------------

test.describe('Mobile layout', () => {
  test.beforeEach(({ page }, testInfo) => {
    void page;
    test.skip(testInfo.project.name !== 'mobile', 'mobile only');
  });

  test('navigation zones are hidden', async ({ page }) => {
    await waitForMushaf(page);
    await expect(page.locator('[data-nav-zone="next"]')).toBeHidden();
    await expect(page.locator('[data-nav-zone="prev"]')).toBeHidden();
  });

  test('sidebar is off-screen when closed', async ({ page }) => {
    await waitForMushaf(page);
    const sidebar = page.locator('aside').first();
    await expect(sidebar).not.toBeInViewport();
  });

  test('right panel resize handle is hidden', async ({ page }) => {
    await waitForMushaf(page);
    await expect(page.locator('[class*="cursor-col-resize"]')).toBeHidden();
  });

  test('reader menu close button appears when the menu opens', async ({ page }) => {
    await waitForMushaf(page);
    // Tap mushaf to activate labels, then tap the Surah label.
    await page.locator('.mushaf-qcf4-line').first().click();
    await page.waitForTimeout(300);
    await page.locator('[data-corner-btn]').first().click();
    await page.waitForTimeout(400);
    const closeBtn = page.getByRole('button', { name: 'Close reader menu' }).last();
    await expect(closeBtn).toBeVisible();
  });
});

// ---------------------------------------------------------------------------
// Desktop-limited (1024px) — nav zones visible, sidebar still drawer
// ---------------------------------------------------------------------------

test.describe('Desktop-limited layout', () => {
  test.beforeEach(({ page }, testInfo) => {
    void page;
    test.skip(testInfo.project.name !== 'desktop-limited', 'desktop-limited only');
  });

  test('navigation zones are visible', async ({ page }) => {
    await waitForMushaf(page);
    await expect(page.locator('[data-nav-zone="next"]')).toBeVisible();
  });

  test('sidebar is off-screen when closed (below xl)', async ({ page }) => {
    await waitForMushaf(page);
    const sidebar = page.locator('aside').first();
    await expect(sidebar).not.toBeInViewport();
  });

  test('right panel resize handle is hidden (below xl)', async ({ page }) => {
    await waitForMushaf(page);
    await expect(page.locator('[class*="cursor-col-resize"]')).toBeHidden();
  });
});

// ---------------------------------------------------------------------------
// Desktop (1440px) — full layout with persistent sidebar and right panel
// ---------------------------------------------------------------------------

test.describe('Desktop layout', () => {
  test.beforeEach(({ page }, testInfo) => {
    void page;
    test.skip(testInfo.project.name !== 'desktop', 'desktop only');
  });

  test('navigation zones are visible', async ({ page }) => {
    await waitForMushaf(page);
    await expect(page.locator('[data-nav-zone="next"]')).toBeVisible();
  });

  test('sidebar is persistent and visible', async ({ page }) => {
    await waitForMushaf(page);
    const sidebar = page.locator('aside').first();
    await expect(sidebar).toBeVisible();
  });

  test('sidebar close button is hidden', async ({ page }) => {
    await waitForMushaf(page);
    const closeBtn = page.locator('aside button[aria-label="Close"]');
    await expect(closeBtn).toBeHidden();
  });

  test('right panel resize handle is visible', async ({ page }) => {
    await waitForMushaf(page);
    await expect(page.locator('[class*="cursor-col-resize"]')).toBeVisible();
  });

  test('right panel fullscreen toggle is visible', async ({ page }) => {
    await waitForMushaf(page);
    const fullscreenBtn = page.locator('button[class*="hidden xl\\:block"]');
    await expect(fullscreenBtn).toBeVisible();
  });
});
