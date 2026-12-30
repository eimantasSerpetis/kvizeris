# S11 authoring CLI review

Reviewed the uncommitted S11 change against `docs/slices/S11-authoring.md` (authoritative),
`AGENTS.md`, `docs/decisions.md` D002/D016/D032, `docs/research/R2-question-format.md`,
`docs/research/R5-style.md` section 4 and backlog B002, in these files:
`scripts/questions.mjs` (new), `scripts/questions.d.mts` (new), `package.json` (two new
scripts), `.env.example` (new), `tests/questionsCli.test.ts` (new),
`docs/research/authoring-cli.md` (new), with `schemas/question-pack.v1.schema.json`,
`data/questions/lt-basics.json`, `src/server/questions.ts`, `tsconfig.json`,
`tsconfig.server.json`, `.gitignore` and `node_modules/ajv@8.21.0` as reference.

I have no shell. I could not run `git status`/`git diff` (so the changed-file list and which
`package.json` lines are new are taken from the task text), could not run
`npm run typecheck`, `npm test`, `npm run build`, `npm run validate:questions`, and could not
execute `questions:check` or `questions:ai` (acceptance 1-3). Everything below is read from
the code and the tests. Two runtime assumptions I checked statically rather than by running:
`import { Ajv2020 } from 'ajv/dist/2020.js'` (`questions.mjs:11`) works because `ajv` ships no
`exports` map and `dist/2020.js:37,39` assigns `exports.Ajv2020`, and the pack schema compiles
under `strict: true` because the `if`/`then` subschemas without `type` inherit
`dataTypes: ['object']` from `$defs/question`
(`node_modules/ajv/dist/compile/validate/index.js:229-277`); the only strict violation the
schema has is `strictRequired` on `allOf[2].then` (missing `source` in `properties`), which
`questions.mjs:31-33` already disables.

The known `.gitignore` `.env.*` / `.env.example` escalation is not repeated here.

## What checks out

- **`questions:check` shape and exit codes.** `runCheck` (`questions.mjs:626`) resolves each
  positional against `process.cwd()`, prints one line per pack (`:648`: `valid (6 questions,
  2 categories)`) or `invalid` plus one line per problem (`:645-647`), returns 0 when every
  pack is valid and 1 when any is unreadable or invalid (`:634`, `:645`, `:651`), and `main`
  copies that onto `process.exitCode` (`:728`). No path prints usage and exits 1 (`:628-633`).
  Using the project's own `schemas/question-pack.v1.schema.json` (`questions.mjs:22,35-41`)
  keeps it the same schema as `validate:questions`, and draft 2020-12 comes from `Ajv2020`.
- **Field paths.** `formatFieldPath` (`:64`) turns `/questions/3/answers/0` into
  `questions[3].answers[0]`, `describeAjvError` (`:77`) folds `required` and
  `additionalProperties` back into the path (`questions[3].choices: is required`,
  `foo: is not allowed by the schema`), and `uniqueByField` (`:170`) keeps one line per path.
  The three problems acceptance 2 asks for all name the right path
  (`tests/questionsCli.test.ts:60-75`): `questions[1].id` duplicate,
  `questions[2].category` unknown, `questions[0].answers[0]` not in `choices`.
- **The five cross-field rules (B002).** `questionCrossFieldProblems` (`:101`) implements
  category-is-a-key (`:110`), fibbage needs `___` and no `choices` (`:115-122`), choice types
  need `answers[0]` in `choices` (`:124-130`), image needs `media.image` and `source`
  (`:132-140`); unique `id` is a pack-level pass in `validatePack` (`:205-217`) that reports
  the first owner index. Tested at `tests/questionsCli.test.ts:53-97`, including the
  `questions[6]` index after `push`.
- **Prompt contents.** `buildPrompt` (`:245`) puts the full schema (`:266`), the existing ids
  (`:278`), the existing prompts and all nine `TONE_RULES` (`:284-285`) into the system
  message, and "Exactly N question(s)" plus type/difficulty into the user message
  (`:288-293`). `TONE_RULES` (`:232-243`) tracks R5 section 4 one for one: one sentence about
  25 words, no abbreviations, no "kuris iš šių", 2nd person singular and never "Jūs", no
  walls of exclamation marks, infinitive UI verbs, bluff copy teases the lie, Lithuanian
  diacritics. `tests/questionsCli.test.ts:99-126` asserts schema, ids, the tone block and the
  singular/plural wording.
