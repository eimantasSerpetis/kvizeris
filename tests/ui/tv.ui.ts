import { checkLayout, formatProblems } from './layoutGuard.js';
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
import type { Page } from '@playwright/test';

const PLAYERS = ROOM_NICKNAMES.length; // 15

async function setupRoom(
  page: Page,
  fixture: Fixture,
  nicknames: readonly string[] = ROOM_NICKNAMES,
): Promise<JoinedPlayer[]> {
  const code = await openTv(page, fixture.url);
  const players = await fixture.joinPlayers(code, nicknames);
  await expect(page.locator('[data-screen="lobby"] [data-player-count]')).toHaveAttribute(
    'data-player-count',
    String(nicknames.length),
  );
  return players;
}

/** Classic start with only Geografija ticked, so every question is multiple choice (4 tiles). */
async function startClassicGeografija(page: Page): Promise<void> {
  const istorija = page.locator('[data-screen="lobby"] .category-option', { hasText: 'Istorija' });
  await istorija.locator('input').uncheck();
  await page.locator('[data-screen="lobby"] .start-button').click();
  await waitForScreen(page, 'question');
}

async function startFibbage(page: Page): Promise<void> {
  await page.locator('[data-screen="lobby"] .mode-button', { hasText: 'Fibbage' }).click();
  await page.locator('[data-screen="lobby"] .start-button').click();
  await waitForScreen(page, 'lie');
}

/** 15 distinct lies, each within the 80-character server limit and none equal to a truth. */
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
  // S26: a 40-character single word must wrap inside a tile instead of overflowing it.
  'NepaprastaiIlgasVienoZodzioMeloTekstasBeTarpu',
  'Tenenys',
  'Labai ilgas melas apie upę, kuri teka per visą Lietuvą ir kurią žino visi',
  'Trumpas',
];

async function enterVoteScreen(page: Page, players: JoinedPlayer[]): Promise<void> {
  await startFibbage(page);
  players.forEach((player, index) => {
    player.send({ type: 'lie', index: 0, text: LIES[index % LIES.length] });
  });
  await waitForScreen(page, 'vote');
}

test('TV lobby lists 15 players and their count', async ({ page, fixture }) => {
  await setupRoom(page, fixture);
  await expect(page.locator('[data-screen="lobby"] .player-list > li')).toHaveCount(PLAYERS);
  await expect(page.locator('[data-screen="lobby"] [data-player-name]')).toHaveCount(PLAYERS);
  await expect(page.locator('[data-player-count]')).toHaveAttribute(
    'data-player-count',
    String(PLAYERS),
  );
});

test('TV lobby with 15 long names fits 1920x1080', async ({ page, fixture }) => {
  await setupRoom(page, fixture);
  const { problems } = await checkLayout(page, {
    expectedPlayers: PLAYERS,
    minPlayerNames: PLAYERS,
  });
  expect(problems, formatProblems('TV lobby 1920x1080', problems)).toEqual([]);
});

test('TV lobby with 15 long names fits 1280x720', async ({ page, fixture }) => {
  await setupRoom(page, fixture);
  await page.setViewportSize({ width: 1280, height: 720 });
  const { problems } = await checkLayout(page, {
    expectedPlayers: PLAYERS,
    minPlayerNames: PLAYERS,
  });
  expect(problems, formatProblems('TV lobby 1280x720', problems)).toEqual([]);
});

test('TV classic question with timer fits 1920x1080', async ({ page, fixture }) => {
  await setupRoom(page, fixture);
  await startClassicGeografija(page);
  await expect(page.locator('[data-screen="question"] .answer-tile')).toHaveCount(4);
  const { report, problems } = await checkLayout(page, {
    requireTimer: true,
    minPlayerNames: PLAYERS,
  });
  expect(report.timers.length).toBeGreaterThan(0);
  expect(problems, formatProblems('TV classic question 1920x1080', problems)).toEqual([]);
});

