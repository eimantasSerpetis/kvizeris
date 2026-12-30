# S23: Fibbage tone refresh (funnier, harder to guess)

## Goal

Make fibbage less bland: more surprising and obscure facts, trickier wording, and mild
adult/NSFW humour where it stays tasteful, so the truth is hard to guess and lies are fun.
The user confirms the tone after a few play sessions; adjust the tone guide here before
running this slice.

## Scope

`data/questions/*.json` (fibbage questions), `scripts/questions.mjs` (the fibbage part of
the generation prompt), `docs/research/R5-style.md` (fibbage tone note), `docs/reviews/`.

## Inputs

- `docs/decisions.md` D044 (proposed), D016, D020, D043.
- `docs/research/R5-style.md` section 4, `docs/slices/S11-authoring.md`, `S22`.

## Constraints

- Add a fibbage tone block to the generation prompt (`--type fibbage`): the blank is a
  surprising, concrete fact that is genuinely hard to guess (not an obvious natural word);
  prompts may use dry humour and mild adult/NSFW situations where a party would laugh, but
  never slurs, harassment, or anything illegal; the answer stays a verifiable fact with
  1-3 short accepted variants in correct case; bluff copy teases the lie, never the player.
- Refresh the existing fibbage set (about 120 per pack) or add a sizeable new fibbage
  batch per pack; keep the pack schema, ids sequential and the pack valid.
- Budget (D043): hard cap **$2.00** unless the user raises it; check the cumulative cost in
  `logs/questions-ai.jsonl`; stop and report what remains at the cap.
- Review the new/rewritten fibbage questions with `question-author` runs (facts and
  Lithuanian), and keep the 60/60 true_false balance and the rest of the mix untouched.
- Update the S22/S12 style rule if the tone changes the R5 fibbage examples.

## Acceptance

1. Packs pass `npm run questions:check` and `npm run validate:questions`.
2. Counts per pack reported; 10 sample questions from the new tone in the result; the user
   has seen the samples and approves the tone before the commit.
3. Cost report under the cap.

## OUT OF SCOPE

Classic questions, image questions (S22), schema changes, UI.

## RETURN

`AGENTS.md` result format with samples, counts, cost and the tone guide text.
