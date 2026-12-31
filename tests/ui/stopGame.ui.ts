import type { Browser, Page } from '@playwright/test';
import { expect, openTv, QUESTION_MS, REVEAL_MS, test, waitForScreen } from './harness.js';

const PHONE_VIEWPORT = { width: 390, height: 844 } as const;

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

/** Classic start with only Geografija ticked, so the TV opens a multiple-choice question. */
async function startClassicQuestion(page: Page): Promise<void> {
  const istorija = page.locator('[data-screen="lobby"] .category-option', { hasText: 'Istorija' });
  await istorija.locator('input').uncheck();
  await page.locator('[data-screen="lobby"] .start-button').click();
  await waitForScreen(page, 'question');
}

/** Promotes the phone player whose nickname is `nickname` to co-host from its TV row. */
async function promoteToCohost(page: Page, phone: Page, nickname: string): Promise<void> {
  await page
    .locator('[data-screen="lobby"] .player-list > li', { hasText: nickname })
    .locator('.cohost-button')
    .click();
  await phone.waitForSelector('.phone-cohost:not([hidden])');
}

test('TV stop control stops the game and returns the TV and phones to the lobby (S32)', async ({
  page,
  browser,
  fixture,
}) => {
  const code = await openTv(page, fixture.url);
  const cohostPhone = await openPhone(browser, fixture.url, code, 'Vedėjas');
  const plainPhone = await openPhone(browser, fixture.url, code, 'Petras');
  try {
    await expect(page.locator('[data-screen="lobby"] [data-player-count]')).toHaveAttribute(
      'data-player-count',
      '2',
    );
    await promoteToCohost(page, cohostPhone, 'Vedėjas');

    await startClassicQuestion(page);
    await waitForScreen(cohostPhone, 'game');
    await waitForScreen(plainPhone, 'game');

    // The stop control sits on the TV during a question and on the co-host phone only.
    const tvStop = page.locator('.tv-topbar .stop-button');
    await expect(tvStop).toBeVisible();
    await expect(tvStop).toHaveText('Sustabdyti žaidimą');
    const phoneStop = cohostPhone.locator('.phone-stop-button');
    await expect(phoneStop).toBeVisible();
    await expect(phoneStop).toHaveText('Sustabdyti');
    await expect(plainPhone.locator('.phone-stop-button')).toBeHidden();

    await tvStop.click();

    // TV is back on the lobby with the same room code and the same players.
    await waitForScreen(page, 'lobby');
    await expect(page.locator('[data-screen="lobby"] .room-code')).toHaveText(code);
    await expect(page.locator('[data-screen="lobby"] .player-list > li')).toHaveCount(2);
    await expect(page.locator('[data-screen="lobby"] .mode-button.selected')).toHaveText('Klasika');
    await expect(page.locator('[data-screen="lobby"] .duration-button.selected')).toHaveText('20 s');
    await expect(tvStop).toBeHidden();

    // The co-host phone shows the waiting state with the co-host lobby controls again.
    await waitForScreen(cohostPhone, 'waiting');
    await cohostPhone.waitForSelector('.phone-cohost:not([hidden])');
    await expect(cohostPhone.locator('.cohost-start-button')).toBeVisible();
    await expect(cohostPhone.locator('[data-screen="game"]')).toBeHidden();

    // A plain phone returns to the waiting state without the co-host controls.
    await waitForScreen(plainPhone, 'waiting');
    await expect(plainPhone.locator('.waiting-text')).toBeVisible();
    await expect(plainPhone.locator('.waiting-text')).toHaveText('Laukiama žaidimo pradžios');
    await expect(plainPhone.locator('.phone-cohost')).toBeHidden();
  } finally {
    await cohostPhone.context().close();
    await plainPhone.context().close();
  }
});

