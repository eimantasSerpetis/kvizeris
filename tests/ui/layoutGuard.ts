import type { Page } from '@playwright/test';

/**
 * S25 geometry guard (R6): collects layout facts from the visible screen in the page and
 * turns them into readable failure messages. No pixel baselines: overflow, clipped
 * elements, player name line boxes, timer bar bounding box and player count come from
 * real Chromium layout against the built app.
 */
export interface LayoutOverflow {
  kind: 'page' | 'screen';
  axis: 'x' | 'y';
  screen: string;
  actual: number;
  limit: number;
}

export interface LayoutClipped {
  tag: string;
  className: string;
  scrollWidth: number;
  clientWidth: number;
  scrollHeight: number;
  clientHeight: number;
}

export interface LayoutName {
  text: string;
  lines: number;
  width: number;
  height: number;
}

export interface LayoutTimer {
  width: number;
  height: number;
}

export interface LayoutReport {
  viewport: { width: number; height: number };
  screens: string[];
  overflow: LayoutOverflow[];
  clipped: LayoutClipped[];
  names: LayoutName[];
  timers: LayoutTimer[];
  playerCount: string | null;
  playerRows: number;
}

export interface LayoutGuardOptions {
  /** The screen must show a visible `[data-timer]` with a positive bounding box. */
  requireTimer?: boolean;
  /** When set, `[data-player-count]` and `.player-list > li` must match this count. */
  expectedPlayers?: number;
  /** When set, at least this many `[data-player-name]` elements must be visible. */
  minPlayerNames?: number;
}

/**
 * Runs inside the page. Must stay self-contained: Playwright serializes this function,
 * so it cannot reference anything outside its body.
 *
 * Overflow: the document may not scroll horizontally anywhere; on a TV viewport
 * (width >= 1024) the page may not scroll vertically either, and no visible screen root
 * may exceed the viewport on either axis. A phone may scroll vertically (the page has
 * padding), but its visible screen root still has to fit the viewport's height check.
 *
 * Clipped: an element that hides its own overflow (hidden/clip/auto/scroll) while its
 * content is larger than its box. Deliberate truncation (ellipsis, `-webkit-line-clamp`)
 * is not a clipping bug: S26 uses those on purpose for long user text and long votes.
 *
 * Names: every `[data-player-name]` must occupy exactly one line box. A Range over the
 * text contents gives one rect per line; truncated names (`text-overflow: ellipsis`) also
 * emit a second rect on the same line for the clipped remainder, so lines are counted by
 * distinct vertical positions, not by the raw rect count.
 */
