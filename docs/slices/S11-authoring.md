# S11: Question authoring tool

## Goal

A host can add questions to a shipped build without touching code: `npm run questions:ai`
asks an AI model for new questions in the pack format, validates them and appends them to
`data/questions/`; `npm run questions:check` validates a pack by hand. The game itself
still never calls the internet (D002).

## Scope

New `scripts/questions.mjs` (or `scripts/questions/`), `package.json` scripts,
`.env.example`, `docs/` note if needed, `tests/questionsCli.test.ts`. No server or web
changes.

## Inputs

- `docs/decisions.md` D016, D032.
- `docs/research/R2-question-format.md` (pack shape, validation), `docs/research/R5-style.md`
  section 4 (Lithuanian tone), `schemas/question-pack.v1.schema.json`,
  `data/questions/lt-basics.json`.
- Backlog B002: cross-field validation rules belong in this loader/validator.

## Constraints

- `npm run questions:check -- <path>`: validates one pack file with ajv (draft 2020-12,
  same schema as `validate:questions`) plus the cross-field rules: every `category` is a
  key of the pack `categories` map, `id` unique in the pack, `answers[0]` is one of
  `choices` for `multiple_choice`/`true_false`, `fibbage` has `___` in `prompt` and no
  `choices`, `image` type has `media.image` and `source`. Exit 0 with a short line per
  pack; exit 1 with the offending field paths when something is wrong.
- `npm run questions:ai -- --pack <pack> --category <slug> --count <n> [--type <type>]
  [--difficulty <easy|medium|hard>]`: reads `LLM_API_KEY` (or `OPENROUTER_API_KEY`) and
  optional `LLM_BASE_URL` (default `https://openrouter.ai/api/v1`) and `LLM_MODEL`
  (default `deepseek/deepseek-v4.1-flash-1214`) from the environment, loading a gitignored
  `.env` file if present (simple parser, no dependency). Sends one chat-completions
  request whose system prompt contains the JSON Schema, the existing ids in the pack and
  the Lithuanian tone rules from R5; asks for exactly `count` questions as a JSON array.
  Parses the answer, keeps only questions that pass the validator, drops duplicate ids and
  questions whose prompt duplicates an existing one (case-insensitive), appends the kept
  ones to `data/questions/<pack>.json` (creating the pack with `schemaVersion: 1` if
  missing), prints kept/dropped counts and the reason for each dropped question.
- No new dependencies: use built-in `fetch` and the existing `ajv`. Node 20+.
- `.env.example` lists the three variables with empty values; `.env` stays gitignored.
- The CLI never runs inside the game server and never writes outside `data/questions/`
  and the temp file it validates.
- Pure functions (prompt building, response parsing, merge/dedupe, cross-field validation)
  live in a module importable by tests.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build` exit 0.
2. `npm run questions:check -- data/questions/lt-basics.json` prints the pack is valid and
   exits 0; a temp copy with a duplicate id, an unknown category and an answer not in
   choices exits 1 naming each problem; delete the temp copy afterwards.
3. `npm run questions:ai -- --help` prints usage and exits 0.
4. Unit tests for the pure functions: prompt contains the schema and the existing ids;
   parsing a fenced JSON reply; dropping invalid and duplicate questions; merge appends and
   keeps the pack valid.
5. The AI call itself is not run in this slice (no key in the repo); a fake `fetch` in
   the unit test returns a canned reply and the CLI-equivalent function appends it.

## OUT OF SCOPE

Calling the real API in tests, generating images, UI for authoring, changing the game
server, question content itself (S12).

## RETURN

`AGENTS.md` result format with commands and output.
