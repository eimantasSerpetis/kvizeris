# S21: Image question generator (CLI)

## Goal

Extend the authoring CLI so a host can generate validated image questions with real
Wikimedia Commons images and attribution: `npm run questions:image -- --pack <pack>
--category <slug> --count <n> [--mode classic|fibbage] [--difficulty <level>] [--budget
<usd>]`. The game itself still never calls the internet.

## Scope

`scripts/questions.mjs` (or a new `scripts/image-questions.mjs` + one `package.json`
script), `tests/questionsCli*.test.ts`, `docs/research/authoring-cli.md`,
`.env.example` (only if a new variable is added).

## Inputs

- `docs/decisions.md` D013, D016, D032, D033, D043.
- `docs/research/R4-images.md` (Commons API, attribution fields), `docs/research/R2-question-format.md`,
  `schemas/question-pack.v1.schema.json`, `scripts/questions.mjs`, `docs/slices/S13-image-questions.md`
  for the three hand-made image questions as a shape reference.

## Constraints

- Commons API: search a topic query for the category (bitmap files, namespace 6), read
  `imageinfo` with `iiprop=url|extmetadata`, take `LicenseShortName` -> `source.license`,
  `Artist` (HTML stripped) -> `source.text`, `descriptionurl` -> `source.url`, and a 1280 px
  `thumburl` (`iiurlwidth=1280`) as `media.image` (absolute https). Descriptive
  `User-Agent`, serial requests, honour `Retry-After`; never download the image bytes and
  never store image files.
- Ask the LLM (same `LLM_*` env, same chat log + cost logging + `usage: { include: true }`)
  to write one question about the chosen image: classic -> `type: image`, 4 choices,
  `answers[0]` in `choices`, Lithuanian prompt and `media.alt`; fibbage -> `type: fibbage`,
  prompt with exactly one `___`, 1-3 accepted answers, no `choices`, Lithuanian prompt and
  `media.alt`. Category and difficulty come from the flags.
- Validate with the schema + cross-field rules + URL checks (https, commons/upload
  host), drop duplicate ids and duplicate prompts (case-insensitive, against the pack and
  in-batch), append to `data/questions/<pack>.json` (atomic `.tmp` + rename), print
  kept/dropped counts and reasons, the per-call tokens/cost and the cumulative cost.
- **Budget cap (D043):** `--budget <usd>` (default 2.00) read against the cumulative cost
  in `logs/questions-ai.jsonl`; before each LLM call check the running total and stop with
  a clear message instead of exceeding the cap.
- Pure helpers exported for tests: Commons query/URL/thumb builder, metadata parser,
  question assembly, budget gate, prompt builder. Tests use fake `fetch` for both the
  Commons API and the LLM (no real network); the existing CLI behaviour and tests stay
  green.
- `--help` documents the new subcommand; `.env.example` unchanged unless a new variable is
  needed.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build` exit 0.
2. `npm run questions:image -- --help` prints usage and exits 0.
3. Unit tests: Commons metadata -> `media.image` (1280 px https thumb), `media.alt`,
   `source.text/url/license`; classic and fibbage assembly shapes pass `validatePack`;
   duplicate id/prompt dropped with reason; budget gate stops before the call that would
   exceed the cap; a failed Commons or LLM response exits non-zero without writing.
4. The real API is not called in tests.

## OUT OF SCOPE

Generating the bulk content (S22), downloading/resizing images, a Commons search UI,
changing the game server.

## RETURN

`AGENTS.md` result format with the new usage text, the new package.json script name and
the budget behaviour.
