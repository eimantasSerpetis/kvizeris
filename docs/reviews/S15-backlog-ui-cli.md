# S15 backlog UI/CLI review

Reviewed the S15 working-tree change against `docs/slices/S15-backlog-ui-cli.md`, `AGENTS.md`,
`docs/backlog.md` (B013, B014, B015, B019, B020-B030, B039), `docs/reviews/S10-juice.md`,
`docs/reviews/S11-authoring.md` and `docs/reviews/S06-look.md`, in these files:
`scripts/questions.mjs`, `scripts/questions.d.mts`, `src/web/style.css`, `src/web/tv/tv.ts`,
`src/web/phone/phone.ts`, `data/questions/geografija.json` (geografija-602 only),
`docs/research/authoring-cli.md`, `tests/questionsCli.test.ts`, `tests/uiPolish.test.ts`,
with `package.json`, `schemas/question-pack.v1.schema.json`, `src/web/shared/*` and
`docs/research/R5-style.md` as reference. Unrelated S14 and delegator doc changes are ignored.

I have no shell. I could not run `git status`/`git diff` (so I cannot confirm the changed-file
list, that nothing was staged, or that `data/questions/geografija.json` changed only for
geografija-602), could not run `npm run typecheck`, `npm test`, `npm run build`,
`npm run validate:questions` or `npm run questions:check` (acceptance 1-2), and could not
fetch the geografija-602 thumbnail to re-check the 200 (B039). Every contrast ratio below is
static arithmetic on the hex values in `src/web/style.css` using the WCAG 2.1 relative
luminance formula, not a measured pixel.

## Contrast arithmetic (acceptance 4)

Tokens from `src/web/style.css:10-18`, matching `docs/research/R5-style.md:11`:
ink `#0e1b2a` (L 0.01045), panel `#17293d` (L 0.02105), paper `#f5f7fa` (L 0.92837),
brand `#6c4ce0` (L 0.13736), accent `#35c6e8` (L 0.46973), correct `#2fbf71` (L 0.39056),
timer `#ffc145` (L 0.59829), muted `#8a9bae` (L 0.31903).

Both `color-mix()` calls use the explicit `in srgb` keyword, so the mix is the plain sRGB
channel average, which is what these numbers use.

**B015 — answer-tile letter badges** (`style.css:587-618`; the base `.tile-letter` keeps
`color: var(--ink)`, and tiles 1 and 2 keep that colour over their own fills):

| badge | fill | ratio |
|---|---|---|
| `.tile-0 .tile-letter` | `color-mix(in srgb, brand 50%, paper)` = rgb(176.5, 161.5, 237) | ink 7.62:1 |
| `.tile-1 .tile-letter` | accent `#35c6e8` | ink 8.60:1 |
| `.tile-2 .tile-letter` | timer `#ffc145` | ink 10.72:1 |
| `.tile-3 .tile-letter` | `color-mix(in srgb, muted 60%, paper)` = rgb(180.8, 191.8, 204.4) | ink 9.39:1 |

All four are >= 7:1, and the two the S10 review called out (`.tile-0` 5.22:1 and `.tile-3`
6.11:1) are the two that moved. The inline comments in `style.css:601` and `:615` quote
7.62:1 and 9.40:1, which matches my arithmetic to rounding.

**B019 — `.fib-option.is-truth` vote count** (`style.css:792-801`):
the row is now an opaque `var(--panel)` base with a 25% `--correct` tint over it
(`rgba(47,191,113,0.25)`), which composites to rgb(29, 78.5, 74) (L 0.06270).
`--paper` votes on that fill are **8.68:1** (the code comment says 8.68:1 — matches).
The non-truth rows keep `--timer` on plain `--panel`, **9.12:1**. Both pass; the previous
`--timer` on the translucent-only fill was ~6.4:1.

Also checked and passing in the same rows: `.fib-option-author` (`--muted-text` on `--panel`)
**7.99:1**; `.fib-truth-tag` (ink on correct) **7.29:1**; `.join-url` (`--accent` on the
bottom, untinted part of `.join-panel`, i.e. plain `--panel`) **7.32:1**.

## What checks out

- **No dependency or script change.** `package.json` still has the same three dependencies
  and the same `questions:check` / `questions:ai` scripts; the CLI uses only built-in
  `node:fs`, `node:url` and the pre-existing `ajv` devDependency. No new package, no new
  script name, so the "package.json only if a new script is named" clause is unused.
