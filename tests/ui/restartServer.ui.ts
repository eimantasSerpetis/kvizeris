import type { Browser, Page } from '@playwright/test';
import { expect, openTv, test, waitForScreen } from './harness.js';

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

test('TV restart control lives on the lobby only and asks for confirmation (S33)', async ({
  page,
  browser,
  fixture,
}) => {
  const code = await openTv(page, fixture.url);
  const phone = await openPhone(browser, fixture.url, code, 'Petras');
  try {
    const restartButton = page.locator('[data-screen="lobby"] .restart-button');
    const restartConfirm = page.locator('[data-screen="lobby"] .restart-confirm');
    await expect(restartButton).toBeVisible();
    await expect(restartButton).toHaveText('Perkrauti serverį');
    await expect(restartConfirm).toBeHidden();
    // Phones never get a restart control.
    await expect(phone.locator('.restart-button')).toHaveCount(0);
    await expect(phone.locator('.restart-confirm')).toHaveCount(0);

    // The control is not on gameplay screens, even mid-question.
    await page.locator('[data-screen="lobby"] .start-button').click();
    await waitForScreen(page, 'question');
    await expect(page.locator('.restart-button')).toBeHidden();
    await expect(page.locator('.restart-confirm')).toBeHidden();

    // Back to the lobby; the room is still the same one.
    await page.locator('.tv-topbar .stop-button').click();
    await waitForScreen(page, 'lobby');
    await expect(restartButton).toBeVisible();
    await expect(page.locator('[data-screen="lobby"] .room-code')).toHaveText(code);
    await expect(page.locator('[data-screen="lobby"] .player-list > li')).toHaveCount(1);

    // First click opens a confirmation instead of restarting.
    await restartButton.click();
    await expect(restartButton).toBeHidden();
    await expect(restartConfirm).toBeVisible();
    await expect(restartConfirm.locator('.restart-confirm-text')).toHaveText(
      'Tikrai perkrauti serverį?',
    );
    await expect(restartConfirm.locator('.restart-confirm-yes')).toHaveText('Taip, perkrauti');
    await expect(restartConfirm.locator('.restart-confirm-no')).toHaveText('Atšaukti');

    // Cancelling keeps the room and its players untouched.
    await restartConfirm.locator('.restart-confirm-no').click();
    await expect(restartConfirm).toBeHidden();
    await expect(restartButton).toBeVisible();
    await expect(page.locator('[data-screen="lobby"] .room-code')).toHaveText(code);
    await expect(page.locator('[data-screen="lobby"] .player-list > li')).toHaveCount(1);

    // Confirming restarts the server: rooms are cleared and the TV reconnects on its own
    // to the restarted server, landing on a fresh empty lobby with a new room code.
    await restartButton.click();
    await restartConfirm.locator('.restart-confirm-yes').click();
    await expect(page.locator('[data-screen="lobby"] .player-list > li')).toHaveCount(0, {
      timeout: 15_000,
    });
    await expect(page.locator('[data-screen="lobby"] [data-player-count]')).toHaveAttribute(
      'data-player-count',
      '0',
    );
    await expect(page.locator('[data-screen="lobby"] .room-code')).not.toHaveText('----');
    await expect(restartButton).toBeVisible();
    await expect(restartConfirm).toBeHidden();

    // The phone lost the old room and its rejoin of the old code is refused.
    await expect(phone.locator('[data-screen="join"] .error')).toHaveText('Kambarys nerastas', {
      timeout: 15_000,
    });
  } finally {
    await phone.context().close();
  }
});
