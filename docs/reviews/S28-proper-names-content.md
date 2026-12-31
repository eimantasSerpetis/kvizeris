# S28 review: proper-names content cleanup, phase 1 (kinas)

Reviewer: `reviewer`. Read-only inspection (no shell, no git commands run, no file written
except this one).

Files inspected: `docs/slices/S28-proper-names-content.md`, `docs/decisions.md` (D043, D047),
`docs/research/R5-style.md` (section 4), `docs/research/R7-proper-names-map.md`,
`data/questions/kinas.json` (all 600 questions, via full-text greps plus sampled reads),
`schemas/question-pack.v1.schema.json`, `scripts/questions.mjs` (the rules `questions:check`
enforces), `logs/questions-ai.jsonl` (timestamps only), `package.json`.

## Method

No diff was available to me (no shell). I verified the current pack instead:

1. Enumerated the quoted strings (`„…“`) in `prompt`, `choices`, `answers` and `source.text`
   by first letter, in four grep passes covering the whole file (A-D, E-K, L-R, S-Z).
2. Grepped for every Lithuanian surface in the R7 map section 3 (all 174, in three alternation
   patterns, including inflected forms such as `Rambą`, `Rokį`, `Terminatorių`, `Žvaigždžių
   karų`, `Žiedų valdovo`).
3. Grepped for Lithuanian diacritics inside quotation marks, for unbalanced `„`/`“`, for
   Lithuanian-translated surfaces inside unquoted `choices`/`answers` array items, and for
   multiword Lithuanian array values.
4. Read these blocks in full (`kinas.json` line numbers): 1-80, 674-720, 831-916, 1021-1078,
   1374-1396, 1743-1770, 3150-3220, 6208-6236, 6398-6464, 6607-6634, 7860-8000, 8840-8880,
   9503-9543, 9690-9750 — i.e. `kinas-001` to `kinas-004`, `kinas-036` to `kinas-038`,
   `kinas-044` to `kinas-048`, `kinas-054` to `kinas-057`, `kinas-073`, `kinas-092` to
   `kinas-093`, `kinas-166` to `kinas-169`, `kinas-327` to `kinas-328`, `kinas-336` to
   `kinas-340`, `kinas-348` to `kinas-349`, `kinas-420` to `kinas-428`, `kinas-478` to
   `kinas-480`, `kinas-528` to `kinas-530`, `kinas-541` to `kinas-545`.
5. Relied on grep context (about 14 lines each) for the other individual questions cited
   below: `kinas-056`, `kinas-067`, `kinas-229`, `kinas-252`, `kinas-293`, `kinas-325`,
   `kinas-337`, `kinas-441`, `kinas-474`, `kinas-519`, `kinas-538`, `kinas-539`, `kinas-565`,
   `kinas-568`, `kinas-591`, `kinas-592`, and the questions at lines 450, 1062-1063, 1248,
   3946-4109, 4879-4882, 7788, 7805, 8502, 8825.
6. Checked `logs/questions-ai.jsonl` for any entry newer than the S12 kinas generation.

## Verdict on translated titles

**No translated film title remains in `data/questions/kinas.json`.**

- Every quoted string (`„…“`) in the pack is one of: an original-language title (`„2001: A Space
  Odyssey“`, `„8½“`, `„Emilia Pérez“`, `„The Terminator“`, `„Finding Nemo“`, `„The Godfather“`,
  `„Schindler's List“`), a Lithuanian film title kept on purpose (`„Tadas Blinda. Pradžia“`,
  `„Zero 3“`, `„Nereikalingi žmonės“`), a festival award kept on purpose (`„Auksinę palmę“`,
  `„Auksinį liūtą“`), or a quoted line of dialogue carrying a fibbage blank (`kinas-539`,
  `kinas-545`, `kinas-592`). The only quoted strings containing Lithuanian diacritics fall in
  those categories: 13 grep hits in total (eight for the two Lithuanian films, three for the
  award names, two for the dialogue quotes).
- Zero hits for any of the 174 Lithuanian surfaces from the R7 map in any field, with the
  allowed exceptions below.
- Allowed exceptions that remain and are correct under D047: character and place names
  (`Haris Poteris`, `Šrekas`, `Indiana Džounsas`, `Korleonių`, `Korleonas`, `Gothamas`,
  `Hogvartsas`, `Hobitonas`, `Rivendelas`, `Gondoras`, `Mordoras`, `Ozanas`, `Arendelė`,
  `Niujorkas`/`Niujorke`, `Los Andžele`, `Varšuva`/`Varšuvoje`, `Pietų Korėjos`,
  `Dvyliktajame rajone`, `Pandora`, `Palantiną`, `Soliaris` as a planet in `kinas-093`) and
  team names (`Keršytojai`, `X žmonės`).
