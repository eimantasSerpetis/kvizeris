import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser, Page } from '@playwright/test';
import { checkLayout, collectLayoutReport, formatProblems, layoutProblems } from './layoutGuard.js';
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
} from './harness.js';

const PLAYERS = ROOM_NICKNAMES.length; // 15
const LONG_NICKNAME = 'Bartolomeušas Ilgas'; // 19 chars, the server allows 1-20
const LONGEST_NICKNAME = 'Aleksandra Ilgiauska'; // 20 chars, the server maximum

async function openPhone(
  browser: Browser,
  url: string,
  code: string,
  nickname: string,
  viewport = { width: 360, height: 640 },
): Promise<Page> {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  const phone = await context.newPage();
  await phone.goto(`${url}/j/${code}`);
  await phone.locator('#nickname').fill(nickname);
  return phone;
}

async function joinPhone(phone: Page): Promise<void> {
  await phone.locator('.join-button').click();
  await waitForScreen(phone, 'waiting');
}

async function setupTvLobby(
  page: Page,
  fixture: Fixture,
  nicknames: readonly string[] = ROOM_NICKNAMES,
): Promise<void> {
  const code = await openTv(page, fixture.url);
  await fixture.joinPlayers(code, nicknames);
  await expect(page.locator('[data-screen="lobby"] [data-player-count]')).toHaveAttribute(
    'data-player-count',
    String(nicknames.length),
  );
}

async function expectStartButtonOnScreen(page: Page, height: number): Promise<void> {
  const box = await page.locator('[data-screen="lobby"] .start-button').boundingBox();
  expect(box, 'start button must have a visible box').not.toBeNull();
  expect(box!.y + box!.height, 'start button must stay inside the viewport').toBeLessThanOrEqual(
    height,
  );
}

async function expectTimerBar(page: Page, screen: string, minWidth: number): Promise<void> {
  const bar = page.locator(`[data-screen="${screen}"] [data-timer]`);
  await expect(bar, `timer bar must exist on ${screen}`).toBeVisible();
  const box = await bar.boundingBox();
  expect(box, 'timer bar box').not.toBeNull();
  expect(box!.width, 'timer bar must span the screen').toBeGreaterThanOrEqual(minWidth);
  await expect(bar.locator('.timer-value')).toHaveText(/^\d+$/);
}

test('TV lobby with a long category name and 15 players fits 1920x1080', async ({
  page,
  longFixture,
}) => {
  await setupTvLobby(page, longFixture);
  await expect(page.locator('.category-name', { hasText: 'gamtos paminklai' })).toBeVisible();
  const { problems } = await checkLayout(page, {
    expectedPlayers: PLAYERS,
    minPlayerNames: PLAYERS,
  });
  expect(problems, formatProblems('TV lobby long category 1920x1080', problems)).toEqual([]);
  await expectStartButtonOnScreen(page, 1080);
});

test('TV lobby with a long category name and 15 players fits 1280x720', async ({
  page,
  longFixture,
}) => {
  await setupTvLobby(page, longFixture);
  await page.setViewportSize({ width: 1280, height: 720 });
  const { problems } = await checkLayout(page, {
    expectedPlayers: PLAYERS,
    minPlayerNames: PLAYERS,
  });
  expect(problems, formatProblems('TV lobby long category 1280x720', problems)).toEqual([]);
  await expectStartButtonOnScreen(page, 720);
});

test('TV classic question with a long prompt fits 1920x1080 and 1280x720', async ({
  page,
  longFixture,
}) => {
  await setupTvLobby(page, longFixture);
  await page.locator('[data-screen="lobby"] .start-button').click();
  await waitForScreen(page, 'question');
  await expect(page.locator('[data-screen="question"] .question-prompt')).toContainText(
    'Lietuvos miestų',
  );
  await expectTimerBar(page, 'question', 960);
  let result = await checkLayout(page, { requireTimer: true, minPlayerNames: PLAYERS });
  expect(result.problems, formatProblems('TV long question 1920x1080', result.problems)).toEqual(
    [],
  );

  await page.setViewportSize({ width: 1280, height: 720 });
  await expectTimerBar(page, 'question', 640);
  result = await checkLayout(page, { requireTimer: true, minPlayerNames: PLAYERS });
  expect(result.problems, formatProblems('TV long question 1280x720', result.problems)).toEqual([]);
});

