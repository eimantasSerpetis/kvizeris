# R6: UI test automation (S24)

Answer: use **Playwright Test** (`@playwright/test`) as a separate local script (`npm run test:ui`),
start the real server in-process on a free port with a fixture pack, a `FakeClock` and (after a
2-line server option) an injected `random`, and assert **geometry first, pixel baselines second**.
Labels: **[E]** direct from a source I read, **[I]** my inference. A note on method: this run had
no shell tool, so no command was executed; "machine" facts below come from read-only filesystem
probes (`read` on paths: `ENOENT` = absent, `EISDIR` = directory present).

## 1. The options

| Option | Catches | Cannot catch | Install weight | Licence | Win + Node 22 |
|---|---|---|---|---|---|
| `@playwright/test` 1.66.1 | real Chromium layout, screenshots with built-in diff (`toHaveScreenshot`), multi-context (TV + many phones), viewport/media emulation | nothing below the DOM; needs assertions for logic | 5.11 MB + `playwright-core` 14.15 MB unpacked [E]; browsers ~187 MB full + ~114 MB headless shell (Linux x64, 1.63) [E, secondary source] | Apache-2.0 [E] | engines `node >=20` [E]; docs require Windows 11+, Node latest 22.x/24.x/26.x [E] |
| `playwright` (library) driven by vitest | same engine | no runner, no `toHaveScreenshot`; diffing must be hand-rolled (`pngjs` + pixelmatch) | same two packages | Apache-2.0 [E] | same |
| Vitest browser mode (`@vitest/browser` + `@vitest/browser-playwright` + peer `playwright`) | `toMatchScreenshot` visual regression, keeps one runner | browser-mode caveats (sealed module namespaces, blocked dialogs) [E] | 0.72 MB + 61 kB + `playwright` (peer is **not** optional) [E] | MIT + Apache-2.0 [E] | vitest 5.1.2 already in the repo |
| `puppeteer` 26.3.0 | Chromium-only layout and screenshots | no runner, no screenshot comparison, no auto-waiting assertions; Chromium only | 43 kB + `puppeteer-core`/`chromium-bidi`, postinstall downloads Chrome to `~/.cache/puppeteer` [E] | Apache-2.0 [E] | engines `node >=22.12.0` [E]; cache absent here |
| `jsdom` 31.3.0 | DOM structure, event handlers, text | **no layout at all**: README lists "Layout: the ability to calculate where elements will be visually laid out … impacts `getBoundingClientRect()`" as unimplemented, and suggests testing in a browser [E] | 7.07 MB + 20 deps [E] | MIT [E] | engines `^22.22.2 \|\| ^24.15.0 \|\| >=26` [E] |

So jsdom is out for this goal (it cannot see a wrapped name, an overflowing panel or a missing
timer bar), and Puppeteer buys nothing Playwright does not do better here. The real choice is
**Playwright Test** versus **Vitest browser mode with the Playwright provider** — same browser
engine, same Apache-2.0 Chrome build.

## 2. Can Playwright install and launch Chromium on this machine?

**[E] machine facts (read-only probes):**
- `C:\Users\tipoe\AppData\Local\ms-playwright` **exists**, containing `chromium-1248/` (with
  `chrome-win64/`), `ffmpeg-1013/` and `.links/`. `chromium_headless_shell-1248/` and
  `chromium-1259/` are **absent**.
- `node_modules/playwright`, `node_modules/@playwright/test`, `node_modules/puppeteer`,
  `node_modules/jsdom`, `node_modules/@vitest/browser` are **absent**; no global `playwright`
  in `%APPDATA%\npm\node_modules`; no `C:\Users\tipoe\.cache\puppeteer`.
- `C:\Program Files (x86)\Microsoft\Edge\Application` exists, so a system browser is present.
- The Windows version and `node -v` could **not** be read without a shell.

**[E]** revision 1248 with ffmpeg 1013 is exactly `playwright-core` **1.64.0**; 1.66.x wants
chromium/headless-shell 1259 with ffmpeg 1013 (`packages/playwright-core/browsers.json`).
**[I]** A browser install has therefore already run successfully on this machine once, into the
per-user profile cache, which needs no admin rights (the docs put the Windows cache at
`%USERPROFILE%\AppData\Local\ms-playwright`, override `PLAYWRIGHT_BROWSERS_PATH`). Launching is
expected to work; the only unverified blocker is the OS build, since current docs require Windows
11+ and Windows 10 is not supported [E, requirement change in Aug 2025].
**[E]** Headless launches use `chromium-headless-shell` unless a `channel` is set
(`chromium.ts`: no channel + headless → `chromium-headless-shell`; any channel → that channel),
and headless adds `--mute-audio` and `--hide-scrollbars`. **[I]** So the cached full build is
usable only with `channel: 'chromium'`; the plain default needs the headless shell downloaded.