export function collectLayoutReport(): LayoutReport {
  const visibleScreens = [
    ...document.querySelectorAll<HTMLElement>('[data-screen]:not([hidden])'),
  ];
  const doc = document.documentElement;
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  const isPhone = viewport.width < 1024;
  const screenLabel = visibleScreens
    .map((screen) => screen.dataset.screen ?? 'unknown')
    .join('+');

  const overflow: LayoutOverflow[] = [];
  if (doc.scrollWidth > viewport.width + 1) {
    overflow.push({
      kind: 'page',
      axis: 'x',
      screen: screenLabel || 'page',
      actual: doc.scrollWidth,
      limit: viewport.width,
    });
  }
  if (!isPhone && doc.scrollHeight > viewport.height + 1) {
    overflow.push({
      kind: 'page',
      axis: 'y',
      screen: screenLabel || 'page',
      actual: doc.scrollHeight,
      limit: viewport.height,
    });
  }
  for (const screen of visibleScreens) {
    const name = screen.dataset.screen ?? 'unknown';
    if (screen.scrollWidth > viewport.width + 1) {
      overflow.push({
        kind: 'screen',
        axis: 'x',
        screen: name,
        actual: screen.scrollWidth,
        limit: viewport.width,
      });
    }
    if (screen.scrollHeight > viewport.height + 1) {
      overflow.push({
        kind: 'screen',
        axis: 'y',
        screen: name,
        actual: screen.scrollHeight,
        limit: viewport.height,
      });
    }
  }

  const clipped: LayoutClipped[] = [];
  for (const screen of visibleScreens) {
    for (const element of screen.querySelectorAll<HTMLElement>('*')) {
      if (element.getClientRects().length === 0) continue;
      // S26: a single-line text field scrolls its own value by design; that is not a
      // clipped panel.
      if (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA') continue;
      const style = window.getComputedStyle(element);
      const clipsX = ['hidden', 'clip', 'auto', 'scroll'].includes(style.overflowX);
      const clipsY = ['hidden', 'clip', 'auto', 'scroll'].includes(style.overflowY);
      if (!clipsX && !clipsY) continue;
      if (style.textOverflow === 'ellipsis') continue;
      const lineClamp = style.getPropertyValue('-webkit-line-clamp');
      if (lineClamp !== '' && lineClamp !== 'none') continue;
      if (
        element.scrollWidth > element.clientWidth + 1 ||
        element.scrollHeight > element.clientHeight + 1
      ) {
        clipped.push({
          tag: element.tagName.toLowerCase(),
          className: typeof element.className === 'string' ? element.className : '',
          scrollWidth: element.scrollWidth,
          clientWidth: element.clientWidth,
          scrollHeight: element.scrollHeight,
          clientHeight: element.clientHeight,
        });
      }
    }
  }

  const nameElements = visibleScreens.flatMap((screen) => [
    ...screen.querySelectorAll<HTMLElement>('[data-player-name]'),
  ]);
  const names: LayoutName[] = nameElements.map((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const rects = [...range.getClientRects()].filter(
      (rect) => rect.width > 0 || rect.height > 0,
    );
    const lines = new Set(rects.map((rect) => Math.round(rect.top))).size;
    const box = element.getBoundingClientRect();
    return {
      text: (element.textContent ?? '').trim(),
      lines,
      width: Math.round(box.width),
      height: Math.round(box.height),
    };
  });

  const timers: LayoutTimer[] = visibleScreens
    .flatMap((screen) => [...screen.querySelectorAll<HTMLElement>('[data-timer]')])
    .map((element) => {
      const box = element.getBoundingClientRect();
      return { width: Math.round(box.width), height: Math.round(box.height) };
    })
    .filter((timer) => timer.width > 0 && timer.height > 0);

  const countElement = visibleScreens
    .flatMap((screen) => [...screen.querySelectorAll<HTMLElement>('[data-player-count]')])
    .at(0);
  const playerCount = countElement?.dataset.playerCount ?? null;
  const playerRows = visibleScreens.reduce(
    (total, screen) => total + screen.querySelectorAll('.player-list > li').length,
    0,
  );

  return {
    viewport,
    screens: visibleScreens.map((screen) => screen.dataset.screen ?? 'unknown'),
    overflow,
    clipped,
    names,
    timers,
    playerCount,
    playerRows,
  };
}

/** Readable, per-problem messages; an empty array means the layout guard passed. */
export function layoutProblems(report: LayoutReport, options: LayoutGuardOptions = {}): string[] {
  const problems: string[] = [];
  const screenLabel = report.screens.length > 0 ? report.screens.join('+') : 'no visible screen';
  const viewport = `${report.viewport.width}x${report.viewport.height}`;

  for (const entry of report.overflow) {
    const axis = entry.axis === 'x' ? 'width' : 'height';
    const where = entry.kind === 'page' ? 'the page' : `screen "${entry.screen}"`;
    problems.push(
      `${where} overflows the ${viewport} viewport on ${axis}: ${entry.actual}px > ${entry.limit}px (visible screens: ${screenLabel})`,
    );
  }
  for (const item of report.clipped) {
    const label = item.className === '' ? `<${item.tag}>` : `<${item.tag} class="${item.className}">`;
    problems.push(
      `clipped element ${label}: content ${item.scrollWidth}x${item.scrollHeight}px exceeds its ${item.clientWidth}x${item.clientHeight}px box (visible screens: ${screenLabel})`,
    );
  }
  for (const name of report.names) {
    if (name.lines !== 1) {
      problems.push(
        `player name "${name.text}" occupies ${name.lines} line box(es) instead of 1 (box ${name.width}x${name.height}px on ${screenLabel})`,
      );
    }
  }
  if (options.requireTimer) {
    if (report.timers.length === 0) {
      problems.push(
        `missing timer: no visible [data-timer] element with a bounding box on ${screenLabel}`,
      );
    } else {
      // S26 (R6 section 4): on a TV the timer is the D048 horizontal bar spanning the
      // screen, so it must cover at least half the viewport width. The phone's timer is
      // still its seconds text, so it only needs a readable box. Every timer is checked.
      const minWidth = report.viewport.width >= 1024 ? Math.round(report.viewport.width * 0.5) : 8;
      for (const timer of report.timers) {
        if (timer.width < minWidth || timer.height < 8) {
          problems.push(
            `timer bounding box is too small: ${timer.width}x${timer.height}px on ${screenLabel} (expected at least ${minWidth}x8px)`,
          );
        }
      }
    }
  }
  if (options.expectedPlayers !== undefined) {
    if (report.playerCount !== String(options.expectedPlayers)) {
      problems.push(
        `player count hook shows "${report.playerCount ?? 'missing'}" instead of ${options.expectedPlayers} on ${screenLabel}`,
      );
    }
    if (report.playerRows !== options.expectedPlayers) {
      problems.push(
        `player list has ${report.playerRows} rows instead of ${options.expectedPlayers} on ${screenLabel}`,
      );
    }
  }
  if (options.minPlayerNames !== undefined && report.names.length < options.minPlayerNames) {
    problems.push(
      `expected at least ${options.minPlayerNames} [data-player-name] elements, found ${report.names.length} on ${screenLabel}`,
    );
  }
  return problems;
}

/** Waits for the self-hosted font, then runs the layout guard on the current screen. */
export async function checkLayout(
  page: Page,
  options: LayoutGuardOptions = {},
): Promise<{ report: LayoutReport; problems: string[] }> {
  await page.evaluate(() => document.fonts.ready);
  const report = await page.evaluate(collectLayoutReport);
  return { report, problems: layoutProblems(report, options) };
}

/** `expect(problems).toEqual([])` with the readable messages attached to the failure. */
export function formatProblems(label: string, problems: readonly string[]): string {
  return `${label} layout guard failed:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`;
}