test('TV classic reveal fits 1920x1080 and 1280x720 with 15 players', async ({
  page,
  longFixture,
}) => {
  const code = await openTv(page, longFixture.url);
  const players = await longFixture.joinPlayers(code, ROOM_NICKNAMES);
  await page.locator('[data-screen="lobby"] .start-button').click();
  await waitForScreen(page, 'question');
  // One answer per tile, so one of the four is the shuffled correct choice and the
  // reveal always carries a scored player row.
  for (let choice = 0; choice < 4; choice += 1) {
    players[choice]!.send({ type: 'answer', index: 0, choice });
  }
  await expect(page.locator('[data-screen="question"] .answered-count')).toHaveText(
    `Atsakė 4 iš ${PLAYERS}`,
  );
  longFixture.clock.advance(QUESTION_MS);
  await waitForScreen(page, 'reveal');
  let result = await checkLayout(page, { minPlayerNames: 1 });
  expect(result.problems, formatProblems('TV long reveal 1920x1080', result.problems)).toEqual([]);
  await page.setViewportSize({ width: 1280, height: 720 });
  result = await checkLayout(page, { minPlayerNames: 1 });
  expect(result.problems, formatProblems('TV long reveal 1280x720', result.problems)).toEqual([]);
});

test('TV fibbage lie with a long prompt fits 1920x1080 and 1280x720', async ({
  page,
  longFixture,
}) => {
  await setupTvLobby(page, longFixture);
  await page.locator('[data-screen="lobby"] .mode-button', { hasText: 'Fibbage' }).click();
  await page.locator('[data-screen="lobby"] .start-button').click();
  await waitForScreen(page, 'lie');
  await expect(page.locator('[data-screen="lie"] .question-prompt')).toContainText(
    'Lietuvos Didžiosios Kunigaikštystės',
  );
  await expectTimerBar(page, 'lie', 960);
  let result = await checkLayout(page, { requireTimer: true });
  expect(result.problems, formatProblems('TV long lie 1920x1080', result.problems)).toEqual([]);

  await page.setViewportSize({ width: 1280, height: 720 });
  await expectTimerBar(page, 'lie', 640);
  result = await checkLayout(page, { requireTimer: true });
  expect(result.problems, formatProblems('TV long lie 1280x720', result.problems)).toEqual([]);
});

test('TV fibbage reveal carries the shared timer bar with seconds', async ({ page, longFixture }) => {
  const code = await openTv(page, longFixture.url);
  const players = await longFixture.joinPlayers(code, ROOM_NICKNAMES.slice(0, 15));
  await expect(page.locator('[data-screen="lobby"] [data-player-count]')).toHaveAttribute(
    'data-player-count',
    String(PLAYERS),
  );
  await page.locator('[data-screen="lobby"] .mode-button', { hasText: 'Fibbage' }).click();
  await page.locator('[data-screen="lobby"] .start-button').click();
  await waitForScreen(page, 'lie');
  players.forEach((player, index) => {
    player.send({ type: 'lie', index: 0, text: `Melas numeris ${index + 1}` });
  });
  await waitForScreen(page, 'vote');
  longFixture.clock.advance(QUESTION_MS);
  await waitForScreen(page, 'fibreveal');
  await expectTimerBar(page, 'fibreveal', 960);
  let result = await checkLayout(page, { requireTimer: true });
  expect(result.problems, formatProblems('TV fibbage reveal timer 1920x1080', result.problems)).toEqual(
    [],
  );

  await page.setViewportSize({ width: 1280, height: 720 });
  await expectTimerBar(page, 'fibreveal', 640);
  result = await checkLayout(page, { requireTimer: true });
  expect(result.problems, formatProblems('TV fibbage reveal timer 1280x720', result.problems)).toEqual(
    [],
  );
});

