import type { Browser, Page } from '@playwright/test';
import {
  QUESTION_MS,
  REVEAL_MS,
  ROOM_NICKNAMES,
  SCOREBOARD_MS,
  expect,
  openTv,
  test,
  waitForScreen,
  type Fixture,
  type JoinedPlayer,
} from './harness.js';

/**
 * S26 pixel baselines for the screens the UI pass changed (R6 section 4: baselines after
 * the D048 layout fixes). The running timer and anything that varies per run (port, room
 * code, QR, scoreboard seconds) are masked so the baselines stay stable.
 */

const LIES = [
  'Neris',
  'Šventosios upė',
  'Dubysa',
  'Nevėžis',
  'Nemunas',
  'Minija',
  'Venta',
  'Merkys',
  'Žeimena',
  'Kražantė',
  'Jūra',
  'NepaprastaiIlgasVienoZodzioMeloTekstasBeTarpu',
  'Tenenys',
  'Labai ilgas melas apie upę, kuri teka per visą Lietuvą ir kurią žino visi',
  'Trumpas',
];

async function setupRoom(page: Page, fixture: Fixture): Promise<JoinedPlayer[]> {
  const code = await openTv(page, fixture.url);
  const players = await fixture.joinPlayers(code, ROOM_NICKNAMES);
  await expect(page.locator('[data-screen="lobby"] [data-player-count]')).toHaveAttribute(
    'data-player-count',
    String(ROOM_NICKNAMES.length),
  );
  return players;
}

async function openPhone(browser: Browser, url: string, code: string, nickname: string): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  });
  const phone = await context.newPage();
  await phone.goto(`${url}/j/${code}`);
  await phone.locator('#nickname').fill(nickname);
  await phone.locator('.join-button').click();
  await waitForScreen(phone, 'waiting');
  return phone;
}

async function answerStaggered(
  page: Page,
  fixture: Fixture,
  players: JoinedPlayer[],
  questionIndex: number,
): Promise<void> {
  for (let index = 0; index < players.length; index += 1) {
    players[index]!.send({ type: 'answer', index: questionIndex, choice: index % 4 });
    await expect(page.locator('[data-screen="question"] .answered-count')).toHaveText(
      `Atsakė ${index + 1} iš ${players.length}`,
    );
    if (index < players.length - 1) fixture.clock.advance(1000);
  }
}

test('TV lobby 1920x1080 baseline', async ({ page, fixture }) => {
  await setupRoom(page, fixture);
  // Room code, QR and join URL carry the run-specific code/port; hiding them keeps their
  // layout boxes while the pixels stay stable.
  await page.addStyleTag({
    content: '.room-code, .qr, .join-url { visibility: hidden !important; }',
  });
  await expect(page).toHaveScreenshot('tv-lobby-1080.png');
});

test('TV classic question 1920x1080 baseline', async ({ page, fixture }) => {
  await setupRoom(page, fixture);
  await page.locator('[data-screen="lobby"] .category-option', { hasText: 'Istorija' }).locator('input').uncheck();
  await page.locator('[data-screen="lobby"] .start-button').click();
  await waitForScreen(page, 'question');
  await expect(page.locator('[data-screen="question"] .answered-count')).toHaveText(
    `Atsakė 0 iš ${ROOM_NICKNAMES.length}`,
  );
  await expect(page).toHaveScreenshot('tv-question-1080.png', {
    mask: [page.locator('[data-timer]')],
  });
});

test('TV fibbage vote 1920x1080 baseline', async ({ page, fixture }) => {
  const players = await setupRoom(page, fixture);
  await page.locator('[data-screen="lobby"] .mode-button', { hasText: 'Fibbage' }).click();
  await page.locator('[data-screen="lobby"] .start-button').click();
  await waitForScreen(page, 'lie');
  players.forEach((player, index) => {
    player.send({ type: 'lie', index: 0, text: LIES[index % LIES.length] });
  });
  await waitForScreen(page, 'vote');
  await expect(page.locator('[data-screen="vote"] .answer-tile')).toHaveCount(16);
  await expect(page).toHaveScreenshot('tv-vote-1080.png', {
    mask: [page.locator('[data-timer]')],
  });
});

test('TV fibbage reveal 1920x1080 baseline', async ({ page, fixture }) => {
  const players = await setupRoom(page, fixture);
  await page.locator('[data-screen="lobby"] .mode-button', { hasText: 'Fibbage' }).click();
  await page.locator('[data-screen="lobby"] .start-button').click();
  await waitForScreen(page, 'lie');
  players.forEach((player, index) => {
    player.send({ type: 'lie', index: 0, text: LIES[index % LIES.length] });
  });
  await waitForScreen(page, 'vote');
  fixture.clock.advance(QUESTION_MS);
  await waitForScreen(page, 'fibreveal');
  await expect(page.locator('[data-screen="fibreveal"] .fib-option')).toHaveCount(16);
  await expect(page).toHaveScreenshot('tv-fibreveal-1080.png', {
    mask: [page.locator('[data-timer]')],
  });
});

test('TV podium 1920x1080 baseline', async ({ page, fixture }) => {
  const players = await setupRoom(page, fixture);
  await page.locator('[data-screen="lobby"] .category-option', { hasText: 'Istorija' }).locator('input').uncheck();
  await page.locator('[data-screen="lobby"] .start-button').click();
  await waitForScreen(page, 'question');
  await answerStaggered(page, fixture, players, 0);
  await waitForScreen(page, 'reveal');
  fixture.clock.advance(REVEAL_MS);
  await waitForScreen(page, 'scoreboard');
  fixture.clock.advance(SCOREBOARD_MS);
  await waitForScreen(page, 'question');
  await answerStaggered(page, fixture, players, 1);
  await waitForScreen(page, 'reveal');
  fixture.clock.advance(REVEAL_MS);
  await waitForScreen(page, 'finished');
  await expect(page.locator('[data-screen="finished"] .podium-card')).not.toHaveCount(0);
  await expect(page).toHaveScreenshot('tv-podium-1080.png');
});

test('phone answer 390x844 baseline', async ({ page, browser, fixture }) => {
  const code = await openTv(page, fixture.url);
  const phone = await openPhone(browser, fixture.url, code, 'Petras');
  try {
    await page.locator('[data-screen="lobby"] .start-button').click();
    await waitForScreen(phone, 'game');
    await expect(phone.locator('[data-screen="game"] .answer-button').first()).toBeVisible();
    await expect(phone).toHaveScreenshot('phone-answer-390.png', {
      mask: [phone.locator('[data-timer]')],
    });
  } finally {
    await phone.context().close();
  }
});

test('phone co-host lobby 390x844 baseline', async ({ page, browser, fixture }) => {
  const code = await openTv(page, fixture.url);
  await fixture.joinPlayers(code, ROOM_NICKNAMES.slice(0, 14));
  const phone = await openPhone(browser, fixture.url, code, 'Aleksandra Ilgiauska');
  try {
    await expect(page.locator('[data-screen="lobby"] .player-list > li')).toHaveCount(15);
    await page.locator('[data-screen="lobby"] .player-list .cohost-button').last().click();
    await phone.waitForSelector('.phone-cohost:not([hidden])');
    await phone.addStyleTag({
      content: '.waiting > .label { visibility: hidden !important; }',
    });
    await expect(phone).toHaveScreenshot('phone-cohost-390.png');
  } finally {
    await phone.context().close();
  }
});
