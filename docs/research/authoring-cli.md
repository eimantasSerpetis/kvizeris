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
- `npm run questions:image -- --pack <pack> --category <slug> --count <n> [--topic <query>]
  [--mode classic|fibbage] [--difficulty <level>] [--budget <usd>] [--label <label>]
  [--help]` — same `npm run questions:image` script, `image` subcommand of
  `scripts/questions.mjs`. See the image section below.

## Image questions (S21)

One run resolves candidate images for a topic query and asks the chat API for one Lithuanian
question per image, up to `--count` images. `--topic <query>` sets that query independently
of the category (e.g. `--topic "Eiffel Tower"` for category `architektura`); without it the
query is the `--label`, or the category slug with hyphens replaced by spaces.

- Topic resolution: Commons `generator=search` currently answers
  `cirrussearch-too-busy-error` for every query, so `--topic` resolves the topic through
  Wikipedia first: `https://en.wikipedia.org/w/api.php?action=query&titles=<topic>&prop=pageimages&piprop=thumbnail|name&pithumbsize=1280&format=json&formatversion=2`
  with the same descriptive `User-Agent`. When the page has a `pageimage`, the CLI reads that
  file from Commons by title
  (`action=query&titles=File:<pageimage>&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=1280&format=json&formatversion=2`)
  and normalises it through the same `parseCommonsSearch` path (allowed hosts, `utm_*`
  stripping, artist/licence/description fields). When the page has no `pageimage`, or the
  entry fails the image checks (missing thumbnail, licence or author), the run falls back to
  the Commons `generator=search` query below; without `--topic` (default query) only the
  Commons search runs.
- Commons search fallback: `action=query&generator=search&gsrsearch=filetype:bitmap <topic>&gsrnamespace=6`
  (namespace 6, bitmap files only) with `prop=imageinfo`, `iiprop=url|extmetadata`,
  `iiurlwidth=1280` and `formatversion=2`. A descriptive `User-Agent`
  (`KvizerisAuthoringCli/0.1 (dev-time question authoring CLI)`) is sent, requests are serial,
  and a `429` waits out `Retry-After` (capped to 30 s, two retries). Responses are read in
  both formatversion=1 (pages object) and formatversion=2 (pages array) shapes.
- MediaWiki API errors: search and lookup failures such as `cirrussearch-too-busy-error`
  arrive as HTTP 200 with an `error` body and no `query.pages`. The CLI prints them to stderr
  as `Commons search failed: cirrussearch-too-busy-error` (also
  `Wikipedia page image lookup failed: <code>` and `Commons file lookup failed: <code>`), and
  exits 1 without writing anything when no images could be fetched because of such an error.
  A search that simply has no hits still exits 0 with `kept 0, dropped 0`. When a fallback
  still produced images, the warning is printed and the run continues (exit 0).
- Attribution mapping (R4): `extmetadata.LicenseShortName` -> `source.license`, HTML-stripped
  `extmetadata.Artist` (falling back to `Credit`) -> `source.text`, `descriptionurl` ->
  `source.url`, and the 1280 px `thumburl` -> `media.image`. Both URLs have `utm_*` tracking
  parameters stripped (`utm_source`, `utm_campaign`, `utm_content` — Commons now appends them);
  any other query parameter is kept, and a URL whose only parameters are `utm_*` comes back
  bare. Image bytes are never downloaded and no image file is stored (D033). An entry is
  dropped before any chat call when it lacks a thumbnail, licence or author, or when either
  URL is not https on `commons.wikimedia.org`, `upload.wikimedia.org` or
  `thumb.wikimedia.org` (live `thumburl` responses now come from the thumb host).
- Picture context for the prompt (never copied onto the question): HTML-stripped and
  whitespace-collapsed `extmetadata.ImageDescription` -> `description`, cut to about 300
  characters with an ellipsis, and HTML-stripped `extmetadata.ObjectName` -> `objectName`.
  `buildImagePrompt` prints `- Commons object name: ...` and `- Commons description: ...` in
  the system message when they are non-empty and leaves both lines out when the metadata is
  missing. The prompt tells the model to write the question only if the description confirms
  what the picture shows, and to make `media.alt` match the picture and the question.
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
  per-call usage line, kept/dropped counts with a reason per drop, a `run total:` line
  summing every call's tokens and cost, the log path and the cumulative logged cost.

### Budget cap (D043)

`--budget <usd>` (default `2.00`, must be a positive number) is checked before every chat
call against the cumulative cost in `logs/questions-ai.jsonl`. A bare `--budget` with no
value is rejected with `--budget needs a USD amount` instead of silently meaning `$1.00`;
the same applies to a bare `--topic`. Once the logged total is at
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
Lithuanian case endings. When `--type fibbage` is used, the prompt appends the D044/S23 fibbage
tone block (`FIBBAGE_TONE`); `questions:image --mode fibbage` appends the image counterpart
(`FIBBAGE_IMAGE_TONE`). The prompt carries one correct example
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