- **No protocol or feature change.** `src/shared/protocol.ts` is untouched by these files;
  the only TS behaviour changes are `voteGridClass` / `phoneVoteGridClass` setting a CSS
  class on the existing containers and the fullscreen key guard. `renderAnswerButtons`
  (`phone.ts:367`) still resets `answerGrid.className` to `'phone-answers'`, so the new
  `vote-many` class cannot leak from the fibbage vote into the classic answer screen.
- **B013 cap is present and wired.** `voteGridClass` (`tv.ts:1274-1279`) returns 2/3/4
  columns for 4/5-9/10+ options and `phoneVoteGridClass` (`phone.ts:867-869`) switches to two
  columns above 4; `.vote-grid .tile-text` and `.phone-answers.vote-many .tile-text` both
  carry `-webkit-line-clamp: 2` (`style.css:734-741`, `:1383-1389`); the dense grids set
  `minmax(0, 1fr)` columns, smaller `min-height` and smaller letter badges. A 15-player
  fibbage round tops out at 16 options, so it lands in `vote-grid-4` / `vote-many`. The
  selectors are declared after `.answer-grid` (`:543`), so at equal specificity they win.
- **B013 applied to the fibbage vote only, not to the classic answer grid** — the classic
  grid has at most 4 choices and keeps its 2-column layout.
- **B014, all five S06 nits from B014 present.** `latin-ext-400.css` / `latin-400.css` are
  gone from the `@import` block (`style.css:1-6` now 600/700/800 only); `.scoreboard-row` is
  `1.75rem` = 28 px (`style.css:911-912`), which is the band the S06 review asked for
  (`docs/reviews/S06-look.md:121-124`); `.qr` is `width: min(38rem, 55vh)` with
  `max-width: 100%` (`:246-249`); `.join-url` no longer sets `font-family` (`:262-269`) so it
  inherits the Inter stack from `body`; the keydown handler returns on
  `!document.fullscreenEnabled` and on `event.repeat` (`tv.ts:1179-1183`).
- **B020 order swap.** Both `validateQuestion` and `validatePack` now pass
  `[...crossFieldProblems, ...schemaProblems]` into `uniqueByField`
  (`questions.mjs:161-166`, `:220-222`), so the readable line wins on a shared field path.
  The path strings do match (`questions[2].prompt` from `at()` and from
  `describeAjvError`), which is what makes the dedupe work.
- **B021 prompt wording.** `questions.mjs:283` now says the validator does not enforce the
  two `Tiesa`/`Netiesa` strings and still asks for them; `:266` no longer claims enforcement,
  and the fibbage line dropped "exactly once". `docs/research/authoring-cli.md` states the
  same in the `questions:check` bullet. This is the "clearly documented" branch the slice
  allowed.
- **B023 / B026 / B028 / B029 / B024 / B025 in the code.** `runAi` prints
  `kept 0, dropped N (nothing written)` and no `->` path when nothing survived
  (`questions.mjs:737-740`); `writePackAtomic` writes `<file>.tmp` then renames
  (`:395-400`) and `generateAndAppend` calls it instead of `writeFileSync` (`:568`);
  `runCheck` honours `flags.help`/`flags.h` before the positional check (`:625-629`);
  `deriveLabel` is documented as single-word-only in both the JSDoc (`:386-388`) and `USAGE`
  (`--label`); the fetch carries `signal: AbortSignal.timeout(120_000)` (`:531`); and
  `runAi` rejects `count > 50`, an unknown `--type` and an unknown `--difficulty`
  (`:682-695`) before any request. The `QUESTION_TYPES` / `DIFFICULTIES` lists match the
  schema enums at `schemas/question-pack.v1.schema.json:52,56`.
- **B027 / B030 doc notes are in `docs/research/authoring-cli.md`**: the intra-batch
  duplicate drop ("or one already kept earlier in the same reply"), "`--count` is what the
  prompt asks the model for, not a hard cap", and the paragraph about the first run
  reformatting a hand-written pack.
- **B039.** `data/questions/geografija.json:10513` is now the 1280 px thumbnail form, the
  same shape as geografija-601 and geografija-603 (`:10488`, `:10538`); `source.url` and
  `alt` are unchanged.
- **CLI tests make no real network call.** Every `generateAndAppend` test injects
  `fetchImpl` (several assert `calls.length === 0` on the guard paths). Every `runAi` test
  either injects `fetchImpl` or passes an `env` with empty `LLM_API_KEY` /
  `OPENROUTER_API_KEY`, which stops at the `needs an API key` branch before
  `generateAndAppend`. The six spawned-CLI tests spread `process.env` but blank both key
  variables, and `loadEnvFile` only fills variables that are `undefined`, so a host `.env`
  cannot leak a key into them.
