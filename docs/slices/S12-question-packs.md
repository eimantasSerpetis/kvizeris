# S12: Question packs

## Goal

Build a large Lithuanian seed question library: 10 categories, 600 questions each (6000
questions in total), across the three playable types (`multiple_choice`, `true_false`,
`fibbage`), so a party rarely repeats a question. The user reviews the Lithuanian text.

## Scope

`data/questions/*.json` (one pack file per category). Produced by the authoring CLI (S11)
and `question-author` subagents; the delegator merges, validates and commits. No code
changes.

## Inputs

- `docs/decisions.md` D016, D020, D022, D025; `docs/research/R2-question-format.md`,
  `docs/research/R5-style.md` section 4; `schemas/question-pack.v1.schema.json`;
  `scripts/questions.mjs` from S11 (`questions:ai`, `questions:check`).

## Target

- 10 categories, one pack file each at `data/questions/<slug>.json`, 600 questions per
  file. Proposed categories (final slugs can be adjusted, keep 10):
  `geografija` (Geografija), `istorija` (Istorija), `gamta` (Gamta), `mokslas` (Mokslas),
  `kultura` (Kultūra), `lietuva` (Lietuva), `sportas` (Sportas), `menas` (Menas),
  `kinas` (Kinas), `pasaulis` (Pasaulis).
- Per category mix: 360 `multiple_choice` (4 choices, `answers[0]` one of them),
  120 `true_false` (choices `Tiesa` / `Netiesa`), 120 `fibbage` (prompt with `___`,
  1-3 accepted answers in correct case, no `choices`). Total across all files: 3600 / 1200
  / 1200.
- Ids `kategorija-001` .. `kategorija-600`, unique per pack. No duplicate prompts inside a
  pack (case-insensitive), no near-identical variants.
- Difficulty spread per pack roughly 40% `easy`, 40% `medium`, 20% `hard`.
- Lithuanian: correct diacritics, one clear correct answer per choice question, facts
  checkable and unambiguous (avoid shifting records, disputed facts, "which of these"
  with two right answers), no placeholders like "Kažkas". `source.text` short and honest
  (no invented URLs).
- `media` absent in this slice; image questions come in S13.

## How to produce the volume

- Use the S11 CLI `npm run questions:ai -- --pack <slug> --category <slug> --count <n>` to
  generate draft batches (e.g. 50 per call) per category and type; then validate with
  `npm run questions:check -- data/questions/<slug>.json`.
- Use `question-author` runs to review/repair batches: fix wrong facts, awkward Lithuanian,
  duplicate or ambiguous items. One run handles one category or a fixed batch; keep to the
  30-spawn session cap and batch generously (aim for one `question-author` run per
  category where the CLI handles the bulk, more only if the user pays for bulk runs).
- Batches are merged into the single per-category file by a merge step (script or
  `question-author`). No draft files are left in the repo.
- If the full 6000 is not reachable within the session budget, deliver complete
  categories first (600 each), report which categories remain, and leave the partial work
  in `data/questions/` valid and committed — never leave a pack failing validation.

## Acceptance

1. Every pack file passes `npm run validate:questions` and
   `npm run questions:check -- data/questions/<slug>.json` (exit 0).
2. Each of the 10 packs has 600 questions with the type mix above; report counts per pack
   and per type in the handoff.
3. `npm run typecheck`, `npm test`, `npm run build` still exit 0.
4. The user has seen the handoff summary (counts per category/type, any category not
   finished, sample of 10 questions) before the commit.

## OUT OF SCOPE

Code changes, images, audio, new question types, changing the schema.

## RETURN

`AGENTS.md` result format with per-pack counts, validation output, and any category not
finished.