test('TV classic question with timer fits 1280x720', async ({ page, fixture }) => {
  await setupRoom(page, fixture);
  await startClassicGeografija(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  const { problems } = await checkLayout(page, {
    requireTimer: true,
    minPlayerNames: PLAYERS,
  });
  expect(problems, formatProblems('TV classic question 1280x720', problems)).toEqual([]);
});

test('TV fibbage vote with 16 options fits 1920x1080', async ({ page, fixture }) => {
  const players = await setupRoom(page, fixture);
  await enterVoteScreen(page, players);
  await expect(page.locator('[data-screen="vote"] .answer-tile')).toHaveCount(16);
  const { problems } = await checkLayout(page, { requireTimer: true });
  expect(problems, formatProblems('TV fibbage vote 1920x1080', problems)).toEqual([]);
});

test('TV fibbage vote with 16 options fits 1280x720', async ({ page, fixture }) => {
  const players = await setupRoom(page, fixture);
  await enterVoteScreen(page, players);
  await page.setViewportSize({ width: 1280, height: 720 });
  const { problems } = await checkLayout(page, { requireTimer: true });
  expect(problems, formatProblems('TV fibbage vote 1280x720', problems)).toEqual([]);
});

test('TV fibbage reveal with 16 options fits 1920x1080', async ({ page, fixture }) => {
  const players = await setupRoom(page, fixture);
  await enterVoteScreen(page, players);
  fixture.clock.advance(QUESTION_MS);
  await waitForScreen(page, 'fibreveal');
  await expect(page.locator('[data-screen="fibreveal"] .fib-option')).toHaveCount(16);
  const { problems } = await checkLayout(page);
  expect(problems, formatProblems('TV fibbage reveal 1920x1080', problems)).toEqual([]);
});

test('TV fibbage reveal with 16 options fits 1280x720', async ({ page, fixture }) => {
  const players = await setupRoom(page, fixture);
  await enterVoteScreen(page, players);
  fixture.clock.advance(QUESTION_MS);
  await waitForScreen(page, 'fibreveal');
  await page.setViewportSize({ width: 1280, height: 720 });
  const { problems } = await checkLayout(page);
  expect(problems, formatProblems('TV fibbage reveal 1280x720', problems)).toEqual([]);
});

test('TV scoreboard fits 1920x1080 with 15 players', async ({ page, fixture }) => {
  const players = await setupRoom(page, fixture);
  await startClassicGeografija(page);
  players[0].send({ type: 'answer', index: 0, choice: 0 });
  players[1].send({ type: 'answer', index: 0, choice: 1 });
  await expect(page.locator('[data-screen="question"] .answered-count')).toHaveText(
    `Atsakė 2 iš ${PLAYERS}`,
  );
  fixture.clock.advance(QUESTION_MS);
  await waitForScreen(page, 'reveal');
  fixture.clock.advance(REVEAL_MS);
  await waitForScreen(page, 'scoreboard');
  await expect(page.locator('[data-screen="scoreboard"] .scoreboard-row')).not.toHaveCount(0);
  const { problems } = await checkLayout(page);
  expect(problems, formatProblems('TV scoreboard 1920x1080', problems)).toEqual([]);
});

test('TV scoreboard fits 1280x720 with 15 players', async ({ page, fixture }) => {
  const players = await setupRoom(page, fixture);
  await startClassicGeografija(page);
  players[0].send({ type: 'answer', index: 0, choice: 0 });
  await expect(page.locator('[data-screen="question"] .answered-count')).toHaveText(
    `Atsakė 1 iš ${PLAYERS}`,
  );
  fixture.clock.advance(QUESTION_MS);
  await waitForScreen(page, 'reveal');
  fixture.clock.advance(REVEAL_MS);
  await waitForScreen(page, 'scoreboard');
  await page.setViewportSize({ width: 1280, height: 720 });
  const { problems } = await checkLayout(page);
  expect(problems, formatProblems('TV scoreboard 1280x720', problems)).toEqual([]);
});

/**
 * Answers every player at a different fake time (1 s apart, round-robin choices), waiting
 * for the TV's progress count after each frame. That makes the scores deterministic and
 * distinct, so the podium shows a realistic top three while the standings list has 15 rows.
 */
async function answerStaggered(
  page: Page,
  fixture: Fixture,
  players: JoinedPlayer[],
  questionIndex: number,
): Promise<void> {
  for (let index = 0; index < players.length; index += 1) {
    players[index].send({ type: 'answer', index: questionIndex, choice: index % 4 });
    await expect(
      page.locator('[data-screen="question"] .answered-count'),
      `waiting for answer ${index + 1}/${players.length}`,
    ).toHaveText(`Atsakė ${index + 1} iš ${players.length}`);
    if (index < players.length - 1) fixture.clock.advance(1000);
  }
}

async function playClassicToPodium(
  page: Page,
  fixture: Fixture,
  players: JoinedPlayer[],
): Promise<void> {
  await startClassicGeografija(page);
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
}

test('TV podium fits 1920x1080 with 15 players', async ({ page, fixture }) => {
  const players = await setupRoom(page, fixture);
  await playClassicToPodium(page, fixture, players);
  const { problems } = await checkLayout(page);
  expect(problems, formatProblems('TV podium 1920x1080', problems)).toEqual([]);
});

test('TV podium fits 1280x720 with 15 players', async ({ page, fixture }) => {
  const players = await setupRoom(page, fixture);
  await playClassicToPodium(page, fixture, players);
  await page.setViewportSize({ width: 1280, height: 720 });
  const { problems } = await checkLayout(page);
  expect(problems, formatProblems('TV podium 1280x720', problems)).toEqual([]);
});
