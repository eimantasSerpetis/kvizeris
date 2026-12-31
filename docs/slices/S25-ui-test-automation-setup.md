# S25: UI test automation setup

## Goal

Add the browser test harness the S24 research recommends, with the minimum first set of
tests that already guards the reported layout failures: a TV view at 1920x1080 and phone
views at a phone size, driven against the real server with an injected clock and random,
failing on overflow, vertical single-character text wrapping, or a missing timer bar.

## Scope

`package.json` (devDependencies and scripts named in `docs/research/R6-ui-testing.md`),
`tests/ui/` (new browser tests and fixtures), `vite.config.ts` or a new test config,
`src/web/tv/tv.ts` and `src/web/phone/phone.ts` (only `data-*` test hooks or
`aria`-visible labels if the research says they are needed), `docs/development.md`,
`.gitignore` (browser cache and screenshot artifacts only).

## Inputs

- `docs/research/R6-ui-testing.md` and the accepted decision for it in `docs/decisions.md`.
- `docs/slices/S24-ui-test-automation.md`.
- Current server test hooks: `createKvizerisServer` (`webRoot`, `questionsDir`,
  `clock`, `random`, heartbeat options, `imageReadyTimeoutMs`), fixture pack
  `tests/fixtures/questions/lt-basics.json`.

## Constraints

- Follow the recommendation in R6; add no other dependency.
- Browsers are installed at setup time on the dev machine; the running game still makes no
  external requests, and a normal `npm test` keeps working if the browser is not installed
  (the UI suite skips with a clear message or runs under its own script as R6 decides).
- Tests must be deterministic: injected clock and random, no arbitrary sleeps, animations
  and audio disabled or settled before a screenshot/assertion.
- Screenshots, if kept, go in the location R6 names and stay small.
- Document the run and baseline-update commands in `docs/development.md`.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build` exit 0.
2. The new browser suite runs and passes locally with the command R6 names.
3. At least these cases are covered: TV lobby with 15 players, TV classic question with
   timer, TV fibbage vote/reveal, TV podium, phone answer screen, phone co-host lobby.
4. A deliberate long nickname (or a temporary CSS change) makes the layout guard fail with
   a readable message, proving the guard catches the reported bug class.

## OUT OF SCOPE

Fixing the UI bugs themselves (S26), new game features, content.

## RETURN

`AGENTS.md` result format with the added packages, scripts and commands.