- **Reply parsing, including the awkward shapes.** `parseResponse` (`:308`) accepts a bare
  array, a fenced ```` ```json ```` block, and an object wrapper with a `questions` array
  (`:339-341`) — the wrapper case also covers a model that echoes the whole pack envelope.
  A reply that is not JSON throws (`:317-333`), a reply that is a JSON object without
  `questions` throws `model reply must be a JSON array of questions` (`:342`), and an empty
  reply throws (`:310`); `runAi` turns any of those into a message and exit 1 (`:707-709`).
  Tests: `tests/questionsCli.test.ts:128-149`. A candidate that is not an object (a string or
  an array inside the reply) is dropped per item with its schema reason rather than crashing
  `filterAndDedupe` (`:352`, guarded at `:150-155`).
- **Filter and dedupe.** `filterAndDedupe` (`:352`) validates each candidate on its own,
  then drops taken ids (`:369`), then prompts that duplicate an existing one
  case-insensitively and trimmed (`:344-346`, `:375`), and it also tracks the batch itself so
  two identical prompts in one reply cannot both land (`:381-382`). Tested for all three drop
  reasons at `tests/questionsCli.test.ts:151-179` (uppercase `KURI YRA LIETUVOS SOSTINĖ?`
  against the seed prompt at `data/questions/lt-basics.json:13`).
- **Merge, creation and validation before writing.** `mergePack` (`:396`) clones the pack
  (`structuredClone`), fills `schemaVersion: 1`, `pack`, `categories` and `questions` when the
  pack is missing (`:399-408`), adds an unseen category with its label (`:410`), and appends
  (`:411`). `generateAndAppend` re-validates the merged pack and throws before touching the
  disk (`:557-560`), writes only when at least one question survived (`:550`), pretty-prints
  with a trailing newline (`:562`), and creates `data/questions/` if needed (`:561`). Nothing
  is written when nothing survives, so the CLI never produces an empty pack file (the schema's
  `minItems: 1` would reject one anyway). Tests: `tests/questionsCli.test.ts:181-215` and
  `:285-320`.
- **Environment and defaults.** `resolveLlmConfig` (`:452`) reads `LLM_API_KEY` with
  `OPENROUTER_API_KEY` as fallback (`:454`), defaults `LLM_BASE_URL` to
  `https://openrouter.ai/api/v1` and `LLM_MODEL` to `deepseek/deepseek-v4.1-flash-1214`
  (`:17-18`), and trims trailing slashes (`:456`). `parseEnvFile` (`:420`) handles comments,
  blank lines, `export `, quoted values and `=` inside values; `loadEnvFile` (`:442`) only
  fills variables the real environment did not set, so `LLM_API_KEY=... npm run questions:ai`
  wins over `.env`. `.env.example` lists exactly the three variables with empty values and
  says the game never uses them. `generateAndAppend` refuses a missing key (`:483`) and a
  missing `fetch` with a Node 20 hint (`:484`), and throws on a non-OK response with the
  status and a 500-char body snippet (`:528-531`); both paths are tested
  (`tests/questionsCli.test.ts:322-346`).
- **Dependencies, Node 20, isolation.** Built-in `fetch` (`:513`) and the already-present
  `ajv` devDependency only; no `engines` claim, no new package. `package.json:15-16` adds
  only `questions:check` and `questions:ai`. A repo-wide grep for `questions.mjs` finds it
  only in `package.json`, `tests/`, `docs/` and the script itself — `src/` never imports it,
  and `tsconfig.server.json` compiles `src/server/**` and `src/shared/**` only, so the CLI
  cannot end up in the shipped server and D002 stands. The only write is
  `writeFileSync(resolvedPath, ...)` at `:562`, at most one file per run, no temp files.
- **Pure functions and typings.** Every routine the spec names is exported
  (`buildPrompt`, `parseResponse`, `filterAndDedupe`, `mergePack`, `validatePack`,
  `questionCrossFieldProblems`, `validateQuestion`, plus `deriveLabel`, `parseEnvFile`,
  `resolveLlmConfig`, `parseArgs`, `generateAndAppend`), `scripts/questions.d.mts` declares
  them, and `tsconfig.json` includes `tests/**/*.ts` with `moduleResolution: NodeNext`, so
  the `.mjs` -> `.d.mts` pairing typechecks. `main` runs only when the file is invoked
  directly (`:718-720`), so importing it in vitest has no side effects.
