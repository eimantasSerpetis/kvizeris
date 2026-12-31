import { expect, test } from '@playwright/test';
import { collectLayoutReport, formatProblems, layoutProblems } from './layoutGuard.js';

/**
 * S25 acceptance 4: a deliberate long nickname (and a missing timer) must make the layout
 * guard fail with a readable message. This test is NOT `test.fail()`: it proves the guard
 * itself catches the reported bug class.
 */
test('layout guard fails with readable messages for a vertical long nickname and a missing timer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.setContent(`<!doctype html>
    <html lang="lt">
      <head>
        <style>
          body { margin: 0; background: #0e1b2a; color: #f5f7fa; font-family: sans-serif; }
          [data-screen] { display: flex; flex-direction: column; height: 100vh; padding: 24px; }
          .narrow-name {
            display: inline-block;
            width: 1.2ch;
            overflow-wrap: anywhere;
            font-size: 28px;
            font-weight: 700;
          }
        </style>
      </head>
      <body>
        <section data-screen="lobby">
          <ul class="player-list">
            <li><span data-player-name class="narrow-name">BartolomeušasIlgas</span></li>
            <li><span data-player-name>Jonas</span></li>
          </ul>
        </section>
      </body>
    </html>`);

  const report = await page.evaluate(collectLayoutReport);
  const problems = layoutProblems(report, { requireTimer: true });
  const summary = formatProblems('synthetic lobby with a long nickname', problems);

  expect(
    problems.some(
      (problem) => problem.includes('player name "BartolomeušasIlgas"') && problem.includes('line box'),
    ),
    `expected a readable long-nickname message, got:\n${summary}`,
  ).toBe(true);
  expect(problems.some((problem) => problem.includes('missing timer'))).toBe(true);
  expect(report.names).toHaveLength(2);
  expect(report.names[0]?.lines).toBeGreaterThan(1);
  expect(summary).toContain('BartolomeušasIlgas');
});
