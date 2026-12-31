# Kvizeris — development guide

Technical reference for developers. The user-facing README is in Lithuanian at the project
root; this file keeps the engineering details.

## Overview

Kvizeris is a local-network party quiz game. The main game view runs in a browser on a TV
(or a PC on HDMI); players join from their phones with a QR code or a 4-character room code.
UI text and questions are Lithuanian; code, comments and docs are English.

The game works without internet at run time. The only exception is image questions, whose
picture is loaded on demand from its source URL by the TV (see [Image questions](#image-questions)).

## Features

- **Rooms** — 4-character code from an unambiguous alphabet, QR code on the TV, up to 15
  players, nickname + avatar (5 hues x 3 shapes), reconnect, join by LAN IP.
- **Classic mode** — multiple choice and true/false questions, server-side timer,
  speed-based scoring (500-1000 points), reveal, scoreboard with rank arrows, final podium,
  play again in the same room.
- **Fibbage-style mode** — everyone writes a lie, all answers are shown anonymously, vote for
  the truth; truth +1000, +500 to the lie's author for every vote it got.
- **Lobby options** — mode, round duration (10/20/30/45 s), categories.
- **Juice** — canvas 2D particles (confetti, timer sparks, podium strips, lobby shapes,
  capped at 200, off under `prefers-reduced-motion`), fully synthesized Web Audio cues with a
  persisted mute toggle (no audio files), livelier transitions, playful Lithuanian copy.
- **Image questions** — the TV fetches the image when the question opens; the round timer
  starts only after the TV reports the image loaded and painted (12 s server fallback).
- **Question library** — 10 categories x 600 Lithuanian questions (360 `multiple_choice`,
  120 `true_false`, 120 `fibbage`) plus image questions, all validated against a JSON Schema.
- **Authoring CLI** — validate packs and generate new questions with an OpenAI-compatible
  chat API (`npm run questions:check`, `npm run questions:ai`), with token/cost logging.
- **Hardening** — server authority (scoring, timing, correct answers and game state never
  live on the phones), input validation, 10 s WebSocket heartbeat that drops silent sockets.
- **Server restart from the TV** — a small `Perkrauti serverį` control with a confirmation
  step on the TV lobby only; the server clears every room and re-executes itself (D051).

## Requirements

- Node.js 20 or newer (developed on Node 26)
- A modern browser for the TV view and for the phones, on the same LAN / Wi-Fi
- Internet on the host only when playing **image questions**

## Running the server

```bash
npm install
npm run build
PORT=3000 node dist/server/main.js
```

PowerShell:

```powershell
$env:PORT=3000; node dist/server/main.js
```

The server prints the join URLs, for example:

```
Kvizeris server listening on port 3000
Join URL: http://192.168.0.24:3000/
```

- **TV view:** `http://localhost:3000/` (on the host PC) or the LAN URL above
- **Phones:** scan the QR code on the TV, or open `http://<lan-ip>:3000/j/<CODE>`

`npm run dev` builds and starts the server in one step. The default port is 3000.

### Restarting the server from the TV

The TV lobby carries a small `Perkrauti serverį` button for error recovery (S33, D051).
It is only on the lobby screen, not on gameplay screens, and it asks for confirmation first
(`Tikrai perkrauti serverį?` with `Taip, perkrauti` / `Atšaukti`). The server accepts the
`restartServer` frame from a TV/host socket only; the same frame from a phone (including
the co-host's phone) is ignored silently.

On confirmation the server performs a hard restart:

1. clears every room, its players and the sockets attached to them;
2. spawns a detached copy of itself — the same Node binary, the same script arguments, the
   same environment and inherited stdio — so the new process reads `PORT` again and binds
   the same port once the old process exits;
3. exits the current process. Nothing is written to disk, there is no process manager
   (D051: no pm2/nodemon), and the room code is fresh (D039: no persistence).

If the spawn fails (a synchronous error or an async spawn `error` event), the server logs
the error and keeps the current process running with its rooms already cleared.

What connected clients see:

- **TV** — its socket drops with the old process; the TV reconnects by itself (it retries
every 1.5 s), sends `host` again and lands on the home/lobby screen of the new process with
a new room code and QR. No reload is needed; any running game is gone.
- **Phones** — their socket drops too; a phone tries to rejoin the old room code, the new
process answers `room_not_found`, and the phone shows `Kambarys nerastas` on the join
form. Players must scan the new QR code or open the new room code URL to join the fresh
room.

### Manual check (restart from the TV)

The hard restart was verified end to end on Windows with the built server on a spare port
(`PORT=3999 node dist/server/main.js`): a `host` socket sent `restartServer`, the old
process exited, the detached child printed a second `Kvizeris server listening on port 3999`
and `/api/info` answered again with `"roomCode": null`. To repeat by hand:

1. Start the server (`npm run dev`) on the host and open the TV view from a second device;
   note the room code.
2. Click `Perkrauti serverį`, then `Taip, perkrauti`.
3. The terminal prints a new `Kvizeris server listening on port ...` line, the TV comes
   back on a different 4-character room code, `http://<lan-ip>:3000/api/info` answers
   `"roomCode": null`, and a phone from the old room shows `Kambarys nerastas`.

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Build and start the server |
| `npm run build` | Build the server (`tsc`) and the web views (`vite`) into `dist/` |
| `npm run typecheck` | Type-check everything with no emit |
| `npm test` | Run the Vitest suite (Node only, no browser needed) |
| `npm run test:ui` | Build, then run the Playwright UI suite in `tests/ui/` against the real server |
| `npm run test:ui:update` | Same, updating committed pixel baselines (once they exist) |
| `npm run validate:questions` | Validate every pack in `data/questions/` against the schema (ajv, draft 2020-12) |
| `npm run questions:check -- <path>` | Validate one pack: schema plus cross-field rules; exit 1 with field paths on error |
| `npm run questions:ai -- --pack <pack> --category <slug> --count <n> [--type <t>] [--difficulty <d>] [--label <label>]` | Ask an LLM for new questions, validate them, append to `data/questions/<pack>.json`, log tokens and cost |

`questions:ai --help` prints the full usage.

## Configuration

Copy `.env.example` to `.env` (gitignored) and fill in the values. Only the dev-time
authoring CLI reads them; the game server never uses the key and never calls the internet at
run time.

| Variable | Meaning |
|---|---|
| `LLM_API_KEY` | API key for the chat completions endpoint (`OPENROUTER_API_KEY` is also accepted) |
| `LLM_BASE_URL` | Base URL, default `https://openrouter.ai/api/v1` |
| `LLM_MODEL` | Model name, default `deepseek/deepseek-v4.1-flash-1214` |

Every `questions:ai` call appends one JSON line to `logs/questions-ai.jsonl` (gitignored)
with the messages, the reply, token usage, cost (when the provider returns it), kept/dropped
counts and drop reasons. The CLI prints the per-call tokens/cost and the cumulative logged
cost after each run.

## UI tests

The browser layout guards live in `tests/ui/` and run with their own script so a normal
`npm test` keeps working without a browser installed:

```bash
npx playwright install chromium --only-shell   # once on the dev machine only
npm run test:ui                                 # pretest:ui runs npm run build first
npm run test:ui:update                          # update pixel baselines on purpose
```

- `@playwright/test` (pinned 1.65.1, devDependency only) matches the cached Chromium build
  `1255` in `%LOCALAPPDATA%\ms-playwright`; browsers are a dev-machine install, the game
  still makes no external requests at run time.
- `npm run test:ui` runs `playwright test -c tests/ui/playwright.config.ts`. The specs are
  `tests/ui/*.ui.ts`; `testMatch` keeps them out of `vitest run`.
- Every test starts the built server (`dist/server/app.js`, so `npm run build` runs first)
  in-process on port 0 with the fixture pack `tests/fixtures/questions/lt-basics.json` (no
  image questions), an injected `FakeClock` and a seeded `random`, so rounds are
  deterministic and no test sleeps or waits on wall-clock time.
- Pages run headless with `reducedMotion: 'reduce'`. The TV is checked at 1920x1080 and
  1280x720; phones at 390x844.
- Geometry guards (`tests/ui/layoutGuard.ts`) fail on overflow, unintended clipping, a
  player name with more than one line box, a missing timer bounding box or a wrong player
  count. They key off `data-screen`, `data-timer`, `data-player-name` and `data-player-count`
  hooks in the views, not class names or Lithuanian text.
- Guards that expose the known D048 layout bugs are marked `test.fail()` with their B-ids
  (B073/B074/B075, S26): the suite passes now, and when S26 fixes the layout those tests
  report "passed unexpectedly" so S26 removes the annotations. Pixel baselines are added
  after S26 with `npm run test:ui:update`; Playwright writes them next to the spec in
  `tests/ui/*-snapshots/`, and `test-results/` and `playwright-report/` stay gitignored.

## Question packs

- One JSON file per pack in `data/questions/<pack>.json`, each with `schemaVersion: 1`,
  a `pack` slug, a `categories` map (slug to Lithuanian label) and a `questions` array.
- Schema: `schemas/question-pack.v1.schema.json` (JSON Schema draft 2020-12).
- Question fields:
  - `id` — slug, unique in the pack
  - `category` — a key of the pack's `categories` map
  - `difficulty` — `easy` | `medium` | `hard`
  - `type` — `multiple_choice` | `true_false` | `fibbage` | `image` | `audio`
  - `prompt` — Lithuanian, one short sentence; `fibbage` prompts contain `___`
  - `answers` — non-empty array; `answers[0]` is the correct answer for classic types,
    fibbage accepts any entry as truth
  - `choices` — 4 distinct choices for `multiple_choice`; `["Tiesa", "Netiesa"]` for
    `true_false`; absent for `fibbage`
  - `media` — for `image`: `image` (absolute `https://` URL) and `alt` (Lithuanian text)
  - `source` — `text` (short, honest), optional `url` and `license`; required for `image`
    questions with the Wikimedia Commons author, file page and licence
- Current packs: `geografija`, `istorija`, `gamta`, `mokslas`, `kultura`, `lietuva`,
  `sportas`, `menas`, `kinas`, `pasaulis`.

### Image questions

No image files are stored in the project. An image question carries the URL of its picture
on Wikimedia Commons (a 1280 px thumbnail); the TV loads it when the question opens and the
round timer starts only after the TV reports that the image was loaded and painted. If the
image fails to load, the TV shows `Nuotrauka neįkelta` and the round continues. Phones never
receive the image or its URL.

## Project structure

```
src/server/        HTTP + WebSocket server (node:http + ws)
  app.ts           HTTP routes, static files, WebSocket upgrade, heartbeat, respawn
  game.ts          Pure game state machine (classic + fibbage), injected clock and random
  rooms.ts         Room registry: players, host sockets, frame dispatch, clearRooms
  questions.ts     Pack loader for the server
  socketHub.ts     Per-socket frame routing and validation
  lan.ts, paths.ts, roomCode.ts, nickname.ts, identity.ts
src/shared/        protocol.ts: message types and shared constants
src/web/           Browser views
  tv/              TV view (host screen, lobby options, question, reveal, podium)
  phone/           Phone view (join, lobby waiting, answers, lie/vote, own result)
  shared/          sound.ts (Web Audio cues), particles.ts (canvas effects), socket.ts, ...
  style.css        R5 palette tokens, layouts, motion behind prefers-reduced-motion
scripts/           Dev-time authoring CLI (questions.mjs)
schemas/           JSON Schema for question packs
data/questions/    Question packs (one JSON file per category)
tests/             Vitest unit and WebSocket integration tests
docs/              Process, decisions, slice specs, research notes, reviews, backlog
```

## Documentation

| Path | Purpose |
|---|---|
| `README.md` | User-facing guide in Lithuanian |
| `docs/process.md` | Workflow: slices, pipeline, batching, commit handoff |
| `docs/decisions.md` | Project decisions D001-D044 with status |
| `docs/slices/` | One spec per slice (S00-S13 done, S14-S23 planned) |
| `docs/research/` | Research notes: stack, question format, models, images, style guide |
| `docs/reviews/` | Per-slice review findings and resolutions |
| `docs/backlog.md` | Small fixes waiting for a batch |
| `AGENTS.md` | Working rules for the delegator and subagents |

## Status

Slices S00-S13 are implemented: skeleton, lobby, classic round loop, scoreboard and podium,
look and polish, game options, sound and timer warning, fibbage-style mode, juice pass,
authoring CLI, seed question packs, image questions.

Planned next (specs in `docs/slices/`): backlog batches (S14, S15), random draw with
difficulty and question-count options (S16), recent-questions memory (S17), co-host on the
phone (S18), question text on phones (S19), fibbage image questions (S20), image question
generator (S21), image content (S22), fibbage tone refresh (S23). Audio questions and a
music mode are planned later.

## Credits

- Inter font, bundled via `@fontsource/inter` (SIL Open Font License 1.1)
- Image question photos come from Wikimedia Commons; author and licence are recorded in each
  question's `source` block
