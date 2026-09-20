import { expect, test, type Page } from '@playwright/test';

async function seedReturningUser(page: Page, settings: Record<string, unknown> = {}) {
  await page.addInitScript(({ storedSettings }) => {
    localStorage.setItem('quran-onboarding-complete', '1');
    localStorage.setItem('quran-layout-welcome-v2-complete', '1');
    if (localStorage.getItem('quranAppSettings') === null) {
      localStorage.setItem('quranAppSettings', JSON.stringify(storedSettings));
    }
  }, { storedSettings: settings });
}

async function waitForMushaf(page: Page) {
  await page.goto('/2/255');
  await page.waitForSelector('.mushaf-qcf4-word', { timeout: 15_000 });
}

async function openStudy(page: Page) {
  await page.getByRole('button', { name: 'Open translation, tafsir, and AI study tools' })
    .evaluate((button) => button.click());
}

test.describe('unified reader experience', () => {
  test.beforeEach(({ page }, testInfo) => {
    page.setDefaultTimeout(30_000);
    test.skip(testInfo.project.name !== 'mobile', 'mobile only');
  });

  test('captures a first-time reader view preference', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'Mushaf Al-Qari' })).toBeVisible();
    await expect(page.getByText('Choose how you would like to read')).toBeVisible();
    await expect(page.getByText('Better suited to smaller screens')).toBeVisible();
    await expect(page.locator('[data-first-run-onboarding] img[src="/icon-192.png"]')).toBeVisible();
    await page.getByRole('button', { name: /Free-flowing large text/ })
      .evaluate((button) => (button as HTMLElement).click());

    await expect(page.locator('[data-first-run-onboarding]')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('quran-onboarding-complete'))).toBe('1');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('quran-layout-welcome-v2-complete'))).toBe('1');
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('quranAppSettings') ?? '{}').viewMode)).toBe('flowing');
    await expect(page.locator('[data-navigation-label-highlighted="true"]')).toHaveCount(2);
  });

  test('shows the layout welcome once after updating an existing installation', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('quran-onboarding-complete', '1');
      localStorage.setItem('quranAppSettings', JSON.stringify({ viewMode: 'flowing' }));
    });

    await page.goto('/');
    await expect(page.getByText('Choose how you would like to read')).toBeVisible();
    await page.getByRole('button', { name: /Mushaf view/ }).click();

    await expect(page.locator('[data-first-run-onboarding]')).toHaveCount(0);
    await expect.poll(() => page.evaluate(
      () => localStorage.getItem('quran-layout-welcome-v2-complete'),
    )).toBe('1');
    await expect.poll(() => page.evaluate(
      () => JSON.parse(localStorage.getItem('quranAppSettings') ?? '{}').viewMode,
    )).toBe('mushaf');

    await page.reload();
    await expect(page.locator('[data-first-run-onboarding]')).toHaveCount(0);
  });

  test('opens one menu focused from Surah, Juz, and Study entry points', async ({ page }) => {
    await seedReturningUser(page);
    await waitForMushaf(page);

    const cornerButtons = page.locator('[data-corner-btn]');
    await cornerButtons.first().evaluate((button) => (button as HTMLElement).click());
    await expect(page.locator('[data-unified-menu]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Surah', exact: true })).toHaveClass(/bg-white/);
    await expect(page.locator('[data-navigation-sidebar]')).toHaveCSS('padding-top', '0px');
    await expect(page.locator('[data-navigation-search]')).toHaveCSS('padding-top', '8px');

    await page.getByRole('button', { name: 'Close reader menu' }).click();
    await cornerButtons.nth(1).evaluate((button) => (button as HTMLElement).click());
    await expect(page.getByRole('button', { name: 'Juz', exact: true })).toHaveClass(/bg-white/);

    await page.getByRole('button', { name: 'Close reader menu' }).click();
    await openStudy(page);
    await expect(page.getByRole('button', { name: 'Study', exact: true })).toHaveClass(/bg-white/);
    await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'AI', exact: true })).toBeVisible();

    const labels = await page.locator('[data-menu-tabs] > button').allTextContents();
    expect(labels).toEqual(['Surah', 'Juz', 'Saved', 'Study', 'AI']);
    const tabsBox = await page.locator('[data-menu-tabs]').boundingBox();
    expect(tabsBox?.x).toBeGreaterThanOrEqual(0);
    expect((tabsBox?.x ?? 0) + (tabsBox?.width ?? 0)).toBeLessThanOrEqual(390);
  });

  test('opens the current Juz without carrying over Surah list scrolling', async ({ page }) => {
    await seedReturningUser(page);
    await page.goto('/39/1');
    await page.waitForSelector('.mushaf-qcf4-word', { timeout: 15_000 });

    await page.getByRole('button', { name: /Open Juz selection, current Juz 23/ }).click();

    const selectedJuz = page.locator('[data-juz-number="23"]');
    await expect(selectedJuz).toBeInViewport();
    await expect(selectedJuz.getByRole('button')).toHaveClass(/bg-emerald/);
  });

  test('keeps Search Quran directly below the tabs for a late Surah', async ({ page }) => {
    await seedReturningUser(page);
    await page.goto('/112/1');
    await page.waitForSelector('.mushaf-qcf4-word', { timeout: 15_000 });

    await page.locator('[data-corner-btn]').first().click();

    const tabsBox = await page.locator('[data-menu-tabs]').boundingBox();
    const searchBox = await page.getByPlaceholder('Search Quran…').boundingBox();
    expect(tabsBox).not.toBeNull();
    expect(searchBox).not.toBeNull();
    expect((searchBox?.y ?? 0) - ((tabsBox?.y ?? 0) + (tabsBox?.height ?? 0))).toBeLessThanOrEqual(24);
    await expect(page.locator('[data-surah-number="112"]')).toBeInViewport();
  });

  test('opens Settings as a right-edge drawer on iPad', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await seedReturningUser(page);
    await page.goto('/2/255');
    await page.waitForSelector('.mushaf-qcf4-word', { timeout: 15_000 });

    await page.locator('[data-corner-btn]').first().click();
    const readerCloseBox = await page.getByRole('button', { name: 'Close reader menu' }).last().boundingBox();
    await page.getByRole('button', { name: 'Open settings' }).click();

    const drawer = page.locator('[data-settings-drawer]');
    await expect(drawer).toBeVisible();
    const box = await drawer.boundingBox();
    expect(box).not.toBeNull();
    expect(Math.round((box?.x ?? 0) + (box?.width ?? 0))).toBe(768);
    expect(Math.round(box?.width ?? 0)).toBe(620);
    expect(Math.round(box?.height ?? 0)).toBe(1024);
    const settingsClose = page.getByRole('button', { name: 'Close settings' });
    await expect(settingsClose).toHaveCount(1);
    const settingsCloseBox = await settingsClose.boundingBox();
    expect(settingsCloseBox).toEqual(readerCloseBox);
  });

  test('defaults Surah and Juz highlights on after update and preserves later opt-out', async ({ page }) => {
    await seedReturningUser(page, { alwaysHighlightNavigationLabels: false });
    await waitForMushaf(page);

    await expect(page.locator('[data-navigation-label-highlighted="true"]')).toHaveCount(2);
    await expect.poll(() => page.evaluate(
      () => JSON.parse(localStorage.getItem('quranAppSettings') ?? '{}').alwaysHighlightNavigationLabels,
    )).toBe(true);
    await expect.poll(() => page.evaluate(
      () => localStorage.getItem('quranAppAlwaysHighlightDefaultV1'),
    )).toBe('1');

    await page.locator('[data-corner-btn]').first().click();
    await page.getByRole('button', { name: 'Open settings' }).click();

    const readSettings = page.locator('[data-settings-section="read"]');
    const highlightSetting = readSettings.locator('[data-setting="always-highlight-navigation-labels"]');
    await expect(highlightSetting).toBeVisible();
    await expect(readSettings.locator(':scope > div > div:last-child')).toHaveAttribute('data-setting', 'always-highlight-navigation-labels');

    await page.getByRole('switch', { name: 'Always highlight Surah and Juz' }).click();
    await page.getByRole('button', { name: 'Close settings' }).click();
    await expect(page.locator('[data-navigation-label-highlighted="false"]')).toHaveCount(2);

    await page.reload();
    await page.waitForSelector('.mushaf-qcf4-word', { timeout: 15_000 });
    await expect(page.locator('[data-navigation-label-highlighted="false"]')).toHaveCount(2);

    await page.evaluate(() => {
      const settings = JSON.parse(localStorage.getItem('quranAppSettings') ?? '{}');
      localStorage.setItem('quranAppSettings', JSON.stringify({
        ...settings,
        alwaysHighlightNavigationLabels: true,
        viewMode: 'flowing',
      }));
    });
    await page.reload();
    await expect(page.locator('[data-navigation-label-highlighted="true"]')).toHaveCount(2);
  });

  test('offers the selected verse in the consolidated bookmarks tab', async ({ page }) => {
    await seedReturningUser(page);
    await waitForMushaf(page);
    await openStudy(page);
    await page.getByRole('button', { name: 'Saved', exact: true }).click();

    await expect(page.getByText('Selected verse', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Bookmark selected verse' }).click();
    await expect(page.getByRole('button', { name: 'Remove verse bookmark' })).toBeVisible();
  });

  test('shares Study verses with Arabic, translation, and attribution instead of a URL', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async (data: ShareData) => {
          (window as typeof window & { sharedData?: ShareData }).sharedData = data;
        },
      });
    });
    await seedReturningUser(page);
    await waitForMushaf(page);
    await openStudy(page);

    await page.getByRole('button', { name: 'Share verse 2:255' }).click();
    const sharedData = await page.evaluate(
      () => (window as typeof window & { sharedData?: ShareData }).sharedData,
    );

    expect(sharedData?.url).toBeUndefined();
    expect(sharedData?.text).toContain('ٱللَّهُ');
    expect(sharedData?.text).toContain('there is no deity except Him');
    expect(sharedData?.text).toContain('Quran 2:255');
    expect(sharedData?.text).toContain('Shared via Mushaf Al-Qari');
    expect(sharedData?.text).not.toContain('https://');
  });

  test('shows recitation only when experimental features are enabled', async ({ page }) => {
    await seedReturningUser(page);
    await waitForMushaf(page);

    await expect(page.getByRole('button', { name: 'Start recitation test' })).toHaveCount(0);
    await page.locator('[data-corner-btn]').first().evaluate((button) => (button as HTMLElement).click());
    await page.getByRole('button', { name: 'Open settings' }).click();
    await page.getByRole('switch', { name: 'Enable experimental features' }).click();
    await page.getByRole('button', { name: 'Close settings' }).click();

    await expect(page.getByRole('button', { name: 'Start recitation test' })).toHaveCount(1);
  });

  test('uses Sheikh Mahmoud Khalil al-Husary for new installations', async ({ page }) => {
    await seedReturningUser(page);
    await waitForMushaf(page);
    await page.locator('[data-corner-btn]').first().evaluate((button) => (button as HTMLElement).click());
    await page.getByRole('button', { name: 'Open settings' }).click();

    await expect(page.getByLabel('Reciter')).toHaveValue('6');
  });
});
