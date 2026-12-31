# Authoring CLI notes (S11)

Dev-time only. The game server never imports `scripts/questions.mjs` and never calls the
internet (D002). Node 20+; built-in `fetch` and the existing `ajv` devDependency, nothing new.

## Commands

- `npm run questions:check -- <path>` — validates one pack file with ajv (draft 2020-12, the
  same `schemas/question-pack.v1.schema.json` as `validate:questions`) plus the B002
  cross-field rules: `category` is a key of the pack `categories` map, `id` unique in the
  pack, `answers[0]` one of `choices` for `multiple_choice`/`true_false`, `fibbage` has `___`
  in `prompt` and no `choices`, `image` has `media.image` and `source`. The `true_false`
  choices `["Tiesa", "Netiesa"]` rule is asked for in the generation prompt but not enforced
  by the validator, which only checks `answers[0]` is one of `choices`. Exits 0 with one line
  per pack, 1 with the offending field paths (`questions[3].category`). No path = usage, exit 1;
  `--help` prints usage and exits 0.
- `npm run questions:ai -- --pack <pack> --category <slug> --count <n> [--type <type>]
  [--difficulty <easy|medium|hard>] [--label <label>] [--help]` — one chat-completions request
  to an OpenAI-compatible API, then validate, dedupe and append to `data/questions/<pack>.json`.
  `--count` must be between 1 and 50. `--type` and `--difficulty` are checked against the
  schema enums before any request is sent. The optional `--label <label>` sets the Lithuanian
  label used when the pack is created or a new category key is added; without it the label is
  derived from the slug (`gamta` -> `Gamta`, only the first character is capitalised) — pass
  `--label` for anything but a single-word slug.
  `--help` prints the same usage and exits 0.
- `npm run questions:image -- --pack <pack> --category <slug> --count <n> [--mode
  classic|fibbage] [--difficulty <level>] [--budget <usd>] [--label <label>] [--help]` —
  same `npm run questions:image` script, `image` subcommand of `scripts/questions.mjs`. See
  the image section below.

## Image questions (S21)

One run searches Wikimedia Commons for the category (the `--label`, or the slug with spaces)
and asks the chat API for one Lithuanian question per image, up to `--count` images.

- Commons request: `action=query&generator=search&gsrsearch=filetype:bitmap <topic>&gsrnamespace=6`
  (namespace 6, bitmap files only) with `prop=imageinfo`, `iiprop=url|extmetadata`,
  `iiurlwidth=1280` and `formatversion=2`. A descriptive `User-Agent`
  (`KvizerisAuthoringCli/0.1 (dev-time question authoring CLI)`) is sent, requests are serial,
  and a `429` waits out `Retry-After` (capped to 30 s, two retries). Responses are read in
  both formatversion=1 (pages object) and formatversion=2 (pages array) shapes.
- Attribution mapping (R4): `extmetadata.LicenseShortName` -> `source.license`, HTML-stripped
  `extmetadata.Artist` (falling back to `Credit`) -> `source.text`, `descriptionurl` ->
  `source.url`, and the 1280 px `thumburl` -> `media.image`. Image bytes are never downloaded
  and no image file is stored (D033). An entry is dropped before any chat call when it lacks
  a thumbnail, licence or author, or when either URL is not https on
  `commons.wikimedia.org`/`upload.wikimedia.org`.
- The model writes the id, prompt, `answers`, classic `choices` and `media.alt`. The CLI
  overwrites `category`, `difficulty` (from the flags), `type`, `media.image` and the whole
  `source` block with the fixed values, so the attribution can never be hallucinated.
  `--mode classic` (default) asks for `type: image`, 4 choices with `answers[0]` among them;
  `--mode fibbage` asks for `type: fibbage`, exactly one `___`, 1-3 answers and no choices
  (any choices the model adds are stripped). Both modes require a non-empty Lithuanian
  `media.alt`.
- Validation adds those image rules on top of `validateQuestion`; duplicates are dropped with
  the same reasons as `questions:ai` (duplicate id, duplicate prompt, case-insensitive,
  against the pack and earlier images in the run). The pack is written once at the end via
  `.tmp` + rename, so a failed Commons or chat response exits 1 and writes nothing.
- Each chat call appends one JSONL line to `logs/questions-ai.jsonl` (same record shape,
  `requested: { count: 1, type: image|fibbage, difficulty }`), and the run prints the
  per-call usage line, kept/dropped counts with a reason per drop, the log path and the
  cumulative cost.

### Budget cap (D043)

`--budget <usd>` (default `2.00`, must be a positive number) is checked before every chat
call against the cumulative cost in `logs/questions-ai.jsonl`. Once the logged total is at
or over the cap the run sends no further chat call, prints
`budget cap reached (D043): logged $<spent> of $<budget>; remaining $<x>. Raise --budget to
continue.`, still appends the questions already kept and exits 0. Because a call's own cost
is only known after it returns, the cap can be overshot by at most the cost of the last call
that started under it.

## Environment

`.env` in the project root is read by a small built-in parser when present; real environment
variables win. `LLM_API_KEY` (`OPENROUTER_API_KEY` accepted as a fallback), `LLM_BASE_URL`
(default `https://openrouter.ai/api/v1`), `LLM_MODEL` (default `deepseek/deepseek-v4.1-flash-1214`).

## Model output handling

The system prompt carries the schema, the ids and prompts already in the pack, and the R5
section 4 tone rules, including the proper-names rule (D047): titles of works (film, song,
album, book, game, painting, sculpture) stay in their original language inside the Lithuanian
sentence and are never translated into Lithuanian; foreign person and character names keep
their traditional Lithuanian form (Džeimsas Kameronas, Haris Poteris); foreign place and
country names stay Lithuanian (Vokietija, Lenkija); Lithuanian names stay Lithuanian. A
foreign work title stays uninflected in Lithuanian quotes and the sentence around it carries
the case; foreign person, character and place names in their Lithuanian form take ordinary
Lithuanian case endings. The prompt carries one correct example
(Kas režisavo filmą „Titanic“?) and one wrong example (Kas režisavo filmą „Titanikas“?). The reply may be bare JSON or a fenced ```json block; an object with a
`questions` array is accepted too. Each candidate is validated on its own, then dropped if its
id is taken or its prompt duplicates one already in the pack or one already kept earlier in the
same reply (case-insensitive, trimmed). The CLI prints kept/dropped counts and a reason per
dropped question, and validates the merged pack before writing it. Nothing is written when no
question survives; the run then prints `(nothing written)` instead of a pack path.

`--count` is what the prompt asks the model for, not a hard cap: every valid extra question in
the reply is kept and appended as well. The chat request times out after 120 s.

The first `questions:ai` run against a hand-written pack rewrites the whole file with
`JSON.stringify(..., null, 2)`, so inline `answers`/`choices` arrays written on one line are
expanded to one item per line. The pack stays valid, but expect the existing questions to
appear in the diff of that commit.

## Call log and cost

Every `npm run questions:ai` and `npm run questions:image` chat call appends one JSON line to `logs/questions-ai.jsonl`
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