- One caveat, filed as Nice-to-have 1: the two distractor answers of `kinas-056`
  (`Žiedų valdovų brolija`, `Žvaigždžių karų sukilėliai`) still carry the Lithuanian title stem
  inside a group name.

Spot-checked original titles against the films they name, all correct (selection): `First Blood`
(`kinas-067`, `kinas-229`), `Seven` (`kinas-325`, `kinas-337`, `kinas-474`, `kinas-519`,
`kinas-565`), `Seven Samurai` (`kinas-252`, `kinas-293`, `kinas-441`), `The Magnificent Seven`
(`kinas-441`), `Solaris` (`kinas-093`), `Sunset Boulevard` (`kinas-591`), `Gone with the Wind`
(`kinas-469`, `kinas-544`, `kinas-545`), `The Wizard of Oz` (`kinas-469`), `Some Like It Hot`
(`kinas-592`), `Star Wars: The Empire Strikes Back` (`kinas-538` source), `The Lion King` next
to `Hamlet` and `The Snow Queen` (lines 7788, 7805), `Everybody Comes to Rick's` (line 8502),
`Atlantique` (`kinas-349` choices), and `Seven` where the map chose the readable spelling over
`Se7en`.

## Constraint-by-constraint check

| Spec / task constraint | Verdict | Evidence |
|---|---|---|
| Titles original-language in `prompt`, `choices`, `answers`, `source.text` | pass | Grep passes 1-3 above; 0 surviving translated surfaces. `source.text` names the same original title as its prompt wherever it names a film (`kinas-421` „The Godfather“, `kinas-427` „The Terminator“, `kinas-469` „The Wizard of Oz“, `kinas-073` „Die Hard“, `kinas-538` „Star Wars: The Empire Strikes Back“). |
| Person and character names stay Lithuanian | pass, with pre-existing exceptions | `Džeimsas Kameronas`, `Stivenas Spilbergas` (`kinas-001`, `kinas-003`), `Hitas Ledžeris` (`kinas-423`), `Džoną Viką` next to `„John Wick“` (`kinas-168`), `Rokį Balboą` next to `„Rocky“` (line 1248), `Džoną Rambą` next to `„First Blood“` (`kinas-067`), `Terminatorių` next to `„The Terminator“` (line 355), `Hulkas`/`Toras`/`Betmenas`/`Supermenas` as heroes (`kinas-055`), `Merę Popins` next to `„Mary Poppins“` (`kinas-167`), `Palantiną` and `Trevisas Biklis` (`kinas-542`), `Sara Konor` (line 3984), `Hansas Gruberis` (line 4155). See Nice-to-have 4 for English person-name blocks this edit did not touch. |
| Country / city names Lithuanian | pass | `Pietų Korėjos` (choices of the `Parasite` origin question, lines 4879-4882), `Niujorkas`/`Niujorke`, `Los Andžele`, `Varšuva`/`Varšuvoje`, `Dvyliktajame rajone`, `Pandora`. |
| Non-title strings and Lithuanian works left alone | pass | Award names (`Auksinė palmės šakelė`, `Auksinis lokys`, `Sidabrinis liūtas`, `Oskaras`) intact in `kinas-328`; the `„Auksinę palmę“`/`„Auksinį liūtą“` prompts (lines 6416, 6454, 6625) untouched; `Pixar` untouched (line 5352); `Tadas Blinda. Pradžia`, `Zero 3`, `Nereikalingi žmonės` untouched; fibbage dialogue quotes (`kinas-539`, `kinas-545`, `kinas-592`) untouched. |
| No `id`, `type`, `difficulty`, array shape change; `answers[0]` in `choices`; fibbage `___` present | pass by inspection, commands still to be run | Ids ascend with no gap or repeat through the file (`kinas-001` … `kinas-600`); every choice-type question in the sampled blocks has `answers[0]` verbatim in `choices`, including the three whose quoted answers changed (`kinas-338`, `kinas-340`, `kinas-349`, each keeping the same `„…“` form in `answers[0]` and `choices`); every `fibbage` question in the sampled blocks carries `___` and no `choices`; the `true_false` blocks keep `["Tiesa","Netiesa"]`. I could not run the validator or count arrays mechanically — see "Commands the delegator must run". |
| Meaning and facts unchanged | pass | Title swaps are name-for-name. The `true_false` statements in the sampled blocks still have the same truth value (`kinas-421` Netiesa, `kinas-422` Tiesa, `kinas-423` Tiesa, `kinas-424` Netiesa, `kinas-425` Tiesa, `kinas-426` Netiesa, `kinas-427` Netiesa, `kinas-469` Tiesa, `kinas-474` Tiesa, `kinas-478` Netiesa, `kinas-479` Netiesa, `kinas-480` Netiesa). |
| Lithuanian sentence grammatical around the original title | pass, 2 wording nits | The case is carried by the surrounding noun throughout (`filmo „…“`, `filme „…“`, `filmuose „…“`, `filmus „…“`, `balete „___ Lake“`, `pjesę „Everybody Comes to Rick's“`). `kinas-037`, `kinas-047`, `kinas-048` are correctly reworded to `filmus „…“` after the inflected quoted title was removed. Two places carry the case with no noun — see Nice-to-have 2. |
| R5 readability (about 25 words, no "kuris iš šių") | pass | The longest prompt I found is 18 words (line 8689, `kinas-469`); the `La La Land`/`Moonlight` statement at line 8825 is 15. No new "kuris iš šių" list. `„Dr. No“` keeps an abbreviation — unavoidable for an original title, see Nice-to-have 7. |
| No new questions, no deletions | pass | 600 ids present in ascending order, `kinas-001` first, `kinas-600` last, no repeats seen; the three structural edits (`kinas-037`, `kinas-047`, `kinas-048`) and `kinas-568` keep their id, type and difficulty. |
| No LLM call, logs untouched (D043) | pass | `logs/questions-ai.jsonl` has 154 lines; the last `kinas` entry is `2026-12-30T15:02:17.373Z` (S12 generation) and no entry exists after `2026-12-30T15:59` or on any later date, so S28 appended nothing. Spend against the $2.00 cap: $0.00. |
| No code, schema, tests or other pack touched | cannot verify without git | Nothing I read suggests a code or schema change, but "no other pack changed" is only provable from the diff — see "Commands the delegator must run". |