Commands (to be run by the user in the setup slice, not in this run):

```
node -v                 # expect latest 22.x, 24.x or 26.x
npx playwright install --dry-run        # lists revisions and download sizes
npm i -D @playwright/test@1.66.1
npx playwright install chromium --only-shell   # headless shell only, ~114 MB [E, secondary]
# zero-download alternative: pin @playwright/test@1.64.0 and set channel: 'chromium'
```

## 3. Structure: driving a deterministic room against the real server

- **Server in-process.** `createKvizerisServer({ webRoot, questionsDir, fallbackPort, clock,
  questionDurationMs, revealDurationMs, fibRevealDurationMs, scoreboardDurationMs,
  imageReadyTimeoutMs, heartbeatIntervalMs, heartbeatTimeoutMs })` returns `{ server, registry }`
  [E app.ts]. `fallbackPort` is only used when `server.address()` is not an object, so
  `server.listen(0)` then reading `server.address().port` gives a free port. The pages are served
  from `webRoot`, so `webRoot` = `dist/web` and the UI test must run after `npm run build`
  (`build:server` emits `dist/server/*.js`, `build:web` emits `dist/web`) [E tsconfig.server.json,
  vite.config.ts]. Import the built `dist/server/app.js` rather than relying on the runner's TS
  transform.
- **Fixture pack.** Point `questionsDir` at a small fixture folder in `tests/` with **no `image`
  questions**: an image question makes the TV fetch Wikimedia and the round wait for `imageReady`
  [E D033, app.ts].
- **Deterministic time.** `GameClock` is `{ now(), setTimer(cb, ms), clearTimer(h) }`, and the
  whole state machine runs on it [E game.ts]. `tests/game.test.ts` already has the `FakeClock`
  (`set`, `advance` firing due timers) and a `seededRandom`; reuse both [E].
- **Gap to fix in the setup slice.** `RoomRegistryOptions` and `KvizerisServerOptions` expose
  `clock` but **not** `random`, and `createRoom()` builds `new Game({ …, clock })` with no random
  [E rooms.ts], so the S16 shuffle is not controllable through the HTTP server even though the
  spec assumes it is. Two lines (`random?: () => number` passed to `Game`) fix it; otherwise
  assert on the drawn question's text instead of a fixed order.
- **Driving the flow over the UI.** TV at `/` (page sends `host` on open; room code renders in
  `.room-code`, join URL in `.join-url`); phones at `/j/<CODE>` with `#nickname`, `.join-button`;
  then `.mode-button`, `.duration-button`, `.start-button`, `.answer-tile`, fibbage lie/vote
  options, co-host promote on the TV, `.play-again-button` [E tv.ts, phone.ts]. **All screens are
  in the DOM at once** (`<section class="screen question-screen">` etc., toggled with `hidden`),
  so selectors must scope to the visible section, never a bare `.answer-tile`.
- **Determinism levers.** `reducedMotion: 'reduce'` (the views already gate CSS motion and the
  canvas particle layer on `prefers-reduced-motion` [E D031/D036]); headless Chromium already adds
  `--mute-audio`, and the TV's `unlock()` is only a first-click AudioContext resume [E], so the
  Web Audio unlock is silent in headless; wait for `document.fonts.ready` (self-hosted Inter)
  before any screenshot [E vitest docs]; never `waitForTimeout` — wait on text or on hooks. There
  is **no `data-testid` in the views today** (class names + Lithuanian text only, [E]
  tv.ts/phone.ts), so the setup slice should add a handful: `data-screen` on each `<section>`,
  `data-timer` on the timer box, `data-player-name` on `.player-name`, `data-player-count`.

## 4. Geometry guards versus pixel baselines

**Geometry guards first** (no baseline bytes, precise failure messages). All can run inside one
`page.evaluate` with class selectors that exist today:

```js
const guard = await page.evaluate(() => {
  const out = {};
  out.overflow = [...document.querySelectorAll('section:not([hidden])')]
    .filter(s => s.scrollWidth > innerWidth + 1 || s.scrollHeight > innerHeight + 1).length;
  out.clipped = [...document.querySelectorAll('section:not([hidden]) *')]
    .filter(e => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1).length;
  // one-character-per-line wrapping: a name's text must occupy one line box
  out.nameLines = [...document.querySelectorAll('section:not([hidden]) .player-name')].map(el => {
    const r = document.createRange(); r.selectNodeContents(el);
    return r.getClientRects().length;
  });
  const bar = document.querySelector('section:not([hidden]) [data-timer]');
  if (bar) { const b = bar.getBoundingClientRect(); out.timer = { w: b.width, h: b.height }; }
  return out;
});
```