- **`--help` and argument errors.** `npm run questions:ai -- --help` reaches `runAi`
  (`:664-667`), prints `USAGE` and returns 0 (acceptance 3). Missing `--pack`/`--category`/
  `--count` list the missing names and exit 1 (`:669-672`); a non-integer or `< 1` count exits
  1 before any request (`:676-679`); a missing key exits 1 (`:685-688`). `--flag=value` and
  `--flag value` both parse (`:600-620`).
- **`docs/research/authoring-cli.md`.** Accurate against the code: usage, the `--label` flag,
  the three variables, the reply handling and the "nothing written when no question
  survives" rule all match, and the `.gitignore` gap is recorded. The extra `--label` flag is
  not in the spec's flag list but is small, documented, and the only way to get a correct
  Lithuanian category label on a new pack, so I read it as an acceptable assumption.

## Must-fix

1. **A flag with no value silently becomes `true`, and `true` is a valid slug.**
   `parseArgs` sets `flags[name] = true` when the next token is missing or another flag
   (`scripts/questions.mjs:617`), and `runAi` only checks `flags[name] === undefined`
   (`:669`). Consequences:
   `npm run questions:ai -- --pack lt-x --category geografija --count` -> `Number(true)` is
   `1` (`:676`), which passes `Number.isInteger(count) && count >= 1`, so the CLI sends a
   request for one question instead of failing.
   `--pack` alone -> `String(true)` is `"true"` (`:691`), a legal slug, so a pack file
   `data/questions/true.json` gets created.
   `--category` alone -> category `"true"` (`:692`), also a legal slug, so questions are
   written with `category: "true"` and `categories: { "true": "True" }` into a real pack.
   Each of these is a silent wrong write rather than an error.
   Small fix, one line at `:669`:
   ```js
   const missing = ['pack', 'category', 'count'].filter(
     (name) => typeof flags[name] !== 'string' || flags[name] === '',
   );
   ```
   (that also catches `--pack=` and `--category=`). `--type`, `--difficulty` and `--label`
   are already guarded with `typeof ... === 'string'` and degrade to `null`, so they need no
   change, and `parseArgs` itself needs no change beyond this.

2. **`--pack` is not confined to `data/questions/`, and a bad pack/category slug is only
   caught after the paid API call.** `generateAndAppend` builds the target with
   `path.join(questionsDir, `${packSlug}.json`)` (`questions.mjs:486`) and never checks the
   result stays inside `questionsDir`. `--pack ../lt-basics` resolves to
   `data/lt-basics.json` and is read (`:489-490`); if that file exists and already carries a
   valid `pack` field, `mergePack` leaves `pack.pack` alone (`:402`), the merged pack
   validates, and `writeFileSync` (`:562`) writes outside `data/questions/` — a direct
   breach of the spec constraint "never writes outside `data/questions/`". The common case
   (`--pack ../foo` with no such file) is blocked only by accident: `pack.pack` becomes
   `"../foo"`, the schema slug pattern rejects it at `:557`, and the host sees
   `merged pack is invalid: pack: must match pattern ...` after the request was already
   sent. The same wasted round trip happens for `--pack lt-basics.json` (the `.json` is
   appended twice).
   Small fix, before line 486:
   ```js
   const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/; // same pattern as #/$defs/slug
   if (!SLUG.test(packSlug)) throw new Error(`--pack must be a slug such as lt-basics, got "${packSlug}"`);
   if (!SLUG.test(category)) throw new Error(`--category must be a slug such as geografija, got "${category}"`);
   const resolvedPath = targetPath ?? path.join(questionsDir, `${packSlug}.json`);
   if (!targetPath) {
     const inside = path.relative(questionsDir, resolvedPath);
     if (inside.startsWith('..') || path.isAbsolute(inside)) {
       throw new Error(`refusing to write outside data/questions/: ${resolvedPath}`);
     }
   }
   ```
   Both checks run before the `fetch`, so a typo costs no API call and no file write, and the
   containment check skips the explicit `targetPath` the tests pass (their temp dirs are
   outside `questionsDir`); if you would rather trust nothing, drop the `if (!targetPath)`
   wrapper and pass temp paths inside a `questionsDir`-relative subdirectory in the test.

