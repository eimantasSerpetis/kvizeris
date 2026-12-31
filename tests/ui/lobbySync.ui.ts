import type { Browser, Page } from '@playwright/test';
import { expect, openTv, test, waitForScreen } from './harness.js';

const PHONE_VIEWPORT = { width: 390, height: 844 } as const;

interface SelectionView {
  mode: string;
  duration: string;
  difficulty: string;
  count: string;
  categories: string[];
}

async function openPhone(
  browser: Browser,
  url: string,
  code: string,
  nickname: string,
): Promise<Page> {
  const context = await browser.newContext({
    viewport: PHONE_VIEWPORT,
    reducedMotion: 'reduce',
  });
  const phone = await context.newPage();
  await phone.goto(`${url}/j/${code}`);
  await phone.locator('#nickname').fill(nickname);
  await phone.locator('.join-button').click();
  await waitForScreen(phone, 'waiting');
  return phone;
}

/** Reads the lobby selection painted on either view's controls. */
async function readSelection(page: Page, scope: string): Promise<SelectionView> {
  return page.evaluate((rootSelector) => {
    const root = document.querySelector(rootSelector);
    if (root === null) throw new Error(`missing ${rootSelector}`);
    const selected = (selector: string): string =>
      root.querySelector(`${selector}.selected`)?.textContent?.trim() ?? '';
    return {
      mode: selected('.mode-button'),
      duration: selected('.duration-button'),
      difficulty: selected('.difficulty-button'),
      count: selected('.count-button'),
      categories: [...root.querySelectorAll<HTMLInputElement>('.category-option input')]
        .filter((box) => box.checked)
        .map((box) => box.value),
    };
  }, scope);
}

test('lobby settings stay in sync between the TV and the co-host phone (S31)', async ({
  page,
  browser,
  fixture,
}) => {
  const code = await openTv(page, fixture.url);
  const phone = await openPhone(browser, fixture.url, code, 'Vedėjas');
  try {
    await expect(page.locator('[data-screen="lobby"] [data-player-count]')).toHaveAttribute(
      'data-player-count',
      '1',
    );
    // Promote the phone's player to co-host from its TV row.
    await page.locator('[data-screen="lobby"] .player-list .cohost-button').click();
    await phone.waitForSelector('.phone-cohost:not([hidden])');

    const tv = page.locator('[data-screen="lobby"] .lobby-settings');
    const cohost = phone.locator('.phone-cohost .lobby-settings');

    // TV -> co-host phone: mode, duration, difficulty, count and one category tick.
    await tv.locator('.mode-button', { hasText: 'Fibbage' }).click();
    await expect(cohost.locator('.mode-button.selected')).toHaveText('Fibbage');
    await tv.locator('.duration-button', { hasText: '30 s' }).click();
    await expect(cohost.locator('.duration-button.selected')).toHaveText('30 s');
    await tv.locator('.difficulty-button', { hasText: 'Lengva' }).click();
    await expect(cohost.locator('.difficulty-button.selected')).toHaveText('Lengva');
    await tv.locator('.count-button', { hasText: /^15$/ }).click();
    await expect(cohost.locator('.count-button.selected')).toHaveText('15');
    await tv.locator('.category-option', { hasText: 'Istorija' }).locator('input').uncheck();
    await expect(
      cohost.locator('.category-option', { hasText: 'Istorija' }).locator('input'),
    ).not.toBeChecked();
    await expect(
      cohost.locator('.category-option', { hasText: 'Geografija' }).locator('input'),
    ).toBeChecked();

    // Co-host phone -> TV: the same five controls the other way round.
    await cohost.locator('.mode-button', { hasText: 'Klasika' }).click();
    await expect(tv.locator('.mode-button.selected')).toHaveText('Klasika');
    await cohost.locator('.duration-button', { hasText: '45 s' }).click();
    await expect(tv.locator('.duration-button.selected')).toHaveText('45 s');
    await cohost.locator('.difficulty-button', { hasText: 'Vidutinė' }).click();
    await expect(tv.locator('.difficulty-button.selected')).toHaveText('Vidutinė');
    await cohost.locator('.count-button', { hasText: /^5$/ }).click();
    await expect(tv.locator('.count-button.selected')).toHaveText('5');
    await cohost.locator('.category-option', { hasText: 'Istorija' }).locator('input').check();
    await expect(
      tv.locator('.category-option', { hasText: 'Istorija' }).locator('input'),
    ).toBeChecked();

    // Both views show exactly the same selection before `startGame`.
    const tvSelection = await readSelection(page, '[data-screen="lobby"] .lobby-settings');
    const phoneSelection = await readSelection(phone, '.phone-cohost .lobby-settings');
    expect(phoneSelection).toEqual(tvSelection);
    expect(tvSelection).toEqual({
      mode: 'Klasika',
      duration: '45 s',
      difficulty: 'Vidutinė',
      count: '5',
      categories: ['geografija', 'istorija'],
    });
    await expect(
      phone.locator('.category-option', { hasText: 'Istorija' }).locator('input'),
    ).toBeChecked();

    // The co-host starts with that synced selection: classic + medium + both categories
    // leaves the single medium classic question of the fixture pack.
    await phone.locator('.cohost-start-button').click();
    await waitForScreen(page, 'question');
    await expect(page.locator('[data-screen="question"] .question-counter')).toHaveText(
      'Klausimas 1 iš 1',
    );
  } finally {
    await phone.context().close();
  }
});
