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

## Call log and cost

Every `npm run questions:ai` chat call appends one JSON line to `logs/questions-ai.jsonl`
(relative to the project root; the folder is created on demand and ignored via `logs/` in
`.gitignore`). The API key and the `Authorization` header are never written to the log.
Each line has:

- `timestamp` (ISO 8601), `baseUrl`, `model`, `pack`, `category`;
- `requested`: `{ count, type, difficulty }`;
- `durationMs`;
- `messages`: `{ system, user }`, the exact strings sent to the model;
- `replyText`: the assistant content received, or `null` when the call failed;
- `usage`: `{ prompt_tokens, completion_tokens, total_tokens, cost }`, or `null` when the
  provider returned none (OpenRouter's `usage.cost_details` is kept when present);
- `kept` and `dropped` counts, plus `drops`: `[{ index, reason }]`;
- `packQuestionCount`: questions in the pack after the merge, or `null` when nothing was written;
- `error`: the failure message, otherwise `null`.

When the base URL host contains `openrouter.ai`, the request body carries
`usage: { include: true }` so OpenRouter returns `usage.cost`; other base URLs do not get
that field.

After each run the CLI prints a token and cost line, the log path and the cumulative cost
summed across every line in the log file:

    tokens: 123 in / 45 out, cost: $0.0004
    log: logs/questions-ai.jsonl
    logged cost so far: $0.0123

`cost: unknown` is printed when the provider returned no cost. A failed call still appends
a line with `error` and `replyText: null`, prints the error and exits 1.
