import type { Browser, Page } from '@playwright/test';
import { checkLayout, formatProblems } from './layoutGuard.js';
import {
  ROOM_NICKNAMES,
  expect,
  openTv,
  test,
  waitForScreen,
  type Fixture,
} from './harness.js';

const PHONE_VIEWPORT = { width: 390, height: 844 } as const;
const PHONE_IMAGE_PROMPT =
  'Kuris iš šių Lietuvos miestų yra įsikūręs prie dviejų didžiausių šalies upių santakos ir turi daugiausiai istorinių paminklų?';
const PHONE_IMAGE_HINT = 'Žiūrėk į ekraną';
const PHONE_IMAGE_URL = 'https://example.invalid/phone-image.webp';

interface PhoneViewport {
  width: number;
  height: number;
}

async function openPhone(
  browser: Browser,
  url: string,
  code: string,
  nickname: string,
  viewport: PhoneViewport = PHONE_VIEWPORT,
): Promise<Page> {
  const context = await browser.newContext({
    viewport,
    reducedMotion: 'reduce',
  });
  const phone = await context.newPage();
  await phone.goto(`${url}/j/${code}`);
  await phone.locator('#nickname').fill(nickname);
  await phone.locator('.join-button').click();
  await waitForScreen(phone, 'waiting');
  return phone;
}

async function fontSizePx(page: Page, selector: string): Promise<number> {
  return page
    .locator(selector)
    .evaluate((element) => Number.parseFloat(window.getComputedStyle(element).fontSize));
}

/** S19: every answer button must stay inside the viewport, not only its own screen box. */
async function expectAnswerButtonsReachable(page: Page, viewport: PhoneViewport): Promise<void> {
  const buttons = page.locator('[data-screen="game"] .answer-button');
  const count = await buttons.count();
  expect(count).toBeGreaterThanOrEqual(2);
  for (let index = 0; index < count; index += 1) {
    const box = await buttons.nth(index).boundingBox();
    expect(box, `answer button ${index} must have a bounding box`).not.toBeNull();
    expect(box!.x, `answer button ${index} left edge`).toBeGreaterThanOrEqual(0);
    expect(box!.y, `answer button ${index} top edge`).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width, `answer button ${index} right edge`).toBeLessThanOrEqual(
      viewport.width + 1,
    );
    expect(box!.y + box!.height, `answer button ${index} bottom edge`).toBeLessThanOrEqual(
      viewport.height + 1,
    );
  }
}

test('phone answer screen fits 390x844 with the timer and answers', async ({
  page,
  browser,
  fixture,
}) => {
  const code = await openTv(page, fixture.url);
  const phone = await openPhone(browser, fixture.url, code, 'Petras');
  try {
    await expect(page.locator('[data-player-count]')).toHaveAttribute('data-player-count', '1');
    await page.locator('[data-screen="lobby"] .start-button').click();
    await waitForScreen(phone, 'game');
    const answers = phone.locator('[data-screen="game"] .answer-button');
    await expect(answers.first()).toBeVisible();
    expect(await answers.count()).toBeGreaterThanOrEqual(2);
    const { report, problems } = await checkLayout(phone, {
      requireTimer: true,
      minPlayerNames: 1,
    });
    expect(report.timers.length).toBeGreaterThan(0);
    expect(problems, formatProblems('phone answer 390x844', problems)).toEqual([]);
  } finally {
    await phone.context().close();
  }
});

test('phone co-host lobby fits 390x844 with a 20-character name', async ({
  page,
  browser,
  fixture,
}) => {
  const code = await openTv(page, fixture.url);
  // 14 sockets + the phone as the 15th player; the phone is promoted to co-host.
  await fixture.joinPlayers(code, ROOM_NICKNAMES.slice(0, 14));
  const phone = await openPhone(browser, fixture.url, code, 'Aleksandra Ilgiauska');
  try {
    await expect(page.locator('[data-player-count]')).toHaveAttribute('data-player-count', '15');
    await expect(page.locator('[data-screen="lobby"] .player-list > li')).toHaveCount(15);
    await page.locator('[data-screen="lobby"] .player-list .cohost-button').last().click();
    await phone.waitForSelector('.phone-cohost:not([hidden])');
    await expect(phone.locator('.cohost-start-button')).toBeVisible();
    const { problems } = await checkLayout(phone, { minPlayerNames: 1 });
    expect(problems, formatProblems('phone co-host lobby 390x844', problems)).toEqual([]);
  } finally {
    await phone.context().close();
  }
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 360, height: 640 },
] as const) {
  test(`phone image question prompt, hint and buttons stay usable at ${viewport.width}x${viewport.height}`, async ({
    page,
    browser,
    imageFixture,
  }) => {
    // Hold the TV's image request open so the phone stays in the loading state first.
    let releaseImage!: () => void;
    const imageGate = new Promise<void>((resolve) => {
      releaseImage = resolve;
    });
    await page.route(PHONE_IMAGE_URL, async (route) => {
      await imageGate;
      await route.abort();
    });
    const code = await openTv(page, imageFixture.url);
    const phone = await openPhone(browser, imageFixture.url, code, 'Petras', viewport);
    try {
      await expect(page.locator('[data-player-count]')).toHaveAttribute('data-player-count', '1');
      await page.locator('[data-screen="lobby"] .start-button').click();
      await waitForScreen(phone, 'game');

      // S19: the long prompt and the image hint are readable while the image loads.
      await expect(phone.locator('.phone-prompt')).toBeVisible();
      await expect(phone.locator('.phone-prompt')).toHaveText(PHONE_IMAGE_PROMPT);
      await expect(phone.locator('.phone-image-hint')).toBeVisible();
      await expect(phone.locator('.phone-image-hint')).toHaveText(PHONE_IMAGE_HINT);
      await expect(phone.locator('.phone-status')).toHaveText('Laukiama nuotraukos');
      const answers = phone.locator('[data-screen="game"] .answer-button');
      await expect(answers.first()).toBeVisible();
      await expect(answers.first()).toBeDisabled();
      expect(await fontSizePx(phone, '.phone-prompt')).toBeGreaterThanOrEqual(16);
      expect(await fontSizePx(phone, '.phone-image-hint')).toBeGreaterThanOrEqual(16);
      let result = await checkLayout(phone, { minPlayerNames: 1 });
      expect(
        result.problems,
        formatProblems(
          `phone image question loading ${viewport.width}x${viewport.height}`,
          result.problems,
        ),
      ).toEqual([]);
      await expectAnswerButtonsReachable(phone, viewport);

      // Once the TV reports the image (here a failed load), the timer runs and the prompt
      // and hint stay readable while the buttons unlock.
      releaseImage();
      await expect(answers.first()).toBeEnabled();
      await expect(phone.locator('.phone-time')).toBeVisible();
      await expect(phone.locator('.phone-prompt')).toHaveText(PHONE_IMAGE_PROMPT);
      await expect(phone.locator('.phone-image-hint')).toBeVisible();
      result = await checkLayout(phone, { requireTimer: true, minPlayerNames: 1 });
      expect(
        result.problems,
        formatProblems(
          `phone image question ready ${viewport.width}x${viewport.height}`,
          result.problems,
        ),
      ).toEqual([]);
      await expectAnswerButtonsReachable(phone, viewport);
    } finally {
      await phone.context().close();
    }
  });
}
