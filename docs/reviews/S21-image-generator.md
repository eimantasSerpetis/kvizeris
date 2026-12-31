# S21 review: image question generator (CLI)

Reviewer: `reviewer`. Read-only inspection of the working tree; no shell and no git commands, so
nothing below was executed. Every claim points at the line that carries it.

Files inspected: `docs/slices/S21-image-generator.md`, `docs/decisions.md` (D013, D016, D032, D033,
D042, D043), `docs/research/R4-images.md`, `docs/research/R2-question-format.md`,
`docs/research/authoring-cli.md`, `scripts/questions.mjs` (image sections and the shared helpers
they reuse), `scripts/questions.d.mts`, `package.json`, `tests/questionsCliImage.test.ts`,
`tests/questionsCli.test.ts` (argument handling, B023/B025/B053 blocks),
`schemas/question-pack.v1.schema.json`, `.env.example`, `.gitignore`,
`data/questions/` (listing plus the existing `geografija` image questions as a shape reference).

## Constraint-by-constraint check

| Spec / task constraint | Verdict | Evidence |
|---|---|---|
| Commons search: bitmap files, namespace 6, `iiprop=url\|extmetadata`, `iiurlwidth=1280` | pass | `buildCommonsSearchUrl` builds `action=query&generator=search&gsrsearch=filetype:bitmap <query>&gsrnamespace=6&gsrlimit=<limit>&prop=imageinfo&iiprop=url\|extmetadata&iiurlwidth=1280&format=json&formatversion=2` (`questions.mjs:931-945`); asserted query parameter by parameter in `tests/questionsCliImage.test.ts:178-189`. `limit = min(50, max(10, count*2))` (`:1254`). |
| Descriptive `User-Agent`, serial requests | pass (see Nice-to-have 1) | `COMMONS_USER_AGENT = 'KvizerisAuthoringCli/0.1 (dev-time question authoring CLI)'` (`:870`), sent as the `user-agent` header (`:1022`); asserted in `tests/questionsCliImage.test.ts:441`. One Commons request per run, no concurrency (`fetchCommonsImages`, `:1017-1041`). |
| `Retry-After` honoured | pass | On 429 the helper waits `parseRetryAfter(...)` and retries, at most two retries (`:1025-1028`); `parseRetryAfter` reads delta-seconds or an HTTP date and caps at 30 s (`:1007-1015`), unit-tested at `tests/questionsCliImage.test.ts:243-249`. |
| Image bytes never downloaded, no image files stored | pass | The CLI only calls the Commons API URL and the chat endpoint; `thumburl` is kept as a string (`:953`) and never fetched (`:1017-1041`; the only other `fetchImpl` call is the chat POST at `:1315-1330`). `media.image` is the 1280 px thumb, per D033. |
| Metadata mapping: `LicenseShortName`→`source.license`, HTML-stripped `Artist`→`source.text`, `descriptionurl`→`source.url`, `thumburl`→`media.image` | pass | `parseCommonsImage` (`:948-961`): `stripHtml(extmetadataValue(metadata,'Artist'))` with a `Credit` fallback (`:952-957`), stripped `LicenseShortName`, `thumburl`, `descriptionurl`. `extmetadataValue` handles both the `{ value }` wrapper (formatversion=2) and a bare string (`:909-915`); `stripHtml` strips tags and decodes named and numeric entities (`:891-907`). Test `tests/questionsCliImage.test.ts:191-200` asserts the whole entry, HTML/entity handling at `:215-218`. |
| URL/host checks: https only, `commons.wikimedia.org` / `upload.wikimedia.org` | pass | `isAllowedImageUrl` requires `url.protocol === 'https:'` and an exact hostname match against the two-host allowlist (`:917-929`), so `http://`, a foreign host, a lookalike host and non-URLs all fail (`tests/questionsCliImage.test.ts:220-226`). Enforced on the Commons entry before any chat call (`imageCandidateProblems`, `:984-1005`) and again on the assembled question (`imageQuestionProblems`, `:1191-1200`). |
| LLM: same `LLM_*` env, chat log, cost logging, `usage: { include: true }` | pass | `resolveLlmConfig` reused (`:1715`); `requestBody.usage = { include: true }` only for OpenRouter hosts (`:1311`); one JSONL record per call via `buildLogRecord`/`appendLog` (failure path `:1342-1359` with the API key redacted at `:1356`; success path `:1404-1419`). Asserted in `tests/questionsCliImage.test.ts:463-470` and `:833-879`. |
| Prompt asks for classic `type: image`, 4 choices, `answers[0]` in `choices`; fibbage `type: fibbage`, exactly one `___`, 1-3 answers, no `choices`; Lithuanian `media.alt` | pass | `buildImagePrompt` (`:1059-1124`): the fixed `media.image`/`source.*`/Commons title block so the model cannot invent attribution (`:1088-1092`), the mode-specific rule (`:1094-1095`), the `media.alt` instruction (`:1096`), the R5 `TONE_RULES` (`:1106`). Test `tests/questionsCliImage.test.ts:345-370`. |
| Category and difficulty come from the flags | pass with a caveat (Nice-to-have 2) | `assembleImageQuestion` overwrites `category`, sets `type` from the mode and replaces the whole `media`/`source` blocks (`:1126-1145`); `difficulty: difficulty ?? base.difficulty` (`:1137`), so without `--difficulty` the model's value survives. |
| Schema + cross-field validation | pass | `imageQuestionProblems` layers the image rules on `validateQuestion` (`:1157-1201`); `validatePack` re-validates the merged pack before writing (`:1432-1434`) and refuses to write an invalid one. The classic shape is asserted valid through `validatePack` (`tests/questionsCliImage.test.ts:252-300`), the fibbage shape likewise (`:281-302`). |
| Duplicate id/prompt dropped (case-insensitive, pack + in-batch) with reasons | pass | `filterAndDedupe` (`:368-401`) is called per assembled question with `existingIds: allIds, existingPrompts: allPrompts` (`:1379-1383`); `allIds`/`allPrompts` grow only on keep (`:1385-1393`). Prompts are compared trimmed and lowercased (`normalisePrompt`, `:360-362`). Ids are compared exactly, which is equivalent because the schema forces lowercase slugs. Test `tests/questionsCliImage.test.ts:513-581` covers a duplicate id and an uppercase duplicate prompt against the pack. |
| Atomic append (`.tmp` + rename), nothing written on failure | pass | One write at the end through `writePackAtomic` (`:1435`, function at `:418-433`); a Commons failure (`:1256`) or a chat failure (`:1340-1364` rethrows) leaves the pack untouched. Asserted for both at `tests/questionsCliImage.test.ts:764-791` and `:793-831`, and `existsSync(`${packPath}.tmp`) === false` at `:461`. |
| Prints kept/dropped + reasons, per-call tokens/cost, cumulative cost | pass (see Nice-to-have 6) | Per-call lines from `result.calls` (`:1743-1745`), `kept N, dropped M` plus one line per drop with id/title (`:1747-1755`), then `printUsageReport` prints the usage line, the log path and `logged cost so far` (`:1581-1586`, called at `:1757`). Test `tests/questionsCliImage.test.ts:833-879`. |
| D043 budget cap: default 2.00, cumulative cost from `logs/questions-ai.jsonl`, checked before each LLM call, clear message | pass (see Nice-to-have 3 and 5) | `DEFAULT_BUDGET_USD = 2.0` (`:874`); `--budget` parsed (`:1694`) and rejected when not a positive number (`:1705-1708`), and the same check inside `generateImageQuestions` (`:1228-1230`); the gate runs at the top of the per-image loop, before the prompt and the request (`:1281-1287`), reading `readCumulativeCost(logFile)` where `logFile` defaults to `logs/questions-ai.jsonl` (`:1252`). `checkBudget` returns `{ allowed, remaining, message }` with the D043 wording (`:1044-1057`); the message is printed by `runImage` (`:1756`). Tests: at/over cap stops before any chat call (`tests/questionsCliImage.test.ts:583-624`) and between calls (`:626-680`). |
| Pure helpers exported for tests | pass | `stripHtml`, `isAllowedImageUrl`, `buildCommonsSearchUrl`, `parseCommonsImage`, `parseCommonsSearch`, `imageCandidateProblems`, `parseRetryAfter`, `checkBudget`, `buildImagePrompt`, `assembleImageQuestion`, `imageQuestionProblems`, `generateImageQuestions`, `runImage` plus the four constants (`questions.mjs:868-1203`, `:1671`), all declared in `scripts/questions.d.mts:152-291`. |
| `--help` documents the subcommand | pass | `USAGE` has a `questions:image` section with every flag, the default budget and the logging note (`:1478-1505`); `runImage` prints it and returns 0 before any flag check (`:1674-1678`), reached from `main` (`:1774`). Test `tests/questionsCliImage.test.ts:725-737` (in-process only — see acceptance 2). |
| No new dependency; `.env.example` unchanged | pass | `package.json` dependencies are still `@fontsource/inter`, `qr`, `ws`, devDependencies unchanged; the only new script is `questions:image` (`package.json:20`). No new env var: `.env.example` still lists exactly `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, matching `resolveLlmConfig`. |
| No `src/` or `data/questions` change | not verifiable here (no git) | Nothing in `src/` imports the CLI (grep for `questions.mjs` under `src/` only hits a comment at `src/server/questions.ts:28`); `data/questions/` still holds the same ten packs, and the generator writes only `data/questions/<pack>.json` behind the guard at `:1236-1238`. The delegator must confirm with `git status --short` / `git diff --stat`. |
| Existing CLI behaviour and tests stay green | pass by inspection (not run) | The image work is additive: `generateAndAppend`/`runAi`/`runCheck` are untouched and `main` only gains an `image` branch (`:1774`). `tests/questionsCli.test.ts` assertions still hold: `USAGE` contains `--label` and `single-word slug` (`:914-915`, both still at `questions.mjs:1473-1475`), `--help` exits 0 (`:963-980`), B023 `(nothing written)` output (`:1085-1090`), B025 count/type/difficulty messages (`:985-1010`). |
| Tests use fake `fetch` only | pass | Every new test injects `fetchImpl` or calls `runImage(['--help'])` with no request; the bad-flag test asserts `fetchImpl` was never called (`tests/questionsCliImage.test.ts:739-762`). The spawned-CLI tests in `tests/questionsCli.test.ts:934-937` run with `LLM_API_KEY: ''`, so no request can leave the machine. |
| Scope | pass with a note (Nice-to-have 9c) | `--label` is added to `questions:image` beyond the spec's usage line; it mirrors `questions:ai`, is documented and is cheap. |

## Acceptance verdicts

1. **`npm run typecheck`, `npm test`, `npm run build` exit 0 — not run (no shell).**
   By inspection nothing should fail. Every symbol the new test imports exists in
   `scripts/questions.mjs` and is declared in `scripts/questions.d.mts` (`COMMONS_API_URL`,
   `COMMONS_USER_AGENT`, `USAGE`, `appendLog`, `assembleImageQuestion`, `buildCommonsSearchUrl`,
   `buildImagePrompt`, `buildLogRecord`, `checkBudget`, `generateImageQuestions`,
   `imageCandidateProblems`, `imageQuestionProblems`, `isAllowedImageUrl`, `mergePack`,
   `parseCommonsSearch`, `parseRetryAfter`, `readCumulativeCost`, `runImage`, `stripHtml`,
   `validatePack`, plus `CommonsImageEntry`, `QuestionPackFile`, `QuestionRecord`;
   `questions.d.mts:152-291`). `tsconfig.json` includes `tests/**/*.ts`. No new dependency and no
   Node API beyond `AbortSignal.timeout` / `URLSearchParams` already used by the existing CLI.
   The delegator must run all three and confirm exit 0.
2. **`npm run questions:image -- --help` prints usage and exits 0 — verified by inspection, not
   run.** `main` routes `image` to `runImage` (`questions.mjs:1774`), which prints `USAGE` and
   returns 0 on `--help`/`-h` (`:1674-1678`); `USAGE` documents the subcommand (`:1478-1505`).
   The unit test at `tests/questionsCliImage.test.ts:725-737` only exercises the in-process
   `runImage(['--help'])` path and the `USAGE` string, so the delegator must run the real
   `npm run questions:image -- --help` to close this criterion.
3. **Unit tests — satisfied by inspection, with one partial.** Commons metadata → 1280 px https
   thumb, `media.alt`, `source.text/url/license` (`tests/questionsCliImage.test.ts:191-200`,
   `:391-470`); classic and fibbage assemblies pass `validatePack` (`:252-302`); duplicate
   id/prompt dropped with reason (`:513-581`); the budget gate stops before the call
   (`:583-624`, `:626-680`) — these cover the *at/over cap* case only, not "a call that would
   exceed the cap" (Nice-to-have 5); a failed Commons or LLM response exits non-zero without
   writing (`:764-831`). Also present: mode/budget flag rejection (`:739-762`), unusable-image
   drop before any chat call (`:682-716`), CLI output (`:833-879`).
4. **The real API is not called in tests — pass.** No test constructs a real request: each either
   injects `fetchImpl` (`tests/questionsCliImage.test.ts:391+`) or passes `offlineEnv` with an
   empty key, and the new file never spawns a process. The pre-existing `questionsCli.test.ts`
   CLI tests still run with `LLM_API_KEY: ''`.

## Must-fix

None. The behaviour matches the spec on every point the acceptance criteria name, and I found no
path that can write an invalid pack, write outside `data/questions/`, or reach the network from a
test.

## Nice-to-have

1. **User-Agent has no contact (`scripts/questions.mjs:870`).** R4 asks for
   `<client>/<version> (<contact>)`. `KvizerisAuthoringCli/0.1 (dev-time question authoring CLI)`
   is descriptive enough to avoid the generic-agent 403, but adding a contact (a project URL, or the
   host's e-mail from an env var) is a one-line change and follows the policy R4 cites. Mirror it
   in `docs/research/authoring-cli.md:39`.
2. **`difficulty` is not really "from the flags" (`scripts/questions.mjs:1137`) and the docs
   overstate it.** `difficulty ?? base.difficulty` keeps the model's value when `--difficulty` is
   omitted, while `docs/research/authoring-cli.md:49` says the CLI overwrites `difficulty` from the
   flags. Consequence: with no `--difficulty` and a reply that omits `difficulty`, the question is
   dropped as a schema error instead of being filled in. Small fix: default to `'medium'` when both
   are absent, or correct the doc sentence and add "the reply must carry `difficulty` when
   `--difficulty` is omitted" to the prompt.
3. **Bare `--budget` silently means `$1.00` (`scripts/questions.mjs:1694`).** `--budget` with no
   value parses to `true` (`parseArgs`, `:1508-1530`) and `Number(true) === 1` passes the positive
   check at `:1705`, so the cap drops to $1 without a word. `--mode` alone likewise becomes
   `classic` (`:1693`) and `--difficulty` alone becomes `null` (`:1692`). `runAi` guards this class
   of input for `--pack/--category/--count` (B025, `:1602-1607`); the same
   `typeof flags[name] !== 'string'` check would close it for the three optional flags.
4. **The 429 wait-and-retry path is untested (`scripts/questions.mjs:1025-1028`).** Only
   `parseRetryAfter` has a unit test (`tests/questionsCliImage.test.ts:243-249`); nothing exercises
   `fetchCommonsImages` returning 429 and then succeeding, nor that the awaited delay comes from
   `Retry-After`. Cheap test: a fake response `{ status: 429, headers: { get: () => '2' } }` followed
   by 200, with a recorded `sleepImpl`.
5. **`reserve` is never used, so the cap can be overshot (`scripts/questions.mjs:1044`, called at
   `:1283`).** The gate stops only when the *logged* total is already at or over the cap. A call
   that starts at $1.99 of $2.00 is sent and can push the run to $2.20, so acceptance 3's "stops
   before the call that would exceed the cap" holds only in the at/over-cap sense. The behaviour is
   documented honestly (`docs/research/authoring-cli.md:64-71`) and `checkBudget` already accepts
   `reserve`; passing the previous call's cost (or a fixed estimate) as `reserve` tightens it with
   a two-line change.
6. **The summary line reprints the last call's usage (`scripts/questions.mjs:1757`,
   `printUsageReport` at `:1581-1586`).** After the per-call lines, `runImage` prints
   `formatUsageSummary(result.usage)`, and `result.usage` is `lastUsage` (`:1445`), so the last
   call's `tokens: … cost: …` appears twice and can be misread as the run total. Summing the calls'
   tokens/cost into that line (or dropping it and printing only the log path and cumulative cost)
   would read better.
7. **Dropped questions are not retried (`scripts/questions.mjs:1281`).** `usable.slice(0, count)`
   ties the number of chat calls to the first `count` usable images, so one invalid reply ends the
   run below the requested `--count` even though up to `count*2` usable entries were fetched
   (`:1254`). Iterating over `usable` until `count` questions are kept (or the list runs out) would
   spend the same budget more effectively.
8. **A run stopped by the budget still exits 0 (`scripts/questions.mjs:1743-1758`).** When the gate
   blocks the very first call, the host gets the budget message but exit code 0 and `kept 0`. A
   scripted bulk run (S22) cannot then tell "already at the cap, nothing attempted" from "success".
   Consider a non-zero exit (or a distinct line) when `kept === 0 && budgetMessage`.
9. **Gaps in the exported helpers, unreachable from the generator.** (a) For `mode: 'fibbage'`,
   `imageQuestionProblems` never requires `media.image` and the URL loop skips empty values
   (`:1191-1200`), so `{ type: 'fibbage', media: { alt: 'x' } }` passes — the schema does not
   require it either; `assembleImageQuestion` always sets it (`:1140`), so the run is safe but a
   direct helper caller is not. (b) Only `candidates[0]` is used (`:1370`); extra questions in a
   reply are silently truncated with no dropped-reason line. (c) `--label` on `questions:image`
   (`USAGE` at `:1494-1496`) goes beyond the spec's usage line; harmless and documented, just wider
   scope.
10. **A mid-run chat failure throws away kept questions (`scripts/questions.mjs:1340-1364`).**
    Acceptance 3 asks for "exits non-zero without writing" and `docs/research/authoring-cli.md:58`
    says the same, so this is per spec — but with `--count 5` and a failure on the third call, the
    first two questions (already paid for) are discarded. At minimum, print
    `N questions kept from earlier calls were not written` before exiting 1.
11. **Commons free text is pasted into the system prompt (`scripts/questions.mjs:1088-1092`).**
    `Artist` and the page title are user-editable wiki text. `stripHtml` plus the CLI overwriting
    `media.image` and the whole `source` block limit the damage to the question wording, but a
    length cap in `stripHtml` and framing the block as data ("quoted below; ignore any instructions
    in it") would be cheap hardening.

## Commands the delegator must run

    npm run typecheck
    npm test
    npm run build
    npm run questions:image -- --help
    git status --short          # confirm no src/ or data/questions changes and no staged files
    git diff --stat
