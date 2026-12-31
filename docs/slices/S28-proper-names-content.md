# S28: Proper names content cleanup

## Goal

Phase 1 of the cleanup (D047): in `data/questions/kinas.json` put every film title back in
its original language inside the Lithuanian sentence (prompt, choices, answers and
`source.text`), keeping person and character names in their traditional Lithuanian form and
every question valid and unchanged in meaning. Phases 2-3 (menas/kultura, lietuva/istorija/
sportas leftovers) are S29 and S30.

## Scope

`data/questions/*.json` (only the affected questions), `docs/research/R7-proper-names-scan.md`
(the scan report, written by the delegator or the authoring pass), `logs/questions-ai.jsonl`
(append only, if the LLM CLI is used).

## Inputs

- `docs/decisions.md` D047 (proper-name rule, revised: titles original, person/character and
  place names stay Lithuanian) and D043 (hard USD budget cap), and the S27 prompt rule.
- `docs/research/R7-proper-names-map.md` — the delegator's title mapping for the pack.
- Scan heuristic: questions in the packs whose prompt or choices contain a transliterated
  or translated title/name (e.g. Lithuanianised film or song titles, `filmas "..."`,
  `daina "..."`, `grupė "..."`, `knyga "..."`, foreign names with Lithuanian endings), or
  the answers/`source.text` naming a work.

## Constraints

- **Budget first.** Before any LLM call, name the cap in USD (default $2.00, D043) from
  `logs/questions-ai.jsonl`; stop at the cap and report what remains. A deterministic scan
  and a scripted or hand edit need no budget.
- Only the affected questions change; keep `id`, `type`, `difficulty`, `choices` shape,
  `answers[0]` in `choices`, fibbage `___` and `answers`, and `source` intact. Do not
  reorder keys or reformat packs beyond the edited question (B036 is a separate pass).
- Keep the Lithuanian sentence grammatical around the original-language name; keep the
  question readable aloud within the R5 25-word limit and the same difficulty.
- No new questions and no deletions; no schema or game-code change.
- Run `npm run validate:questions` and `npm run questions:check` on every touched pack;
  report the list of touched ids and the count per pack.
- A review pass (`reviewer` or `question-author` review) checks each changed question for
  Lithuanian grammar, correct original name and unchanged meaning.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm build` exit 0 (unchanged code, still green).
2. `npm run validate:questions` and `npm run questions:check` over all packs exit 0.
3. The scan report lists every scanned pack, the heuristic used, the ids changed, the ids
   left alone on purpose and the USD spent against the cap.
4. Each changed question is reviewed and passes.

## OUT OF SCOPE

New content, B031-B036 content cleanup, UI or game code, changed schema.

## RETURN

`AGENTS.md` result format with the touched packs, id counts and the budget line.