3. **`in` walks the prototype chain, so the category `constructor` slips past B002.**
   `questionCrossFieldProblems` tests `!(question.category in categories)`
   (`questions.mjs:110`) and `mergePack` tests `!(category in pack.categories)` (`:410`).
   `constructor` is all-lowercase and therefore matches the schema's slug pattern, and
   `"constructor" in {}` is `true`. So a question with `category: "constructor"` is never
   reported as an unknown category (`:110` passes) and `mergePack` never adds the key
   (`:410` skips), which means a pack can be written with questions whose category is absent
   from the `categories` map — exactly what B002 exists to prevent. Low severity (it needs a
   host to pass `--category constructor` or a model to invent it), but the fix is two lines:
   `Object.hasOwn(categories, question.category)` at `:110` and
   `if (!Object.hasOwn(pack.categories, category))` at `:410`. `Object.hasOwn` is Node 16.9+
   and fits the Node 20 floor. (`__proto__` is not reachable: the underscore fails the slug
   pattern and the merged pack is rejected before writing.)

## Nice-to-have

1. **The friendly cross-field message loses to the raw ajv message on the same field.**
   `validatePack` pushes schema errors first (`questions.mjs:195-198`) and cross-field
   problems second (`:214`), and `uniqueByField` keeps the first per path (`:170-182`). So a
   fibbage question that carries `choices` is reported as
   `questions[2].choices: boolean schema is false` (the `choices: false` in `allOf[1].then`),
   and a fibbage prompt without `___` is reported as `must match pattern "___"`, even though
   `:117` and `:119` have readable messages ready. The tests only assert the paths
   (`tests/questionsCli.test.ts:77-97`), so this is cosmetic, but the author is the audience.
   Small fix: collect cross-field problems in a separate array and pass
   `[...crossField, ...schemaErrors]` to `uniqueByField` (same swap inside `validateQuestion`,
   `:150-167`), so the readable line wins and the raw one is deduped.

2. **The prompt claims the validator enforces two rules it does not.** `questions.mjs:268`
   introduces the list with "Rules that the schema cannot express, which the validator also
   enforces", but `:272` ("fibbage: prompt contains `___` exactly once") is only a presence
   check (`:116`, schema `pattern: "___"`) and `:273` (`true_false` choices are
   `["Tiesa","Netiesa"]`) is enforced nowhere — `:124-130` only requires `answers[0]` to be
   one of whatever `choices` the model returned. A model that returns
   `choices: ["Taip","Ne"]` on a `true_false` question is kept and will render as Taip/Ne on
   the TV. Cheapest fix: change `:272` to "contains `___`" and drop the "which the validator
   also enforces" clause at `:268` (or scope it to the rules that are enforced) — no code
   change needed. Only add a real cross-field check for Tiesa/Netiesa if the TV requires it.

3. **The documented defaults and the `OPENROUTER_API_KEY` fallback have no test.** The spec
   names `LLM_BASE_URL` default `https://openrouter.ai/api/v1`, `LLM_MODEL` default
   `deepseek/deepseek-v4.1-flash-1214` and `LLM_API_KEY`-or-`OPENROUTER_API_KEY` as required
   behaviour, and `resolveLlmConfig` (`questions.mjs:452-458`) is the only place they live,
   yet `tests/questionsCli.test.ts` never calls it. Small fix: one `it` next to `parseEnvFile`
   (`tests/questionsCli.test.ts:348`) asserting `resolveLlmConfig({})` ->
   `{ apiKey: '', baseUrl: 'https://openrouter.ai/api/v1', model: 'deepseek/deepseek-v4.1-flash-1214' }`,
   and `resolveLlmConfig({ OPENROUTER_API_KEY: 'k' })` -> `apiKey: 'k'`, with `LLM_API_KEY`
   winning when both are set. A test for `parseResponse` on a reply that is a JSON object
   without `questions` (currently only the "not JSON" throw is covered, `:146`) would pin the
   other branch the spec calls out.

4. **`kept 0` still prints a path as if something was written.** `runAi` prints
   `kept 0, dropped 3 -> data/questions/lt-x.json` (`questions.mjs:702`) although `:550`
   skipped the write, and for a pack that did not exist the file was not created either.
   Small fix: when `result.kept === 0`, print `kept 0, dropped N (nothing written)` instead of
   the arrow form.

