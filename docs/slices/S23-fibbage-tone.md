# S23: Fibbage tone refresh (funnier, harder to guess)

## Goal

Make fibbage less bland: more surprising and obscure facts, trickier wording, and adult/NSFW
humour where it stays tasteful, so the truth is hard to guess and lies are fun. The user
confirmed the tone (D044) with a **tad more NSFW** than the first draft; the approved tone
block is below and must be used for the prompt and the review.

## Scope

`data/questions/*.json` (fibbage questions), `scripts/questions.mjs` (the fibbage part of
the generation prompt), `docs/research/R5-style.md` (fibbage tone note), `docs/reviews/`.

## Inputs

- `docs/decisions.md` D044 (proposed), D016, D020, D043.
- `docs/research/R5-style.md` section 4, `docs/slices/S11-authoring.md`, `S22`.

## Constraints

- Add this fibbage tone block to the generation prompt (`--type fibbage`):
  - The blank is a surprising, concrete, verifiable fact: an odd number, a strange custom,
    a counter-intuitive detail, an absurd historical footnote. Never a dictionary word or an
    obvious next word (no "arklio jauniklis vadinamas ___").
  - The prompt gives enough context to make a plausible lie easy, but it must not hand over
    the answer: do not name the country, the person or the giveaway clue next to the blank.
    Aim for the reaction "no way — really?", not "obviously".
  - Wording is dry, conversational and a little mischievous. Adult/NSFW humour is welcome and
    a notch bolder than mild where it stays tasteful: sexual innuendo and double entendres,
    awkward bodily facts, drunken debauchery, bizarre bedroom customs and historical smut —
    the kind of line that makes a party table gasp and laugh, not cringe.
  - Hard limits: no explicit or pornographic description, no sexual content involving minors,
    no slurs, no harassment or mocking of players or groups, nothing encouraging illegal or
    dangerous acts, no medical or financial misinformation, no current politics. Tease the
    situation, never a nationality, gender or religion.
  - The truth stays a real, checkable fact, with 1-3 short accepted answers in correct
    Lithuanian case (plus natural variant spellings/numbers where relevant). The prompt keeps
    exactly one `___`, no choices, one sentence, about 25 words at most, no abbreviations.
  - For image fibbage: use the picture for the odd detail, not as a signpost — do not ask for
    the name of the landmark or country the photo obviously shows.
  - Bluff copy (UI) teases the lie, never the player.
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