Assertions: `overflow === 0`, `clipped === 0`, every `nameLines` entry `=== 1`, 15 players ⇒ 15
`.player-list li` / `.player-chips li`, 4 classic tiles, up to 16 fibbage vote options, timer bar
width a large fraction of the viewport and height ≥ 8 px. Note the timer is **today** an SVG ring
(`.timer-ring` / `.timer-progress` with `strokeDashoffset`, `createTimer()` in tv.ts) and D048/S26
turn it into a horizontal bar — so the guard must key off a stable `data-*` hook, not `.timer-ring`.

**Pixel baselines second.** `toHaveScreenshot` options are `animations: 'disabled' | 'allow'`,
`caret`, `clip`, `mask`, `scale: 'css' | 'device'`, `stylePath`, `threshold` (default 0.2),
`maxDiffPixels`, `maxDiffPixelRatio`, `timeout` [E Playwright docs]. Snapshots live next to the
test in `<file>-snapshots/<name>-<browser>-<platform>.png`, i.e. a `-win32` suffix here [E], which
is fine because the repo has no CI and only local runs — but baselines will not match on another
OS or after a browser/GPU change, and font rendering is the usual false-positive source [E Vitest
docs]. Vitest's `toMatchScreenshot` does the same work and stores
`__screenshots__/<file>/<name>-<browser>-<platform>.png` [E], so the choice of runner does not
change the baseline story. **[I]** Ship geometry guards first; add pixel baselines for the 5–6
screens only **after** S26 fixes the D048 layout bugs, otherwise the baselines lock the bugs in.

## 5. Where the files live, how big they get, how to update them

- Tests: `tests/ui/*.ui.ts` + `tests/ui/playwright.config.ts`; baselines in Playwright's default
  `tests/ui/<name>.ui.ts-snapshots/*-win32.png`, **committed** [E Playwright docs]. Naming specs
  `*.ui.ts` and setting `testMatch` keeps them out of `vitest run` with no `vitest.config.ts`
  (the repo has none today).
- Size **[I, must be measured]**: a mostly flat-colour 1920x1080 PNG is typically 100–400 kB and a
  390x844 phone screen ~50 kB, so 5 TV + 2 phone baselines ≈ 1–2 MB in git. If that grows, use
  `clip` to snapshot only the risky panel (scoreboard list, fibbage vote grid) instead of the full
  page. Nothing in the repo is gitignored for test output today [E .gitignore], so add
  `test-results/` and `playwright-report/` (the diff images must stay out of git).
- Update on purpose: `npx playwright test --update-snapshots` (Vitest equivalent:
  `vitest --update`), then read the PNG diff in review [E].

## 6. Exact packages and scripts a setup slice would add

- `devDependencies`: `@playwright/test@1.66.1` (brings `playwright@1.66.1` and
  `playwright-core@1.66.1`; ~20 MB unpacked, Apache-2.0) plus `npx playwright install chromium
  --only-shell`; **or** `@playwright/test@1.64.0` + `use: { channel: 'chromium' }` to reuse the
  cached `chromium-1248` with zero browser download. Nothing else: no `pngjs`, no `pixelmatch`,
  no `jsdom`, no `puppeteer`.
- `scripts`: `"pretest:ui": "npm run build"`, `"test:ui": "playwright test -c
  tests/ui/playwright.config.ts"`, `"test:ui:update": "playwright test -c
  tests/ui/playwright.config.ts --update-snapshots"`. `npm test` stays `vitest run`.
- Config: `testMatch: '**/*.ui.ts'`, `use: { headless: true, reducedMotion: 'reduce',
  viewport: { width: 1920, height: 1080 } }`, `expect: { toHaveScreenshot: { animations:
  'disabled', maxDiffPixels: 50, threshold: 0.2, scale: 'css' } }`; per-test
  `page.setViewportSize({ width: 1280, height: 720 })` for the 720p TV pass and `390x844` for
  phones (D048 names 1080p, 720p and a small phone).
- Also: `random?: () => number` through `RoomRegistryOptions` → `KvizerisServerOptions` → `Game`;
  the `data-screen` / `data-timer` / `data-player-name` hooks; `.gitignore` entries for
  `test-results/`, `playwright-report/`; a fixture pack under `tests/fixtures/`.
- Alternative with no new runner: `@vitest/browser@5.1.2` + `@vitest/browser-playwright@5.1.2` +
  `playwright@1.66.1` (~1 MB of MIT glue plus the same 20 MB Playwright packages) and
  `vitest --project ui` with `toMatchScreenshot`. **[I]** Smaller install, more configuration, and
  the diff comparison (`pngjs` + `@blazediff/core`) comes in through `@vitest/browser` rather than
  as a tested-in-repo helper; multi-page TV-plus-15-phones flows with per-project viewports are
  exactly Playwright Test's `projects` and fixtures, and the browser download is identical.

