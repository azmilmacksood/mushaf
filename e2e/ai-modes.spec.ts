import { expect, test, type Page } from '@playwright/test';

const aiQuestion = 'What do scholars say in tafsir about this verse?';

async function waitForMushaf(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('quran-onboarding-complete', '1');
    localStorage.setItem('quran-layout-welcome-v2-complete', '1');
  });
  await page.goto('/2/255');
  await page.waitForSelector('.mushaf-qcf4-word', { timeout: 15_000 });
}

async function openStudyPanel(page: Page) {
  await page.getByRole('button', { name: 'Open translation, tafsir, and AI study tools' })
    .evaluate((button) => button.click());
}

test.describe('AI modes', () => {
  test.beforeEach(({ page }, testInfo) => {
    page.setDefaultTimeout(30_000);
    test.skip(testInfo.project.name !== 'mobile', 'mobile only');
  });

  test('defaults to Classic mode', async ({ page }) => {
    await waitForMushaf(page);
    await openStudyPanel(page);
    await page.getByRole('button', { name: 'AI', exact: true }).click();

    await expect(page.getByText('Classic mode', { exact: true })).toBeVisible();
  });

  test('offers Off, Quick, and Classic in settings', async ({ page }) => {
    await waitForMushaf(page);
    await page.locator('[data-corner-btn]').first().evaluate((button) => button.click());
    await page.getByRole('button', { name: 'Open settings' }).click();

    await expect(page.getByRole('button', { name: /Off Disabled/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Quick Unlimited/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Classic 10\/day/ })).toBeVisible();
  });

  test('Off hides the AI tab', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('quranAppSettings', JSON.stringify({ aiTier: 'off' }));
    });
    await waitForMushaf(page);
    await openStudyPanel(page);

    await expect(page.getByRole('button', { name: 'AI', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Study', exact: true })).toBeVisible();
  });

  test('shares AI responses with Mushaf Al-Qari link metadata', async ({ page }) => {
    await page.addInitScript(({ question }) => {
      const cacheInput = `${question.toLowerCase().trim()}|2:255|scholar`;
      let hash = 0;
      for (let index = 0; index < cacheInput.length; index++) {
        hash = ((hash << 5) - hash) + cacheInput.charCodeAt(index);
        hash |= 0;
      }
      localStorage.setItem('quranAppSettings', JSON.stringify({ aiTier: 'classic' }));
      localStorage.setItem(`ai_cache_${Math.abs(hash).toString(36)}`, JSON.stringify({
        answer: 'A classical tafsir response.',
        actualTier: 'scholar',
        timestamp: Date.now(),
      }));
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async (data: ShareData) => {
          (window as typeof window & { sharedData?: ShareData }).sharedData = data;
        },
      });
    }, { question: aiQuestion });

    await waitForMushaf(page);
    await openStudyPanel(page);
    await page.getByRole('button', { name: 'AI', exact: true }).click();
    await page.getByRole('button', { name: aiQuestion }).click();
    await expect(page.getByTitle('Copy')).toHaveCount(0);
    await expect(page.locator('.ai-response')).not.toContainText('https://quran.alqari.no');
    await page.getByRole('button', { name: 'Share AI response' }).click();

    const sharedData = await page.evaluate(
      () => (window as typeof window & { sharedData?: ShareData }).sharedData,
    );
    expect(sharedData?.title).toBe('Mushaf Al-Qari');
    expect(sharedData?.url).toBeUndefined();
    expect(sharedData?.text).toContain('A classical tafsir response.');
    expect(sharedData?.text).toContain('Shared via Mushaf Al-Qari');
    expect(sharedData?.text).not.toContain('https://');
  });
});
