# S22: Image question content (classic + fibbage)

## Goal

Populate the library with real image questions: classic image questions sprinkled at
random across all 10 categories, and fibbage image questions, so image questions show up in
normal games; also clear the pack-content nits B031-B036 while touching the packs.

## Scope

`data/questions/*.json` (image questions and the B031-B036 cleanups), `docs/reviews/`
content review files. No code changes unless the S21 generator has a bug (report it).

## Inputs

- `docs/decisions.md` D033, D037, D042, D043.
- `docs/slices/S21-image-generator.md` (`npm run questions:image`), S12 spec/mix rules.
- `docs/backlog.md` items B031, B032, B033, B034, B035, B036.

## Constraints

- Target content: about **8 classic image questions per pack** (10 packs -> ~80) and about
  **3 fibbage image questions per pack** (~30); spread across difficulties (roughly 40/40/20)
  and across topics inside each category so the images feel varied and random in play.
- Each question: `media.image` = absolute https Wikimedia Commons 1280 px thumb,
  `media.alt` Lithuanian, `source.text` (Commons author), `source.url` (file page),
  `source.license` (short name); ids continue the pack sequence (`<slug>-NNN`, next free
  numbers); classic image = `type: image` with 4 choices and `answers[0]` in choices;
  fibbage image = `type: fibbage` with one `___`, no `choices`, 1-3 answers. No stored
  image files, no `source.url` on non-image questions.
- Budget (D043): hard cap **$2.00** for LLM calls in this slice (Commons API is free);
  check the cumulative cost in `logs/questions-ai.jsonl`, stop and report what remains if
  the cap would be exceeded. You may raise the cap only if the user says so in the session.
- Review: after generation, `question-author` review batches (one run per category or a
  few categories per run, as composable within 30 spawns) fix wrong facts, awkward
  Lithuanian, ambiguous images (the picture must clearly show the answer), flag images
  whose licence/credit is wrong.
- Also fix B031-B036 with targeted edits while touching the packs: cross-pack duplicate
  prompts (122 groups), same fact twice inside a pack across classic types, inconsistent
  `source.text` ("Šaltinis: " prefix, blanket "IMDb"), long template runs, loose difficulty
  labels, non-uniform key order (and `geografija-007` choice naming). Keep the S12 mix
  (360 MC / 120 TF / 120 fibbage + the new image questions) and the 60/60 Tiesa/Netiesa
  balance.
- Every pack must pass `npm run questions:check` and `npm run validate:questions`.

## Acceptance

1. All 10 packs pass `npm run questions:check` and `npm run validate:questions`.
2. Per-pack counts reported: total, classic image count, fibbage image count, plus the
   unchanged 360/120/120 base mix and the 60/60 true_false balance.
3. Sample of 10 new image questions (prompt, choices/answers, image URL, credit) in the
   result and the user has seen the summary before the commit.
4. Cost report: LLM calls, total USD spent, cumulative log cost, under the cap.
5. B031-B036 listed as fixed (or remaining with reason).

## OUT OF SCOPE

Audio/music, new question types, schema changes, changing the game code, the fibbage tone
refresh (S23).

## RETURN

`AGENTS.md` result format with per-pack counts, sample, cost report and B-ids.