## Sources

- Playwright system requirements (Node 22.x/24.x/26.x, Windows 11+): https://playwright.dev/docs/intro
- Playwright browsers, cache path, `--only-shell`, headless shell: https://playwright.dev/docs/browsers
- Playwright snapshots, `toHaveScreenshot` options, `--update-snapshots`, `-snapshots` dir:
  https://playwright.dev/docs/test-snapshots , https://playwright.dev/docs/api/class-pageassertions
- Playwright emulation (`reducedMotion`, `colorScheme`): https://playwright.dev/docs/emulation
- Playwright licence (Apache-2.0): https://github.com/microsoft/playwright/blob/main/LICENSE
- Chromium headless executable choice and default args (`--mute-audio`):
  https://raw.githubusercontent.com/microsoft/playwright/v1.66.1/packages/playwright-core/src/server/chromium/chromium.ts
- Browser revisions per release: https://raw.githubusercontent.com/microsoft/playwright/v1.66.0/packages/playwright-core/browsers.json
  (also v1.64.0/ and v1.60.0/ of the same file)
- Windows requirement change (Windows 10 dropped):
  https://github.com/microsoft/playwright/commit/69dd0bfd6e342403079c70a1a5f74266f057beed
- Download sizes (~187 MB Chromium, ~114 MB headless shell; Linux x64, 1.63, secondary source):
  https://thepromptshelf.dev/blog/playwright-only-shell-chromium-install-claude-md-2026/
- Package metadata: https://registry.npmjs.org/playwright/latest ,
  https://registry.npmjs.org/playwright-core/latest , https://registry.npmjs.org/puppeteer/latest ,
  https://registry.npmjs.org/jsdom/latest , https://registry.npmjs.org/@vitest/browser/latest ,
  https://registry.npmjs.org/@vitest/browser-playwright/latest
- Vitest browser mode and packages: https://vitest.dev/guide/browser/
- Vitest visual regression (`toMatchScreenshot`, `__screenshots__`, `vitest --update`, caveats):
  https://vitest.dev/guide/browser/visual-regression-testing
- jsdom "Layout" unimplemented, "test it in a browser":
  https://raw.githubusercontent.com/jsdom/jsdom/main/README.md
- Repo evidence: `src/server/app.ts`, `src/server/game.ts` (`GameClock`), `src/server/rooms.ts`
  (`RoomRegistryOptions`, `createRoom`), `tests/game.test.ts` (`FakeClock`, `seededRandom`),
  `src/web/tv/tv.ts` (screens, class names, `createTimer`), `src/web/phone/phone.ts`,
  `package.json`, `.gitignore`, `docs/decisions.md` D046/D048.

## Recommendation

Use `@playwright/test` (Apache-2.0) through a separate `npm run test:ui`, keeping `npm test` as vitest: TV at 1920x1080 and 1280x720, phones at 390x844, the real server in-process on `listen(0)` after `npm run build`, a fixture pack with no image questions, `FakeClock` plus a 2-line `random` option on the server, and `reducedMotion: 'reduce'` with `data-*` hooks instead of sleeps.
Assert geometry first — no overflow, no clipped element, one line box per name, 15 players, timer bar bounding box — then add committed `-win32` pixel baselines for five TV screens and two phone screens after S26 fixes the D048 bugs.
First screens: TV lobby with 15 players and long names, TV question with timer, TV fibbage vote with 16 options, TV scoreboard, TV podium, and the phone answer screen.
The setup slice installs `@playwright/test@1.66.1` plus `npx playwright install chromium --only-shell` (or pins 1.64.0 with `channel: 'chromium'` to reuse the browser already cached in `%LOCALAPPDATA%\ms-playwright`), and adds the server option, the `data-*` hooks and `.gitignore` entries; nothing is added to `dependencies`.
Before that, the user confirms `node -v` shows a supported 22.x/24.x/26.x and `winver` shows Windows 11, since current Playwright releases no longer support Windows 10.

## Machine confirmation (delegator, S25 start)

`node -v` shows v26.14.0 and `cmd /c ver` shows Windows 10.0.26300 (Windows 11), so current Playwright releases are supported. `%LOCALAPPDATA%\ms-playwright` already contains `chromium-1255`, `chromium_headless_shell-1255` and `ffmpeg-1013`, so the `npx playwright install chromium --only-shell` step may be a no-op if the pinned Playwright version expects build 1255.