- **Reduced-motion guard and R5 tokens kept.** `@media (prefers-reduced-motion:
  no-preference)` is still at `style.css:1484`; the new vote-grid/contrast rules are static
  layout and colour outside it; the `:root` token values are unchanged.
- **B022 tests** exist for `resolveLlmConfig({})`, the `OPENROUTER_API_KEY` fallback and the
  `LLM_API_KEY`-wins precedence, plus the JSON-object reply without `questions`.

## Must-fix

None.

## Nice-to-have

1. **The fibbage *reveal* list still has no 15-player cap** (`src/web/style.css:768-788`,
   B013). The vote screen got the text clamp and the dense grid, but the reveal screen
   renders the same 16 entries as `.fib-option` rows with `font-size: 2rem`,
   `padding: 0.9rem` and no line clamp — about 73 px per one-line row plus the 0.75rem gap,
   so 16 rows alone are ~1350 px before the heading and prompt. It is one screen after the
   vote screen, and my static arithmetic says it overflows 1080p. I filed it as nice-to-have
   because the slice constraint names only the "vote layout", but if the delegator reads
   B013's "option rows with long lies may overflow on the TV" as covering the reveal list
   too, it becomes a must-fix. Cheap fix: put the same `-webkit-line-clamp: 2` on
   `.fib-option-text` and drop the row `font-size`/`padding` when the list is long.
2. **`--count`/`--type`/`--difficulty` guards live only in `runAi`**
   (`scripts/questions.mjs:682-695`). `generateAndAppend` is exported and documented for
   tests, and it will happily send `count: 1000` or an inline `type: 'crossword'` if it is
   called directly. Not a defect for the CLI path, but a two-line comment in
   `scripts/questions.d.mts` or moving the check into `generateAndAppend` would stop a future
   caller from bypassing it.
3. **Orphaned B014 comment in `.join-url`** (`src/web/style.css:266`). The comment "B014:
   stays in the Inter stack like the rest of the TV copy" now sits above `color: var(--accent)`
   rather than above the property it describes, because the `font-family` line it used to
   annotate was deleted. Move it to the top of the `.join-url` block so the next reader is
   not looking for a font declaration that is not there.
4. **`writePackAtomic` leaves `<file>.tmp` behind if `renameSync` throws**
   (`scripts/questions.mjs:395-400`). The pack is safe (covered by the new test) and
   `validate:questions` globs `data/questions/*.json`, so a stray `foo.json.tmp` is invisible
   to it — but it would sit in `data/questions/` until the host deletes it. A `try/catch`
   around `renameSync` that unlinks the temp file on failure closes it.
5. **`runCheck` ignores positions when `--help` is present** (`scripts/questions.mjs:625-629`).
   `questions:check -- data/questions/x.json --help` prints usage and returns 0 without
   validating anything. Harmless and matches how `runAi` behaves, just noting it.
6. **`--label` is exercised only in `mergePack`, not through `runAi`**
   (`tests/questionsCli.test.ts:186-215`). The `categoryLabel: typeof flags.label ===
   'string' ? flags.label : null` line in `runAi` (`questions.mjs:731`) is untested. One
   assertion in the existing `runAi` test would pin it.
7. **`tests/uiPolish.test.ts` asserts on CSS source text** (`ruleBody`, `toMatch` at
   `:88-95`). It is the same style `tests/backlogView.test.ts:104-105` already uses, so it
   is consistent, but any reformat of `style.css` (a Prettier pass, a whitespace change in
   the multi-selector rule) breaks the test even though the CSS is still correct.

## Item-by-item B-id table

