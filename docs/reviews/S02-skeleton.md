# S02 skeleton review

Reviewed the uncommitted S02 skeleton against `docs/slices/S02-skeleton.md`,
`docs/decisions.md` (D002, D004, D013, D016, D017, D025, D027, D033) and
`docs/research/R2-question-format.md`. Files inspected: `package.json`,
`package-lock.json`, `tsconfig.json`, `tsconfig.server.json`, `vite.config.ts`,
`index.html`, `.gitignore`, `src/server/*.ts`, `src/web/*`, `tests/*`,
`schemas/question-pack.v1.schema.json`, `data/questions/lt-basics.json`, and the current
`dist/` output.

Overall: the slice is close to compliant. Package set, build/dev scripts, server
behaviour, schema shape (`draft 2020-12`, `media.image` as `https://`, `source` required for
images, fibbage `___` + no `choices`), seed-pack shape (3 `multiple_choice`, 1
`true_false`, 2 `fibbage`, 6 total, correct Lithuanian diacritics), and D004/offline rules
all check out against the spec. The findings below are real but small; nothing in the code
appears to break an acceptance command.

## Must-fix

1. **Room-code alphabet length contradicts the accepted decision (32 implemented vs "30"
   specified).**
   - `src/server/roomCode.ts:4` — `ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'`
     has **32** characters (24 letters A–Z without I/O + 8 digits 2–9).
   - `tests/roomCode.test.ts:11` — asserts `toHaveLength(32)`, locking in the 32-char
     alphabet.
   - But `docs/slices/S02-skeleton.md` ("30-character unambiguous alphabet"), accepted
     D027 ("unambiguous 30-character alphabet") and `docs/research/R1-stack.md:33`
     ("30-character … ~810k codes", i.e. 30^4 = 810000) all say 30. The literal string in
     the S02 spec only excludes I, O, 0, 1, which is 32, so the docs are internally
     inconsistent.
   - Why it matters: it is a spec-compliance gap against D027, and the test now bakes the
     discrepancy in. A future slice or the user will read "30" in the decision log and get
     a different alphabet than the code.
   - Small fix (delegator/user decides, code is not the only side): if 32 is intended,
     change the "30-character" wording to "32-character" in `docs/slices/S02-skeleton.md`,
     `docs/decisions.md` D027 and `docs/research/R1-stack.md:33`; if 30 is intended, drop
     two more easily-confused characters from `ROOM_CODE_ALPHABET` and update
     `tests/roomCode.test.ts:11`. Either way the literal and prose must match.

