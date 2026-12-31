# S27: Proper names stay in their original language — rule and prompt

## Goal

Stop translating the names of works and people into Lithuanian: a film title, song title,
band name, book title or a foreign person's name stays in its original language (usually
English) inside the Lithuanian sentence, while Lithuanian names stay Lithuanian. This slice
changes the rule, the generation prompt and the docs; the existing packs are cleaned up in
S28.

## Scope

`scripts/questions.mjs` (the generation prompt / tone rules, validator wording if needed),
`docs/research/R5-style.md` (question style section), `docs/research/authoring-cli.md`,
`docs/research/R2-question-format.md` if it states the language rule, `tests/questionsCli.test.ts`.

## Inputs

- `docs/decisions.md` D047 (proposed, to be accepted by the user before this slice starts).
- `scripts/questions.mjs` `TONE_RULES` and `buildPrompt` (`src/web/` is untouched).
- The play-test finding: translated film and song titles ("...Krikštatėvis..." style) make
  questions hard to understand or unrecognisable.

## Constraints

- The rule text in the prompt says: titles of works (film, song, album, book, game,
  painting, sculpture) stay in their original language inside the Lithuanian sentence;
  never translate a title. Foreign person and character names keep their traditional
  Lithuanian form, foreign place/country names stay Lithuanian, Lithuanian names stay
  Lithuanian. Add one correct and one wrong example to the prompt so the model sees the
  difference.
- The sentence around the name is still correct Lithuanian, with the name inflected the way
  Lithuanian normally handles foreign names (or left uninflected in quotes) — state the
  convention the prompt asks for.
- Apply the same wording in `docs/research/R5-style.md` and `docs/research/authoring-cli.md`
  so the docs, the prompt and S28 agree.
- No validator change that would reject existing packs; the existing packs are cleaned in
  S28. Do not add a dependency, do not touch the game code or protocol.
- Add a test asserting the prompt contains the new rule (the existing CLI test style).

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build` exit 0.
2. `npm run validate:questions` still exits 0 over the current packs.
3. The prompt in `scripts/questions.mjs` contains the rule plus one positive and one
   negative example; the CLI test asserts it.
4. `docs/research/R5-style.md` and `docs/research/authoring-cli.md` carry the same rule.

## OUT OF SCOPE

Rewriting existing questions (S28), changed question schema, new categories.

## RETURN

`AGENTS.md` result format with the new prompt wording.
