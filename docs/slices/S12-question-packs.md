# S12: Question packs

## Goal

Replace the S02 placeholder questions with a real Lithuanian seed set written by
`question-author`, several categories, all three playable types (`multiple_choice`,
`true_false`, `fibbage`), so a party can play a full classic and fibbage game. The user
reviews the Lithuanian text.

## Scope

`data/questions/*.json`. Run by `question-author` subagents; the delegator validates and
commits. No code changes.

## Inputs

- `docs/decisions.md` D016, D020, D022, D025; `docs/research/R2-question-format.md`,
  `docs/research/R5-style.md` section 4; `schemas/question-pack.v1.schema.json`;
  `data/questions/lt-basics.json` as the shape reference.

## Constraints

- Packs: `data/questions/lt-pagrinda.json` (a replacement general pack) and the existing
  `lt-basics.json` updated, or one pack per category — pick per run and keep it small.
- Target: about 40 questions in total: at least 4 categories (e.g. `geografija`,
  `istorija`, `gamta`, `kultura`, `mokslas`, `lietuva`), at least 20 `multiple_choice`
  (4 choices), 8 `true_false` (choices `Tiesa`/`Netiesa` in that order), 12 `fibbage`
  (prompt with `___`, 1-3 accepted `answers` in correct grammatical case, no `choices`).
- Lithuanian: correct diacritics, one clear correct answer per choice question, no
  ambiguous geography/facts, no duplicates of prompts or ids, ids `kategorija-001` style.
  `source.text` short and honest (no fake URLs).
- Each `question-author` run writes one new pack file; the delegator merges and validates.
- Length: aim for 4 runs of ~10 questions (10 per run), one at a time (D009).
- `npm run validate:questions` and `npm run questions:check` (S11) must pass on every file.

## Acceptance

1. `npm run validate:questions` exits 0 for all packs; `npm run questions:check` on each
   pack exits 0.
2. Counts meet the targets above (report per type and category).
3. `npm run typecheck`, `npm test`, `npm run build` still exit 0.
4. The user has seen the question list for review (shown in the handoff summary, with
   counts; full text lives in the pack files).

## OUT OF SCOPE

Code changes, images, audio, new question types.

## RETURN

`AGENTS.md` result format with per-run counts and validation output.