test('shared name rule keeps 40-character names on one line without overflow', async ({
  page,
}) => {
  const assets = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../dist/web/assets');
  const cssFile = readdirSync(assets).find((name) => name.endsWith('.css'));
  expect(cssFile, 'built CSS asset').toBeDefined();
  const css = readFileSync(path.join(assets, cssFile!), 'utf8');
  // Both the longest allowed nickname (20) and a 40-character single word: the server caps
  // nicknames at 20, so the 40-character cases come from a synthetic DOM with the real CSS.
  const longWord = 'IlgiausiasVienoZodzioSlapyvardisBeTarpu12';
  const longName = 'Bartolomeušas Įvardijamasis Ilgas';
  expect(longWord.length).toBe(41);
  expect(longName.length).toBeGreaterThan(30);

  const tvMarkup = `<!doctype html><html lang="lt"><body><div class="tv">
    <section class="screen" data-screen="lobby">
      <section class="panel players-panel">
        <ul class="player-list">
          <li class="player-row"><span class="badge">1</span><span class="avatar"></span>
            <span class="player-name" data-player-name>${longName}</span>
            <button class="cohost-button">Vedantysis</button></li>
          <li class="player-row is-cohost"><span class="badge">2</span><span class="avatar"></span>
            <span class="player-name" data-player-name>${longWord}</span>
            <span class="cohost-tag">Vedantysis</span>
            <button class="cohost-button is-clear">Nuimti</button></li>
        </ul>
      </section>
      <ol class="scoreboard-list">
        <li class="scoreboard-row"><span class="scoreboard-rank">1</span><span class="badge">1</span>
          <span class="player-name" data-player-name>${longWord}</span>
          <span class="standings-score">1200</span><span class="scoreboard-arrow arrow-up">▲</span></li>
      </ol>
      <ul class="fib-options fib-options-dense">
        <li class="fib-option"><span class="fib-option-text">${longName}</span>
          <span class="fib-option-author">— ${longWord}</span>
          <span class="fib-option-votes">3</span></li>
      </ul>
      <ol class="standings-list standings-columns">
        <li class="standings-row"><span class="standings-rank">1</span><span class="badge">1</span>
          <span class="player-name" data-player-name>${longWord}</span>
          <span class="standings-score">1200</span></li>
      </ol>
    </section>
  </div></body></html>`;

  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(viewport);
    await page.setContent(tvMarkup);
    await page.addStyleTag({ content: css });
    const report = await page.evaluate(collectLayoutReport);
    const problems = layoutProblems(report, { minPlayerNames: 4 });
    expect(problems, formatProblems(`TV synthetic names ${viewport.width}x${viewport.height}`, problems)).toEqual(
      [],
    );
  }

  const phoneMarkup = `<!doctype html><html lang="lt"><body><div class="phone">
    <section class="waiting" data-screen="waiting">
      <div class="player-identity">
        <span class="badge">1</span>
        <span class="player-name" data-player-name>${longWord}</span>
      </div>
      <div class="phone-cohost">
        <p class="cohost-note">Tu esi vedantysis</p>
        <div class="category-list">
          <label class="category-option"><input type="checkbox" class="category-checkbox">
            <span class="category-name">Lietuvos geografija ir gamtos paminklai</span></label>
        </div>
      </div>
    </section>
  </div></body></html>`;

  await page.setViewportSize({ width: 360, height: 640 });
  await page.setContent(phoneMarkup);
  await page.addStyleTag({ content: css });
  const phoneReport = await page.evaluate(collectLayoutReport);
  const phoneProblems = layoutProblems(phoneReport, { minPlayerNames: 1 });
  expect(
    phoneProblems,
    formatProblems('phone synthetic names 360x640', phoneProblems),
  ).toEqual([]);
});

test('phone 360x640 join and waiting screens fit with a 20-character nickname', async ({
  page,
  browser,
  fixture,
}) => {
  const code = await openTv(page, fixture.url);
  const phone = await openPhone(browser, fixture.url, code, LONGEST_NICKNAME);
  try {
    let result = await checkLayout(phone);
    expect(result.problems, formatProblems('phone join 360x640', result.problems)).toEqual([]);
    await joinPhone(phone);
    await expect(phone.locator('[data-player-name]')).toHaveText(LONGEST_NICKNAME);
    result = await checkLayout(phone, { minPlayerNames: 1 });
    expect(result.problems, formatProblems('phone waiting 360x640', result.problems)).toEqual([]);
  } finally {
    await phone.context().close();
  }
});

test('phone co-host lobby fits 360x640 with a long category name and a 20-character name', async ({
  page,
  browser,
  longFixture,
}) => {
  const code = await openTv(page, longFixture.url);
  await longFixture.joinPlayers(code, ROOM_NICKNAMES.slice(0, 14));
  const phone = await openPhone(browser, longFixture.url, code, LONGEST_NICKNAME);
  try {
    await joinPhone(phone);
    await expect(page.locator('[data-screen="lobby"] [data-player-count]')).toHaveAttribute(
      'data-player-count',
      '15',
    );
    await page.locator('[data-screen="lobby"] .player-list .cohost-button').last().click();
    await phone.waitForSelector('.phone-cohost:not([hidden])');
    await expect(
      phone.locator('.phone-cohost .category-name', { hasText: 'gamtos paminklai' }),
    ).toBeVisible();
    const { problems } = await checkLayout(phone, { minPlayerNames: 1 });
    expect(problems, formatProblems('phone co-host 360x640', problems)).toEqual([]);
  } finally {
    await phone.context().close();
  }
});

