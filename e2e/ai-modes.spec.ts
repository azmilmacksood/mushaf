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

  test('offers only Off and Classic with 100 requests per day in settings', async ({ page }) => {
    await waitForMushaf(page);
    await page.locator('[data-corner-btn]').first().evaluate((button) => button.click());
    await page.getByRole('button', { name: 'Open settings' }).click();

    await expect(page.getByRole('button', { name: /Off Disabled/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Quick/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Classic 100\/day/ })).toBeVisible();
  });

  test('migrates saved Quick mode to Classic and sends Classic requests', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('quranAppSettings', JSON.stringify({ aiTier: 'quick' }));
    });
    await page.route('**/api/ask', async route => {
      expect(route.request().postDataJSON().tier).toBe('scholar');
      await route.fulfill({
        contentType: 'text/event-stream',
        body: 'data: {"token":"A classical tafsir response."}\n\ndata: {"done":true,"actualTier":"scholar","remainingScholar":99,"followUps":[]}\n\n',
      });
    });

    await waitForMushaf(page);
    await openStudyPanel(page);
    await page.getByRole('button', { name: 'AI', exact: true }).click();
    await expect(page.getByText('Classic mode', { exact: true })).toBeVisible();
    expect(await page.evaluate(
      () => JSON.parse(localStorage.getItem('quranAppSettings') ?? '{}').aiTier,
    )).toBe('classic');

    await page.getByRole('button', { name: aiQuestion }).click();
    await expect(page.locator('.ai-response')).toContainText('A classical tafsir response.');
    await expect(page.getByText('Classic mode (99 responses left)', { exact: true })).toBeVisible();
  });

  test('stops requests when the last Classic response is used', async ({ page }) => {
    let requests = 0;
    await page.route('**/api/ask', async route => {
      requests++;
      await route.fulfill({
        contentType: 'text/event-stream',
        body: 'data: {"token":"The final Classic response."}\n\ndata: {"done":true,"actualTier":"scholar","remainingScholar":0,"followUps":[]}\n\n',
      });
    });

    await waitForMushaf(page);
    await openStudyPanel(page);
    await page.getByRole('button', { name: 'AI', exact: true }).click();
    await page.getByRole('button', { name: aiQuestion }).click();

    await expect(page.locator('.ai-response')).toContainText('The final Classic response.');
    await expect(page.getByText('Classic mode (0 responses left)', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Limit reached' })).toBeDisabled();
    expect(requests).toBe(1);
  });

  test('an hourly rate limit does not use up the daily Classic allowance', async ({ page }) => {
    await page.route('**/api/ask', async route => {
      await route.fulfill({
        status: 429,
        json: { error: 'Rate limit exceeded. Please wait before asking more questions.', retryAfterSeconds: 60 },
      });
    });

    await waitForMushaf(page);
    await openStudyPanel(page);
    await page.getByRole('button', { name: 'AI', exact: true }).click();
    await page.getByRole('button', { name: aiQuestion }).click();

    await expect(page.locator('.ai-response')).toContainText('Please wait before asking more questions.');
    await page.getByRole('textbox').fill('What does this verse mean?');
    await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeEnabled();
    expect(await page.evaluate(() => localStorage.getItem('quran-ai-daily-limit:scholar'))).toBeNull();
  });

  test('a daily rate limit blocks further requests without switching modes', async ({ page }) => {
    await page.route('**/api/ask', async route => {
      await route.fulfill({
        status: 429,
        json: { error: 'Your daily AI request limit has been reached. Please try again tomorrow.', remainingScholar: 0 },
      });
    });

    await waitForMushaf(page);
    await openStudyPanel(page);
    await page.getByRole('button', { name: 'AI', exact: true }).click();
    await page.getByRole('button', { name: aiQuestion }).click();

    await expect(page.getByText('Your daily AI request limit has been reached. Please try again tomorrow.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Limit reached' })).toBeDisabled();
    await expect(page.getByText('Classic mode', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('quran-ai-daily-limit:scholar'))).not.toBeNull();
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
