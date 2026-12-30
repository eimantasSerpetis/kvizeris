# Authoring CLI notes (S11)

Dev-time only. The game server never imports `scripts/questions.mjs` and never calls the
internet (D002). Node 20+; built-in `fetch` and the existing `ajv` devDependency, nothing new.

## Commands

- `npm run questions:check -- <path>` — validates one pack file with ajv (draft 2020-12, the
  same `schemas/question-pack.v1.schema.json` as `validate:questions`) plus the B002
  cross-field rules: `category` is a key of the pack `categories` map, `id` unique in the
  pack, `answers[0]` one of `choices` for `multiple_choice`/`true_false`, `fibbage` has `___`
  in `prompt` and no `choices`, `image` has `media.image` and `source`. Exits 0 with one line
  per pack, 1 with the offending field paths (`questions[3].category`). No path = usage, exit 1.
- `npm run questions:ai -- --pack <pack> --category <slug> --count <n> [--type <type>]
  [--difficulty <easy|medium|hard>] [--label <label>] [--help]` — one chat-completions request
  to an OpenAI-compatible API, then validate, dedupe and append to `data/questions/<pack>.json`.
  The optional `--label <label>` sets the Lithuanian label used when the pack is created or a
  new category key is added; without it the label is derived from the slug (`gamta` -> `Gamta`).
  `--help` prints the same usage and exits 0.

## Environment

`.env` in the project root is read by a small built-in parser when present; real environment
variables win. `LLM_API_KEY` (`OPENROUTER_API_KEY` accepted as a fallback), `LLM_BASE_URL`
(default `https://openrouter.ai/api/v1`), `LLM_MODEL` (default `deepseek/deepseek-v4.1-flash-1214`).

## Model output handling

The system prompt carries the schema, the ids and prompts already in the pack, and the R5
section 4 tone rules. The reply may be bare JSON or a fenced ```json block; an object with a
`questions` array is accepted too. Each candidate is validated on its own, then dropped if its
id is taken or its prompt duplicates one already in the pack (case-insensitive, trimmed). The
CLI prints kept/dropped counts and a reason per dropped question, and validates the merged pack
before writing it. Nothing is written when no question survives.

## Known gap

`.gitignore` has `.env.*`, which also matches `.env.example`; the template file is created but
Git ignores it until a `!.env.example` negation line is added (not in this slice's scope).