| B-id | Item | State | Evidence |
|---|---|---|---|
| B013 | 15-player vote layout | done | `voteGridClass` `tv.ts:1274-1279`; `phoneVoteGridClass` `phone.ts:867-869`; `.vote-grid`/`.vote-grid-3`/`.vote-grid-4` `style.css:729-766`; `.phone-answers.vote-many` `style.css:1355-1390`; wiring `tv.ts:796`, `phone.ts:500`; tests `uiPolish.test.ts:61-95` |
| B014 | the five S06 nits | done | font imports `style.css:1-6`; `.scoreboard-row` 1.75rem `:911-912`; `.qr` clamp `:246-249`; `.join-url` `:262-269`; F-key guard `tv.ts:1179-1183`; tests `uiPolish.test.ts:106-129` |
| B015 | tile badge contrast >= 7:1 | done | 7.62 / 8.60 / 10.72 / 9.39:1 (table above); `style.css:601-618`; test `uiPolish.test.ts:132-147` |
| B019 | truth-row votes contrast >= 7:1 | done | 8.68:1 (table above); `style.css:790-801`; test `uiPolish.test.ts:150-158` |
| B020 | cross-field message wins over ajv | done | `questions.mjs:161-166`, `:220-222`; test `questionsCli.test.ts:99-121` |
| B021 | prompt wording / Tiesa-Netiesa rule | done (documented route) | `questions.mjs:266`, `:283`; `docs/research/authoring-cli.md` check bullet; test `questionsCli.test.ts:141-148` |
| B022 | default-config + object-reply tests | done | `questionsCli.test.ts` `resolveLlmConfig` block and the `parseResponse` object test |
| B023 | `kept 0` prints nothing-written | done | `questions.mjs:737-740`; test `questionsCli.test.ts` kept-zero block |
| B024 | 120 s request timeout | done | `questions.mjs:36`, `:531`; test `questionsCli.test.ts` timeout block |
| B025 | `--count` cap 50, enum checks | done | `questions.mjs:28-31`, `:682-695`; test `questionsCli.test.ts` cap/enum block |
| B026 | atomic write | done | `questions.mjs:395-400`, `:568`; tests `questionsCli.test.ts` `writePackAtomic` block |
| B027 | pack reformat note | done (doc) | `docs/research/authoring-cli.md`, "The first `questions:ai` run against a hand-written pack..." |
| B028 | `check --help` exits 0 | done | `questions.mjs:625-629`; test `questionsCli.test.ts` B028 case |
| B029 | `deriveLabel` multi-word | done (documented) | `questions.mjs:386-397` JSDoc, `USAGE` `--label` line; test `questionsCli.test.ts` `deriveLabel` block |
| B030 | two doc nits | done (doc) | `docs/research/authoring-cli.md`, intra-batch drop sentence and "`--count` is ... not a hard cap" |
| B039 | geografija-602 1280 px thumb | done, 200 unverified | `data/questions/geografija.json:10513`; test `uiPolish.test.ts` `geografija-602` block |

## Acceptance verdict

1. **`npm run typecheck`, `npm test`, `npm run build` exit 0 — not verified (no shell).**
   Nothing I read should break them: `scripts/questions.d.mts` already declares the exports
   the new tests import (`writePackAtomic`, `runAi`, `USAGE`, `resolveLlmConfig`), `tv.ts`
   and `phone.ts` export the two new helpers the UI test imports, and neither module touches
   the DOM at module load, so importing them in vitest is side-effect free. The delegator
   must run all three.
2. **`npm run validate:questions` and `questions:check -- data/questions/geografija.json`
   exit 0 — not verified (no shell).** The only data change is one URL string inside an
   existing valid object; the schema has no per-URL length or host constraint that I could
   see, so this should stay green. The delegator must run both.
3. **Every named item fixed and covered by a test where it is code — satisfied on reading.**
   Every B-id with a code change has at least one assertion in `tests/questionsCli.test.ts`
   or `tests/uiPolish.test.ts`; B027 and B030 are documentation-only and correctly have no
   test. The CLI tests never reach the network (see above). Two gaps are noted as
   nice-to-have 1 (the reveal-screen overflow in the same 15-player round) and
   nice-to-have 6 (`--label` through `runAi`).
4. **Contrast arithmetic stated — satisfied.** See the table above: B015 worst case 7.62:1
   (`.tile-0`), B019 8.68:1, all >= 7:1.

## Commands the delegator must run

- `npm run typecheck`, `npm test`, `npm run build` (acceptance 1).
- `npm run validate:questions` and `npm run questions:check -- data/questions/geografija.json`
  (acceptance 2).
- `node scripts/questions.mjs check --help` (expect usage on stdout, exit 0) to confirm the
  B028 fix by hand; the same for `node scripts/questions.mjs ai --help`.
- `git status --short` / `git diff --stat` to confirm the changed-file list is exactly the
  nine S15 files plus this review, that `package.json`, `src/shared/protocol.ts` and
  `schemas/` are untouched, and that nothing is staged.
- `git diff -- data/questions/geografija.json` to confirm only the geografija-602 `image`
  line changed.
- One `curl -I` (or a browser) on the geografija-602 1280 px URL to confirm it returns 200
  for B039; I could not reach the network.
- A manual TV run with 15 phones in fibbage to check the vote screen (B013) — and, if the
  delegator wants it, the reveal screen, which is nice-to-have 1.
