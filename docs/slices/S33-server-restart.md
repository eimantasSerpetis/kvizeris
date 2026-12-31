# S33: Restart the server from the TV screen

## Goal

An error-recovery control on the TV that restarts the server process so a stuck or broken
game state can be cleared without walking to the host PC and restarting it by hand.

## Scope

`src/server/main.ts`, `src/server/app.ts` (only if a restart seam is needed),
`src/web/tv/tv.ts`, `src/web/style.css`, `tests/`, `tests/ui/`, `docs/development.md`.

## Inputs

- `docs/decisions.md` D051 (proposed, to confirm: hard process restart vs soft state
  reset), D040, D049.
- Current server entry `src/server/main.ts` (reads `PORT`, builds `createKvizerisServer`,
  listens on `0.0.0.0`), `createKvizerisServer` in `src/server/app.ts`, dev script
  `npm run dev` (`npm run build && node dist/server/main.js`).

## Constraints

- **Control.** A restart control on the TV lobby screen (small, clearly labelled, e.g.
  `Perkrauti serverį`), not on gameplay screens where it can be hit by mistake. It is
  available from the TV socket only (host); ignore it from phones. A confirmation step
  before restarting is recommended (state the choice).
- **Behaviour (hard restart, the option recommended in D051).** On request the server
  clears its rooms (as the process would), then re-executes itself: `child_process.spawn`
  the same Node binary with the same script and env, detached, inheriting stdio, then exit
  the current process so the new one binds the same port. The TV page reconnects to the
  new process on its own (new room, home screen) — reload the TV page or reconnect the
  socket when the connection drops and comes back. Must work on Windows and when the
  server was started from `npm run dev` / `node dist/server/main.js`.
- **Port and state.** The new process reads `PORT` again; the room code is fresh (no
  persistence, per D039); nothing is written to disk by the restart.
- **Failure path.** If the respawn fails, the server logs an error and keeps running
  (do not exit into a dead state). The restart is refused (or ignored) while a game is in
  a phase where a hard exit would be surprising only if the user decided so — default:
  allow it any time from the TV with the confirmation.
- **No new dependency.** Do not add a process manager (no pm2/nodemon). Keep the game's
  no-internet-at-runtime rule. List new Lithuanian strings in the result; document the
  button's behaviour in `docs/development.md`.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build`, `npm run test:ui` exit 0.
2. An integration test (or a documented manual check if spawning the process is not safe
   in the test runner) proves: TV sends `restartServer` -> server clears rooms and
   respawns -> the new process serves `/api/info` with no rooms and a fresh code; a phone
   sending `restartServer` is ignored; a failed spawn keeps the current process alive.
3. UI test: the restart control exists on the TV lobby screen only (not on gameplay
   screens) and the confirmation flow works.
4. `docs/development.md` explains the button and what happens to connected phones/TV.

## OUT OF SCOPE

Stopping a game (S32), image questions, changes to game rules.

## RETURN

`AGENTS.md` result format with the new protocol frame, Lithuanian strings and how the
restart was verified.
