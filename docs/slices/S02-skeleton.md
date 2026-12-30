# S02: Skeleton

## Goal

Install and run the project: `npm run dev` starts one Node server that serves the built TV
page over the LAN, prints its LAN address, and shows a room code and a QR code rendered on
the server. The question pack format from D016 exists as a schema, a seed pack and a
validation command. Tests, type check and build all pass. No game logic yet.

## Scope

`package.json`, `package-lock.json`, `tsconfig*.json`, `vite.config.ts`, `index.html`,
`src/`, `tests/`, `schemas/`, `data/`, `scripts/`, `.gitignore` (only lines this slice needs).

## Inputs

- `docs/decisions.md`: D002, D004, D013, D016, D017, D025, D027.
- `docs/research/R1-stack.md` section 6 (exact package list), section 4 (LAN address), section 3 (tooling).
- `docs/research/R2-question-format.md` (schema shape, file layout, validation command).

## Constraints

- Packages exactly as D027: deps `ws`, `qr`; dev deps `typescript`, `vite`, `vitest`,
  `@types/node`, `@types/ws`, plus `ajv-cli` + `ajv` (D016) and `preact` (D027). No other
  runtime dependency. No `socket.io`, `express`, `fastify`, `react`, `svelte`, `nanoid`.
- TypeScript strict, ESM (`"type": "module"` in `package.json`). Server code runs on Node
  from `dist/server/` after `tsc`; browser code is bundled by Vite into `dist/web/`; the
  server serves that folder as static files. `npm run dev` = `tsc` build of the server, then
  `vite build`, then `node dist/server/main.js` (one command, no watcher needed).
- Port from `PORT` env var, default 3000. Listen on `0.0.0.0`; print every non-internal
  IPv4 address as `http://<ip>:<port>/` on start; if none, print a warning and still start.
- Room codes: 4 characters from a 32-character unambiguous alphabet (A-Z without I and O, digits 2-9)
  (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, no I, O, 0, 1), chosen with `crypto.randomInt`.
  The skeleton shows one code on the starter page; it does not store rooms yet.
- QR: SVG generated on the server with `qr`, encoding the first LAN URL. No image upload,
  no third-party QR service.
- Pages must work with no internet: no external URL in `index.html`, no CDN, no remote font.
- Every file and every UI string follows D004: code and comments English, UI text Lithuanian.
- Seed pack `data/questions/lt-basics.json`: `schemaVersion` 1, `pack` `lt-basics`,
  categories `geografija` (`Geografija`) and `istorija` (`Istorija`), at least 6 questions:
  3 `multiple_choice`, 1 `true_false`, 2 `fibbage` with `___` in `prompt` and several
  accepted `answers`. Lithuanian text with correct diacritics. Placeholder quality is fine:
  `question-author` replaces this pack in S08. `source` is optional for these and filled
  with a short text only.
- `schemas/question-pack.v1.schema.json`: draft 2020-12, as R2 describes. Add an npm script
  `validate:questions` that runs ajv-cli exactly as R2 shows
  (`ajv validate --spec=draft2020 -s schemas/question-pack.v1.schema.json -d "data/questions/*.json" --all-errors`).
  ajv-cli needs the draft2020 dialect available: add `ajv` and `ajv-formats` only if the
  command actually fails without them (say which in the result).
- No `data/media/` folder and no image files: images are loaded on demand from a URL
  (D033). `media.image` in the schema is an absolute `https://` URL string and the seed
  pack has no image questions.
- Starter page (`src/web/`): plain dark page, one heading `Kvizeris`, the room code in large
  text, the QR SVG, the LAN URL, and the count of questions loaded from the seed pack, which
  the server sends as JSON. Preact is allowed but not required in this slice; if unused,
  do not install it until S03.
- Tests (`vitest`, `tests/`): room code generator (length 4, every character in the
  alphabet, 1000 draws all unique enough to show no repeats in 200 draws), and the seed
  pack passes the JSON Schema (ajv in the test) with one negative case (a pack missing
  `answers` fails). Tests import from `src/`, not from `dist/`.
- No room state, no WebSocket protocol, no nickname handling, no host controls. The `ws`
  dependency is installed and the server has a stub upgrade handler that closes the
  connection with code 1000; nothing else.

## Acceptance

Commands, run from the project root after `npm install`:

1. `npm run typecheck` -> exit 0.
2. `npm test` -> exit 0, all tests pass (at least the three listed above).
3. `npm run validate:questions` -> exit 0 on the seed pack. Also prove it fails: make a
   copy in a temp path with a bad field, run ajv manually on it, see exit 1, delete the copy.
4. `npm run build` -> exit 0, `dist/server/main.js` and `dist/web/index.html` exist.
5. `PORT=3100 npm run dev` in the background, then `curl -s http://127.0.0.1:3100/` returns
   HTML containing `Kvizeris`, a 4-character room code and an `<svg` QR; the server printed
   `http://<lan-ip>:3100/`; `curl -s http://127.0.0.1:3100/api/info` returns JSON with
   `roomCode`, `lanUrl`, `questionCount`; stop the server afterwards.
6. `grep -rE "https?://" dist/web/` finds no external URL (comment text aside).

## OUT OF SCOPE

Rooms, joining, phones, WebSocket messages, timers, scoring, modes, images, audio, fonts,
sound, question authoring CLI.

## RETURN

`AGENTS.md` result format. Report the exact `npm` command output lines that prove each
acceptance check, and the Node and package versions installed.