test('phone classic answer, fibbage and reveal screens fit 360x640', async ({
  page,
  browser,
  longFixture,
}) => {
  const code = await openTv(page, longFixture.url);
  const sockets = await longFixture.joinPlayers(code, ROOM_NICKNAMES.slice(0, 4));
  const phone = await openPhone(browser, longFixture.url, code, LONG_NICKNAME);
  try {
    await joinPhone(phone);
    // Classic question with the long prompt on the TV.
    await page.locator('[data-screen="lobby"] .start-button').click();
    await waitForScreen(phone, 'game');
    await expect(phone.locator('[data-screen="game"] .answer-button').first()).toBeVisible();
    let result = await checkLayout(phone, { requireTimer: true, minPlayerNames: 1 });
    expect(result.problems, formatProblems('phone answer 360x640', result.problems)).toEqual([]);
    await phone.locator('[data-screen="game"] .answer-button').first().click();

    // The phone's own result (the reveal box) on the same game screen.
    longFixture.clock.advance(QUESTION_MS);
    await waitForScreen(page, 'reveal');
    await expect(phone.locator('.phone-reveal')).toBeVisible();
    result = await checkLayout(phone, { minPlayerNames: 1 });
    expect(result.problems, formatProblems('phone classic reveal 360x640', result.problems)).toEqual(
      [],
    );

    // Restart in fibbage mode for the lie, vote and reveal screens.
    longFixture.clock.advance(REVEAL_MS);
    await waitForScreen(page, 'finished');
    await waitForScreen(phone, 'finished');
    result = await checkLayout(phone);
    expect(result.problems, formatProblems('phone finished 360x640', result.problems)).toEqual([]);
    await page.locator('[data-screen="finished"] .play-again-button').click();
    await waitForScreen(page, 'lobby');
    await waitForScreen(phone, 'waiting');

    await page.locator('[data-screen="lobby"] .mode-button', { hasText: 'Fibbage' }).click();
    await page.locator('[data-screen="lobby"] .start-button').click();
    await waitForScreen(phone, 'game');
    await expect(phone.locator('.lie-form')).toBeVisible();
    result = await checkLayout(phone, { requireTimer: true, minPlayerNames: 1 });
    expect(result.problems, formatProblems('phone fibbage lie 360x640', result.problems)).toEqual(
      [],
    );

    sockets.forEach((player, index) => {
      player.send({
        type: 'lie',
        index: 0,
        text:
          index === 0
            ? 'NepaprastaiIlgasVienoZodzioMeloTekstasBeTarpu'
            : `Melas numeris ${index + 1}`,
      });
    });
    await phone.locator('.lie-input').fill('Mano melas');
    await phone.locator('.lie-button').click();
    await expect(phone.locator('.phone-status')).toHaveText('Atsakymas priimtas');
    // Every connected player has a lie, so the server opens the vote without the clock.
    await waitForScreen(page, 'vote');
    await expect(phone.locator('.vote-many')).toBeVisible();
    result = await checkLayout(phone, { requireTimer: true, minPlayerNames: 1 });
    expect(result.problems, formatProblems('phone fibbage vote 360x640', result.problems)).toEqual(
      [],
    );

    longFixture.clock.advance(QUESTION_MS);
    await waitForScreen(page, 'fibreveal');
    await expect(phone.locator('.phone-reveal')).toBeVisible();
    result = await checkLayout(phone, { minPlayerNames: 1 });
    expect(result.problems, formatProblems('phone fibbage reveal 360x640', result.problems)).toEqual(
      [],
    );
  } finally {
    await phone.context().close();
  }
});

test('phone scoreboard fits 360x640 between two classic questions', async ({
  page,
  browser,
  fixture,
}) => {
  const code = await openTv(page, fixture.url);
  const sockets = await fixture.joinPlayers(code, ROOM_NICKNAMES.slice(0, 14));
  const phone = await openPhone(browser, fixture.url, code, LONGEST_NICKNAME);
  try {
    await joinPhone(phone);
    await expect(page.locator('[data-screen="lobby"] [data-player-count]')).toHaveAttribute(
      'data-player-count',
      '15',
    );
    await page.locator('[data-screen="lobby"] .category-option', { hasText: 'Istorija' }).locator('input').uncheck();
    await page.locator('[data-screen="lobby"] .start-button').click();
    await waitForScreen(phone, 'game');
    await phone.locator('[data-screen="game"] .answer-button').first().click();
    sockets[0]!.send({ type: 'answer', index: 0, choice: 0 });
    fixture.clock.advance(QUESTION_MS);
    await waitForScreen(page, 'reveal');
    fixture.clock.advance(REVEAL_MS);
    await waitForScreen(page, 'scoreboard');
    await waitForScreen(phone, 'scoreboard');
    let result = await checkLayout(phone);
    expect(result.problems, formatProblems('phone scoreboard 360x640', result.problems)).toEqual([]);

    fixture.clock.advance(SCOREBOARD_MS);
    await waitForScreen(page, 'question');
    await waitForScreen(phone, 'game');
    fixture.clock.advance(QUESTION_MS);
    await waitForScreen(page, 'reveal');
    fixture.clock.advance(REVEAL_MS);
    await waitForScreen(phone, 'finished');
    result = await checkLayout(phone);
    expect(result.problems, formatProblems('phone finished 360x640', result.problems)).toEqual([]);
  } finally {
    await phone.context().close();
  }
});