test('co-host phone stop asks for confirmation and then returns to the lobby (S32)', async ({
  page,
  browser,
  fixture,
}) => {
  const code = await openTv(page, fixture.url);
  const cohostPhone = await openPhone(browser, fixture.url, code, 'Vedėjas');
  try {
    await promoteToCohost(page, cohostPhone, 'Vedėjas');
    await startClassicQuestion(page);
    await waitForScreen(cohostPhone, 'game');

    const phoneStop = cohostPhone.locator('.phone-stop-button');
    const confirm = cohostPhone.locator('.stop-confirm');
    await expect(phoneStop).toBeVisible();
    await expect(confirm).toBeHidden();

    // First tap opens the confirmation instead of stopping the game.
    await phoneStop.click();
    await expect(confirm).toBeVisible();
    await expect(cohostPhone.locator('.stop-confirm-text')).toHaveText('Tikrai sustabdyti žaidimą?');
    await expect(phoneStop).toBeHidden();
    await expect(page.locator('[data-screen="question"]')).toBeVisible();

    // Cancelling leaves the game running.
    await cohostPhone.locator('.stop-confirm-no').click();
    await expect(confirm).toBeHidden();
    await expect(phoneStop).toBeVisible();
    await expect(page.locator('[data-screen="question"]')).toBeVisible();

    // Confirming stops the game on the server; both views return to the lobby.
    await phoneStop.click();
    await cohostPhone.locator('.stop-confirm-yes').click();
    await waitForScreen(page, 'lobby');
    await expect(page.locator('[data-screen="lobby"] .room-code')).toHaveText(code);
    await expect(page.locator('[data-screen="lobby"] .player-list > li')).toHaveCount(1);
    await waitForScreen(cohostPhone, 'waiting');
    await cohostPhone.waitForSelector('.phone-cohost:not([hidden])');
    await expect(cohostPhone.locator('.cohost-start-button')).toBeVisible();
  } finally {
    await cohostPhone.context().close();
  }
});

test('co-host phone can stop the game from the scoreboard screen (S32)', async ({
  page,
  browser,
  fixture,
}) => {
  const code = await openTv(page, fixture.url);
  const cohostPhone = await openPhone(browser, fixture.url, code, 'Vedėjas');
  try {
    await promoteToCohost(page, cohostPhone, 'Vedėjas');
    await startClassicQuestion(page);
    await waitForScreen(cohostPhone, 'game');

    // A confirmation opened during the question does not carry over into the next phase.
    await cohostPhone.locator('.phone-stop-button').click();
    await expect(cohostPhone.locator('.stop-confirm')).toBeVisible();

    // Let the question run out and the reveal finish: the phone shows the scoreboard.
    fixture.clock.advance(QUESTION_MS);
    await waitForScreen(page, 'reveal');
    fixture.clock.advance(REVEAL_MS);
    await waitForScreen(page, 'scoreboard');
    await waitForScreen(cohostPhone, 'scoreboard');
    await expect(cohostPhone.locator('.stop-confirm')).toBeHidden();

    // The stop control sits on the scoreboard screen too, not only during a question.
    const scoreboardStop = cohostPhone.locator('[data-screen="scoreboard"] .phone-stop-button');
    await expect(scoreboardStop).toBeVisible();
    await expect(scoreboardStop).toHaveText('Sustabdyti');

    // Tapping it there asks for confirmation before stopping the game.
    await scoreboardStop.click();
    await expect(cohostPhone.locator('.stop-confirm')).toBeVisible();
    await cohostPhone.locator('.stop-confirm-yes').click();
    await waitForScreen(page, 'lobby');
    await expect(page.locator('[data-screen="lobby"] .room-code')).toHaveText(code);
    await waitForScreen(cohostPhone, 'waiting');
    await cohostPhone.waitForSelector('.phone-cohost:not([hidden])');
    await expect(cohostPhone.locator('.cohost-start-button')).toBeVisible();
  } finally {
    await cohostPhone.context().close();
  }
});