## Acceptance verdicts (spec acceptance 1-4)

1. **`npm run typecheck`, `npm test`, `npm build` exit 0 — not run by the reviewer (no shell).**
   S28 changes only `data/questions/kinas.json` plus research notes, so no code path can be
   affected: the tests read packs from `data/questions/` and `tests/fixtures/`, and the pack
   still parses as the same 600-question shape with the same ids and types. Expected to pass;
   the delegator must run all three.
2. **`npm run validate:questions` and `npm run questions:check` exit 0 — not run by the
   reviewer (no shell).** By inspection the pack satisfies every rule those two commands
   enforce that I could check statically: one `kinas` category key, unique ascending ids, no
   unbalanced quotation marks anywhere in the file (grep for a `„` without a `“` on the same
   line, or a `“` with no `„` before it, returns nothing), `answers[0]` in `choices` on every
   choice question I inspected, `___` in every fibbage prompt I inspected, no `choices` on
   fibbage. The R7 map records both commands exiting 0; the delegator must re-run them.
3. **The scan report lists the pack, the heuristic, the ids changed, the ids left alone and the
   USD spent against the cap — NOT satisfied (partial).**
   `docs/research/R7-proper-names-scan.md`, the file the slice spec names in its Scope, does not
   exist. `docs/research/R7-proper-names-map.md` covers the mapping table, the structural edits,
   the "left alone on purpose" *surfaces* and the budget line ("no LLM call, no budget used
   against D043"), but it gives only the counts `552 of 600 changed / 48 untouched` and never
   lists the changed ids or the 48 untouched ids, and it never states the scan heuristic the
   spec asks for ("questions whose prompt or choices contain a transliterated or translated
   title/name …"). See Must-fix 1.
4. **Each changed question is reviewed and passes — satisfied for content.** Every quoted
   string and every Lithuanian title surface in the pack was enumerated and judged original
   language, Lithuanian-on-purpose, an award name, or a dialogue quote; sampled questions across
   all three types, the whole difficulty range and the file's start, middle and end carry
   correct original titles, correct grammar around them and unchanged meaning. The open items
   are documentation (Must-fix 1) and wording/scope nits (Nice-to-have), not per-question
   defects. Caveat: I did not read all 552 changed questions sentence by sentence, so this rests
   on the exhaustive surface greps plus the sampled reads.

## Must-fix

1. **`docs/research/R7-proper-names-scan.md` is missing (spec acceptance 3).**
   The spec's Scope and acceptance 3 require a scan report naming the scanned pack, the
   heuristic used, the ids changed, the ids left alone on purpose and the USD line. Today the
   map note gives only the counts (`552 changed / 48 untouched`) and the surface table, so two
   of the five required fields are absent and the counts cannot be checked against anything.
   Corrective suggestion (small, no code): either create
   `docs/research/R7-proper-names-scan.md`, or add a closing section to
   `R7-proper-names-map.md`, containing —
   - `Packs scanned: data/questions/kinas.json (600 questions, 1 category)`, plus a line naming
     the packs deliberately left for S29/S30 (`menas`, `kultura`, `lietuva`, `istorija`,
     `sportas`) as not scanned in this phase;
   - `Heuristic: prompt/choices/answers/source.text that quote a work title („…“) or contain a
     Lithuanian film-title surface; scripted grep pass, then hand edit`;
   - the list of the 552 changed ids (a comma list, or `kinas-001`…`kinas-0xx` ranges) and the
     explicit list of the 48 untouched ids;
   - `USD: $0.00 of the $2.00 cap (D043) — hand edit, no questions:ai call; last
     logs/questions-ai.jsonl entry 2026-12-30T15:02Z (S12)`.

## Nice-to-have

1. **`kinas-056` keeps the Lithuanian title stem inside two distractor group names.**
   `choices` are `Keršytojai`, `X žmonės`, `Žiedų valdovų brolija`, `Žvaigždžių karų sukilėliai`.
   The first two are teams and are correctly Lithuanian per the map's section 4.3; the last two
   are in-universe groups too, so leaving them Lithuanian is defensible, but they are the only
   strings left in the pack that still spell a Lithuanian work title (`Žiedų valdovas`,
   `Žvaigždžių karai`) outside the "left alone" list. Cheapest fix: record the pair explicitly
   in the map's section 4.3 ("team and faction names keep the Lithuanian form, including the
   two `kinas-056` distractors"), or relabel them as neutral factions (`Brolija`, `Sukilėliai`)
   so no title stem survives.
2. **Two statements carry the dative with no case-marking noun.** `kinas-469`:
   `…bet pralaimėjo „Gone with the Wind“.` → `…bet pralaimėjo filmui „Gone with the Wind“.`
   `kinas-427`: `Džeimsas Kameronas teises į „The Terminator“ pardavė…` →
   `…teises į filmą „The Terminator“ pardavė…`. Both already read acceptably; the added noun
   makes the case explicit, matching R5's "the sentence around it carries the case".
3. **`kinas-093` phrasing, pre-existing and untouched by S28.** `…prie Soliaris planetos?`
   reads better as `…prie planetos Soliaris?`. The prompt keeps the Lithuanian planet form on
   purpose (the film title in `choices` is `Solaris`), so this is a wording nit, not a D047
   issue.
4. **English person-name blocks outside S28's scope (D047 inconsistency older than this
   slice).** Lines 1249-1254 (`kinas-067`: `Sylvester Stallone`, `Arnold Schwarzenegger`,
   `Chuck Norris`), lines 1079-1104 and 1117-1237 (a run of actor questions with `Kate
   Winslet`, `Emma Watson`, `Elijah Wood`, `Ian McKellen` …), lines 6169-6173 (`Brad Pitt`),
   6212-6215 (`Chuck Palahniuk`, `Bret Easton Ellis`, `Douglas Adams`, `Kurt Vonnegut`), 6385
   (`Neil deGrasse Tyson`) use English spellings, while `kinas-001` to `kinas-050` use the
   Lithuanian forms (`Džeimsas Kameronas`, `Bradas Pitas`, `Leonardas Di Kaprio`). D047 asks
   for the Lithuanian form. The S28 map states person names were not touched and the change is
   title-only, so this predates the slice; please confirm that from the diff and put it on the
   backlog for a later phase instead of widening S28.
5. **Studio names are mixed.** Line 1383 (`kinas-073`) answers `Dvidešimtojo amžiaus Foksas`
   while its own `source.text` says `Dvidešimtojo amžiaus Fox filmas`; `kinas-047` uses
   `Warner Bros` and line 1411 uses `Warner Brothers`. Studios are companies, outside D047;
   worth one backlog line so a later content pass makes them uniform.
6. **The map's counts are not independently reproducible.** "552 of 600 changed", "174 distinct
   surfaces" and "169 distinct quoted strings" cannot be checked without a script or the id
   lists; the Must-fix 1 addition closes this at the same time.
7. **`„Dr. No“` (line 450) conflicts with R5's "no abbreviations or symbols".** The original
   title must win under D047; consider naming titles as an explicit exception in the R5
   section 4 wording rather than changing the data.
8. **`kinas-568` moves the fibbage blank inside the title.** `…balete „___ Lake“.` with answer
   `Swan`. The blank rule and the answer set are intact and the move is documented in the map
   section 2; the truth is now the English word `Swan`, which is what D047 requires. No change
   needed — recorded so a later reviewer does not read it as an accident.

## Commands the delegator must run

- `npm run typecheck`
- `npm test`
- `npm run build`
- `npm run validate:questions`
- `npm run questions:check`
- `git status --porcelain` and `git diff --stat` — to prove only `data/questions/kinas.json`
  (plus the research and review notes) changed, that no other pack was touched, and that
  `logs/questions-ai.jsonl`, `src/`, `schemas/` and `tests/` are clean.
- If the id list in Must-fix 1 is generated from the diff, a `git diff` filtered to `"id"`
  lines gives the changed/untouched split directly.