5. **No timeout on the chat request.** `fetchImpl(...)` (`questions.mjs:513`) has no
   `signal`, so a stalled connection hangs the CLI with no output until the user hits Ctrl-C.
   Small fix: add `signal: AbortSignal.timeout(120_000)` to the init object (built-in since
   Node 17.3, no dependency); the injected `fetchImpl` in the tests ignores extra init fields
   and `runAi`'s `catch` (`:707`) already reports the abort.

6. **`--count` has no upper bound, and `--type`/`--difficulty` are not checked.**
   `Number(flags.count)` (`questions.mjs:676`) accepts `--count 1000` and sends it to the
   model, so the bill and the reply size are on the host; a cap such as
   `if (count > 50) -> error` is three lines. `--type`/`--difficulty` are pasted into the
   prompt verbatim (`:693-694`) without checking the schema enums, so `--difficulty hrad`
   silently asks for "Difficulty: hrad."; checking them against `['easy','medium','hard']`
   and the five types is four lines. Related and optional: a reply whose `type` differs from
   the requested `--type` is kept as is — dropping mismatches with a reason would be a new
   rule in `filterAndDedupe` and may not be wanted.

7. **The write is not atomic.** `writeFileSync(resolvedPath, ...)` (`questions.mjs:562`)
   truncates the pack before writing, so an interrupted run leaves a half-written JSON that
   `loadQuestionPacks` (`src/server/questions.ts:19-25`) would throw on at server start, and a
   hand-edited pack would have to be restored by hand. The packs are small, so the risk is
   low. Small fix if you want it: build the string first, then `writeFileSync(tmp, data)` +
   `renameSync(tmp, resolvedPath)` with `tmp = `${resolvedPath}.tmp`` — `loadQuestionPacks`
   only reads `*.json` and the `validate:questions` glob is `data/questions/*.json`, so a
   `.json.tmp` in between is invisible to both.

8. **The first `questions:ai` run reformats an existing hand-written pack.** The writer emits
   `JSON.stringify(merged, null, 2)` (`questions.mjs:562`), which expands the inline
   `"answers": [...]` / `"choices": [...]` arrays the seed pack is formatted with
   (`data/questions/lt-basics.json:14-15` and the rest), so appending two questions to
   `lt-basics.json` also rewrites every existing question's arrays. No code change needed
   (the result is still valid and `validate:questions` does not care); worth one line in
   `docs/research/authoring-cli.md` so the host is not surprised by the diff in the commit.

9. **`questions:check -- --help` exits 1.** `runCheck` ignores `flags.help`
   (`questions.mjs:626-638`) and prints the "needs a pack path" error plus the full usage to
   stderr. The spec only requires `questions:ai -- --help` (acceptance 3), so this is
   optional; three lines (`const { flags, positionals } = parseArgs(argv); if (flags.help) {
   console.log(USAGE); return 0; }`) would make the two subcommands consistent.

10. **`deriveLabel` only capitalises the first character.** `questions.mjs:390-393` maps `-`
    to a space and uppercases character 0, so `geografija` gives `Geografija` (good) but
    `daina-ir-muzika` gives `Daina ir muzika`, and the hyphenated slug in the function's own
    comment, `liet-uva`, gives `Liet uva`. Fine for one-word categories, and `--label` is the
    escape hatch, so leave it unless the next slices add multi-word slugs; then
    `spaced.split(' ').map((w, i) => (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join(' ')`,
    or just document "pass `--label` for anything but a single-word slug".

11. **Two doc nits in `docs/research/authoring-cli.md`.** "then dropped if its id is taken or
    its prompt duplicates one already in the pack" — intra-batch duplicates are dropped too
    (`questions.mjs:381-382`), worth adding "or one already kept in this run". And nothing
    says the CLI keeps *every* valid question even when the model returns more than `count`
    (`:550` appends whatever survived; there is no trim to `count`), which is the right
    behaviour but should be stated so the host knows the count is a request, not a cap.

## Checks the delegator must run

- `npm run typecheck`, `npm test`, `npm run build` (acceptance 1). Nothing else exercises
  `scripts/questions.d.mts`, the `ajv/dist/2020.js` named import or the `strict: true` compile
  of the pack schema; a failure there shows up in the first `validatePack` test.