2. **Seed question `geografija-002` has two correct choices.**
   - `data/questions/lt-basics.json:24-26` — prompt "Kuri upė teka pro Kauną?", answer
     `Nemunas`, choices `["Nemunas", "Neris", "Venta", "Šventoji"]`.
   - Why it matters: both the Nemunas *and* the Neris flow through Kaunas (the Neris joins
     the Nemunas in Kaunas), so a player who picks `Neris` is factually right but scored
     wrong. A multiple-choice question must have one answer.
   - Small fix: replace the `Neris` distractor with a river that does not pass through
     Kaunas (e.g. `Dubysa` or `Minija`), or tighten the prompt (e.g. "Kuri didžiausia upė
     teka pro Kauną?").
   - Note: the spec allows placeholder quality and S08 replaces this pack, so if the
     delegator treats placeholder content as non-blocking this can be downgraded to
     nice-to-have — but as written it is a wrong-answer defect.

## Nice-to-have

1. **`geografija-003` grammar and answer forms.** `data/questions/lt-basics.json:34` —
   "Lietuvos sostinė Vilnius įsikūrusi prie ___ upės." The participle `įsikūrusi` is
   feminine; with the masculine subject `Vilnius` it likely should be `įsikūręs`
   (`sostinė` could arguably govern the feminine form, so please have a native speaker
   confirm). Also `answers` at `data/questions/lt-basics.json:35`
   `["Neris", "Neries", "Nerimi"]`: only the genitive `Neries` fits "prie ___ upės";
   `Neris`/`Nerimi` are odd accepted variants for that slot. Placeholder — S08 replaces it.

2. **`istorija-003` answer variant does not fit the blank.**
   `data/questions/lt-basics.json:64` — `"Liepos mėnesį"` is accusative, but the prompt
   `"… minima ___ mėnesio 6 dieną."` (line 63) needs the genitive (`liepos`/`Liepos`).
   Keeping only the genitive variants would read correctly. Placeholder.

3. **The 200-draw uniqueness test is mildly flaky (~1.9%).**
   `tests/roomCode.test.ts:22-27` — with a 32-char alphabet and 4 positions there are
   32^4 = 1,048,576 codes; the chance of at least one collision in 200 random draws is
   about 1 − exp(−C(200,2)/1048576) ≈ 1.9% (C(200,2) = 19,900). That is a random CI
   failure roughly 1 run in 50. The requirement itself comes from the S02 spec, so the
   worker complied; if the spec is revisited, either lower the sample (e.g. 100 draws,
   ~0.5%) or allow up to one repeat, or inject/mock `crypto.randomInt` for determinism.

4. **Schema does not enforce R2 cross-field invariants (acceptable for the skeleton).**
   - `schemas/question-pack.v1.schema.json:47` only checks `category` is a slug, not that it
     is a key of `categories`.
   - `schemas/question-pack.v1.schema.json:44` does not enforce unique `id` within a pack.
   - `schemas/question-pack.v1.schema.json:62`/`:70` do not require `answers[0]` to be one
     of `choices` for choice types.
   - These are hard to express in plain JSON Schema (needs `$data`/custom keywords or
     server-side checks). Fine to leave; worth a note for the loader/server validation
     that lands with S03.

5. **Replacement-string `$` hazard in HTML templating (theoretical).**
   `src/server/html.ts:21` inserts the QR SVG with `replaceAll('__QR_SVG__', data.qrSvg)`.
   `String.prototype.replaceAll` interprets `$` patterns in a string replacement; the `qr`
   package's SVG currently contains no `$`, so it is safe today, but a replacer function
   (`() => data.qrSvg`) would remove the hazard. Very minor.

## Verified as compliant (no action)

- Packages match D027: deps `qr`, `ws` only; dev deps `@types/node`, `@types/ws`, `ajv`,
  `ajv-cli`, `typescript`, `vite`, `vitest`. No `preact` (allowed to defer to S03 since the
  starter page does not use it), no `socket.io`, `express`, `fastify`, `react`, `svelte`,
  `nanoid` (`package.json:17-31`, checked against `package-lock.json`).
- `"type": "module"`, `strict: true` (`package.json:5`, `tsconfig.json`); `dev` = build
  (tsc server + vite web) then `node dist/server/main.js` (`package.json:8-11`), matching
  the spec's "one command, no watcher".
- `validate:questions` script is byte-for-byte the R2 command (`package.json:14`).
  `ajv-formats` not added; the schema uses no `format` keyword, so it is not needed. `ajv`
  is added and is legitimately imported by `tests/questionPack.test.ts`.
- Schema is draft 2020-12 (`schemas/question-pack.v1.schema.json:2`), `media.image` is
  `^https://\S+$` (`:85`), `source` required for `image` (`:165`), fibbage requires `___`
  and forbids `choices` (`:149-151`), type/difficulty enums match D016 (`:56`, `:50-53`).
  I traced it against Ajv2020 strict mode and it should compile without strict-mode errors;
  the test's `strictRequired: false` is harmless.
- Seed pack: 6 questions, exactly 3 `multiple_choice` / 1 `true_false` / 2 `fibbage`
  (`data/questions/lt-basics.json`), categories `geografija`/`istorija` with Lithuanian
  labels, correct diacritics throughout, `source.text` only, no media questions, no
  `data/media/` folder or image files.
- Server: default port 3000 with `PORT` validation (`src/server/main.ts:19-28,51`), binds
  `0.0.0.0`, prints every non-internal IPv4 as `Join URL: http://<ip>:<port>/`, warns and
  still starts when none (`:117-125`), WS `noServer` upgrade stub closes with code 1000
  (`:108-114`), `/api/info` returns `{ roomCode, lanUrl, questionCount }` (`:82-87`),
  static serving resolves under `dist/web` with a traversal guard (`:39-48,88-105`),
  room-code/LAN URL are HTML-escaped (`src/server/html.ts:8-22`), UI strings Lithuanian and
  code/comments English (D004).
- Offline: `index.html` and `src/web/*` contain no external URL, CDN or remote font; the
  current `dist/web/` contains no `http://`/`https://` match.
- Tests import from `src/` (`tests/roomCode.test.ts:2-6`), not `dist/`.

## Could not verify (delegator must run these)

I have no shell access, so the following acceptance checks are unverified and must be run by
the delegator/worker:

1. `npm run typecheck` (exit 0).
2. `npm test` (exit 0). In particular `tests/roomCode.test.ts:22-27` is probabilistically
   flaky (see nice-to-have 3). I confirmed from `node_modules/vite` that Vite resolves
   `../src/server/roomCode.js` to the `.ts` file, so the import style is fine, but the run
   itself is unverified.
3. `npm run validate:questions` (exit 0 on the seed pack) plus the negative check (temp copy
   with a bad field, `ajv` manual run returns exit 1, then delete the copy). Also confirm
   whether `ajv` was actually required for the CLI or only for the test, and report which
   (the spec asks for this in the worker's result).
4. `npm run build` (exit 0; `dist/server/main.js` and `dist/web/index.html` present).
5. `PORT=3100 npm run dev`, then `curl -s http://127.0.0.1:3100/` (contains `Kvizeris`, a
   4-character code, `<svg`), the printed `http://<lan-ip>:3100/` line, and
   `curl -s http://127.0.0.1:3100/api/info` (JSON with `roomCode`, `lanUrl`,
   `questionCount`); stop the server afterwards.
6. `grep -rE "https?://" dist/web/` (I checked the current `dist/web/` statically and found
   no match, but re-run after a fresh build).
7. Node version and installed package versions (spec RETURN requires reporting them).
