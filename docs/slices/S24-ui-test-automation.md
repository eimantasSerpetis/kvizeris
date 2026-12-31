# S24: Research — UI test automation

## Goal

Find out how to catch UI breakage early with automated browser screenshots of the TV and
phone views, so layout bugs (a name wrapping one character per line, a timer that is easy to
miss, a panel overflowing 1080p) fail a check instead of surfacing in a play test. One
`researcher` run writes `docs/research/R6-ui-testing.md`; the user decides on the
dependency before any setup slice starts.

## Project constraints the research must respect

- No internet at run time for the game: browsers or tools downloaded at install time on the
  dev machine are fine, the running game must still make no external requests.
- Small hobby project: every new dev dependency must justify its size, download and licence.
- The UI is two browser views served from one local server: TV view (`/tv` or the root TV
  page) and phone view, driven by WebSocket frames from the authoritative server.
- Tests run locally with `npm test` today (vitest, Node, no DOM). The server already
  accepts an injected `clock` and an injected `random`, a pack folder and heartbeat/timeout
  options, so a browser test can drive a deterministic room against a real server.
- Screenshots have to stay small in git; the repo has no CI, only local runs.

## Tasks

Each task is one `researcher` run.

### R6: UI screenshot automation, `docs/research/R6-ui-testing.md`

- Compare the realistic options: Playwright (`@playwright/test`), Playwright as a library
  driven from vitest, Puppeteer, and a DOM/jsdom-level test. For each: what it can and
  cannot catch, install footprint (package size and browser download), licence, and whether
  it works on Windows with Node 22.
- Can Playwright install and launch Chromium on this machine (Windows, no CI, maybe no
  admin rights)? Name the exact commands and the cache location.
- How to structure screenshot tests for this repo: start the real server on a free port
  with a fixture question pack and an injected clock/random, open a TV page at 1920x1080
  and one or more phone pages at 390x844 (or similar), drive a full room flow over the UI
  (start game, answer, fibbage lie/vote, co-host promote, scoreboard, podium), take
  screenshots, and compare against committed baselines.
- How to make it deterministic and non-flaky: fixed clock/random, disabling animations and
  the Web Audio unlock, waiting on `data-*` hooks or text instead of sleeps, tolerances for
  screenshot diffs, and whether screenshots should be compared pixel-wise or only for
  overflow/clipping assertions (e.g. no element wider than the viewport, no vertical
  single-character wrapping, computed bounding boxes).
- What a "layout guard" assertion could look like without pixel baselines: detect scroll
  overflow, clipped text, element count, line count per name, timer bar geometry.
- Where screenshots and baselines live (`tests/ui/`, `docs/reviews/` or similar), how big
  they are, and how to update baselines on purpose.
- Recommendation in at most five lines: one tool, how the tests run (`npm run test:ui` or
  inside `npm test`), the minimum set of screens to cover first, and whether pixel
  baselines or geometry assertions should come first. A `proposed` decision entry for
  `docs/decisions.md` (the delegator writes it).

## Acceptance

- `docs/research/R6-ui-testing.md` exists, has sources, and ends with a recommendation in
  at most five lines.
- The note answers every task bullet, including the install/launch check on this machine,
  and lists the exact packages and scripts the setup slice would add.
- No dependency is added and no application file changes in this slice.

## OUT OF SCOPE

Installing the tool, writing UI tests, fixing the reported UI bugs (S26), content work.

## RETURN

`AGENTS.md` result format.