- `npm run validate:questions` — the existing ajv-cli path must stay green, since the CLI and
  the game share one schema.
- `npm run questions:check -- data/questions/lt-basics.json` (acceptance 2, first half):
  expect `data/questions/lt-basics.json: valid (6 questions, 2 categories)` on stdout and
  exit 0.
- Acceptance 2, second half, by hand (the unit test covers `validatePack`, not the exit code):
  `cp data/questions/lt-basics.json /tmp/q.json`, then in `/tmp/q.json` set a duplicate `id`,
  an unknown `category` and an `answers[0]` outside `choices`, run
  `npm run questions:check -- /tmp/q.json`, confirm exit 1 and one line each for
  `questions[N].id`, `questions[N].category` and `questions[N].answers[0]`; then
  `rm /tmp/q.json`.
- `npm run questions:ai -- --help` (acceptance 3): usage on stdout, exit 0.
- `npm run questions:ai` with no arguments (expect exit 1 and the missing-flag list). After
  Must-fix 1 lands, `npm run questions:ai -- --pack lt-tmp --category geografija --count`
  must exit 1 instead of requesting one question. After Must-fix 2 lands,
  `npm run questions:ai -- --pack ../foo --category geografija --count 1` with `LLM_API_KEY`
  unset must fail with a slug error and create no `data/foo.json` (if the slug check sits
  inside `generateAndAppend` while the key check stays in `runAi`, the key error fires first —
  either order is fine as long as no request is made and no file appears).
- `git status --short` and `git diff --stat` to confirm the changed-file list is exactly
  `scripts/questions.mjs`, `scripts/questions.d.mts`, `package.json`, `.env.example`,
  `tests/questionsCli.test.ts`, `docs/research/authoring-cli.md` (plus this review), that
  `package.json` shows only the two new script lines, that `src/` and `schemas/` are
  untouched, and that nothing is staged.
- After the `.env.example` negation lands (`!.env.example` in `.gitignore`), confirm
  `git status --short` shows `.env.example` as untracked and `.env` stays ignored.

## Notes for the delegator

- Backlog B002 ("cross-field rules in the pack loader/validator") is satisfied on the
  authoring side by `validatePack`; the game's own `loadQuestionPacks`
  (`src/server/questions.ts:19`) still does no validation, which is out of this slice's scope
  — decide whether B002 stays open for a runtime check or gets ticked with a note.
- No test covers the CLI entry points (exit codes, `--help`, the printed `kept/dropped`
  lines); acceptance 2 and 3 are therefore manual, as the spec already expects.
- S12 (`docs/slices/S12-question-packs.md:19`) reuses this CLI, so Must-fix 1 and 2 are worth
  fixing before question content is authored with it.

## Resolutions (delegator, after the must-fix batch)

- **Must-fix 1** — fixed in `scripts/questions.mjs`: a bare `--pack`, `--category` or
  `--count` (or `--flag=`) now fails with `questions:ai needs a value for: ...` and exit 1
  before any API call; `--help` still exits 0. Checked: `node scripts/questions.mjs ai
  --pack lt-basics --category geografija --count` exits 1.
- **Must-fix 2** — fixed in `scripts/questions.mjs`: `--pack` and `--category` are checked
  against the schema slug pattern and the resolved path is confined to `data/questions/`
  before the fetch; `.json` suffix gets a hint. Checked: `--pack ../evil` exits 1, no file
  written, no request made.
- **Must-fix 3** — fixed in `scripts/questions.mjs`: `Object.hasOwn` at both category-map
  lookups, so `constructor` is reported unknown / added as an own key.
- **`.gitignore` gap** — `.gitignore` gained `!.env.example` after `.env.*`;
  `git status --short` shows `.env.example` untracked and `git check-ignore .env` still
  reports `.env` ignored.
- Delegator checks after the fix: `npm run typecheck`, `npm run build` exit 0; `npm test`
  13 files / 117 tests passed; `npm run questions:check -- data/questions/lt-basics.json`
  exit 0; `npm run questions:ai -- --help` exit 0; `npm run validate:questions` exit 0.
- **Nice-to-have items** — moved to `docs/backlog.md` (B020-B030), not fixed in S11.
