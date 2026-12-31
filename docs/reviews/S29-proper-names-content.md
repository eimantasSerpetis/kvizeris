# S29 review: proper-names content cleanup, phase 2 (menas, kultura) and phase 3 (lietuva, istorija, sportas)

Reviewer: `reviewer`. Read-only inspection (no shell, no git commands run, no file written
except this one).

Files inspected: `docs/slices/S28-proper-names-content.md` (method), `docs/decisions.md`
(D043, D047), `docs/research/R5-style.md` (section 4), the phase-2 section of
`docs/research/R7-proper-names-map.md`, `docs/research/R7-proper-names-scan.md`,
`data/questions/menas.json`, `data/questions/kultura.json`, `data/questions/lietuva.json`,
`data/questions/istorija.json`, `data/questions/sportas.json`, `logs/questions-ai.jsonl`,
and `src/server/game.ts` (fibbage answer handling only, to check that non-ASCII truth
strings need no typing).

## Method

No diff was available to me (no shell). I verified the current state of the packs:

1. Confirmed paper structure of the two edited packs: `schemaVersion: 1`, single
   `categories` entry, ids `menas-001`…`menas-600` and `kultura-001`…`kultura-600` in
   ascending order with no gap or repeat, 600 questions each.
2. Enumerated every quoted string (`„…“`) in `menas.json` and `kultura.json` with grep
   passes by first character (A-D/0-9, E-K, L-R, S-Z, lowercase/Lithuanian/non-ASCII
   starts, `„_`). Checked for unbalanced `„`/`“` on the same line (no hits in either pack)
   and for Cyrillic characters (one hit, pre-existing: `menas-154` source `Rodenо`).
3. Grepped both packs for the Lithuanian work-title surfaces listed in the R7 map
   sections 1.1 and 2.1 (several alternation batches), plus a second pass for unquoted
   capitalised words after work nouns (`paveikslą`, `skulptūrą`, `operą`, `romaną`,
   `pjesę`, `baletą`, `simfoniją`, `poemą`, `knygą`, `freską`, `siuitą`, …) and for
   mid-sentence capitals in `prompt`/`text` lines without `„`.
4. Read the structural-edit blocks from map sections 1.2 and 2.2 in full (`menas-038`,
   `182`, `185`, `186`, `219`, `326`, `467`, `514`, `582`, `594`, `600` and the
   `source.text` edits; `kultura-108`, `117`, `244`, `421`, `465`, `556`, `557`, `561`,
   `570`, `573`–`588`), plus sampled changed blocks across both packs (`menas-145`–`189`,
   `267`–`300`, `563`–`575`; `kultura-158`–`165`, `267`–`300`, `417`–`429`, `455`–`479`,
   `497`–`515`, `558`–`576`).
5. Phase 3: grepped `„` in `lietuva.json`, `istorija.json`, `sportas.json`; grepped work
   keywords (`veikal|knyg|poem|roman|oper|film|paveiksl|pjes|simfonij|balet|parašė|sukūrė`)
   in all three; read the istorija hits in full and the corresponding lietuva/sportas
   blocks.
6. Read `logs/questions-ai.jsonl` pack entries and timestamps.

## Verdicts

### 1. Translated work titles in `menas.json` and `kultura.json`: none remain.

**`data/questions/menas.json` — clean.** Every quoted string is one of: an
original-language title (`„Mona Lisa“`, `„The Scream“`, `„Bal du moulin de la Galette“`,
`„Composition VIII“`, `„Guernica“`, `„The Last Judgment“`, `„Hamlet“`, `„Má vlast“`,
`„La traviata“`, `„Pietà“`, …); a Lithuanian work kept (`„Žalgirio mūšis“` `menas-281`,
`„Birutė“` `menas-282`, `„Tautiška giesmė“` `menas-488`, `„Pilėnai“` `menas-548`); a
non-title kept (`„tylus“` `menas-457`, instruments, art forms, dances, movements, person
names and museums in `source.text`, `„Doge’s Palace“`, `„Pantheon, Rome“`, `„Krioklys“`);
or a blank template (`„La ___“` `menas-514`, `„Impression, ___“` `menas-582`,
`„From the ___ World“` `menas-594`). Zero hits for the 144 mapped Lithuanian surfaces in
any field. The structural edits match the map (`menas-182`, `185`, `186`, `219`, `326`,
`467`, `600`; sources `menas-007`, `309`, `310`, `499`; fibbage `menas-514` answer
`Gioconda`, `582` `Sunrise`, `594` `New`). Spot-checked original titles and meaning:
`menas-003`/`004`, `154`/`155`/`156`, `166`–`174`, `182`, `183`, `281`–`282`, `467`,
`514`, `582`, `594`, `595`, `599`, `600`. All correct and uninflected inside `„…“`; the
surrounding noun carries the case.

**`data/questions/kultura.json` — clean.** Every quoted string is an original-language
title (`„Mona Lisa“`, `„Divine Comedy“`, `„Don Quixote“`, `„Hamlet“`, `„Iliad“`,
`„Odyssey“`, `„Faust“`, `„Carmen“`, `„The Chronicles of Narnia“`, `„Der Ring des
Nibelungen“`, `„Le roi s'amuse“`, …), a quoted blank template (`„___“` `kultura-585`,
`„La Dame aux ___“` `kultura-570`), or an encyclopedia article name in `source.text`
(`„Aušra“`, `„Lietuvos Taryba“`, …). The unquoted-title scan finds only Lithuanian works
(`poemą Metai`, `Anykščių šilelis`, `Balta drobulė`, `Altorių šešėlyje`, `Mindaugas`,
`Mažvydas`, `Šarūnas`, `Baltaragio malūnas`, `Dievų miškas`, `Liūdna pasaka`, `Marti`,
`Ragana ir lietus`, `Silva Rerum`, `Tarp pilkų debesų`, `Pragiedruliai`, `Pilėnai`,
`Sename dvare`, `Brisiaus galas`, `Ad Astra`, `Kuprelis`, `Skirgaila`, `Vilniaus pokeris`,
`Birutė`, `Miške`, `Kukučio baladės`, `Pavasario balsai`, `Lietuva brangi`,
`Eglė žalčių karalienė`, `Dainos`, `Katekizmas`, `Tautiška giesmė`, `Aušra`, `Varpas`),
landmarks/people, and already-original foreign titles left unquoted (`Aida`, `Turandot`,
`Carmina Burana`, `Requiem` — see Nice-to-have 1). No translated foreign work title remains
quoted or unquoted. The structural edits match the map (`kultura-108` choices
`The Thinker`/`David`; `117` `„The Chronicles of Narnia“`; `244` four English
`…Comedy` choices with `The Human Comedy` first in choices; `421`; `556` with the numeral
answer `šešis` intact; `557`; `561`; `570` `La Dame aux ___` / `camélias`; `573`–`588`;
sources at `kultura-466`, `465`, `502`, `558`–`570`; `421`). Spot-checked meaning and
true/false values: `kultura-417`–`423`, `456`–`467`, `478`–`479`, `556`–`576`, `577`–`588`
all keep their previous truth value.

**Result: no translated work title remains in `data/questions/menas.json` or
`data/questions/kultura.json`.** The only open wording items are cosmetic/consistency
niceties (below), not title-rule defects.

### 2. Phase 3 (S30) no-op verdict: **not a true no-op.** `lietuva` and `sportas` are clean; `istorija` is not.

- `lietuva.json`: all quoted strings are Lithuanian works, Lithuanian team names
  (`Žalgiris`, `Lietuvos rytas`, `Neptūnas`), Lithuanian grammar words, or encyclopedia
  article names in `source.text`; no foreign work title found, quoted or unquoted.
- `sportas.json`: no work titles at all; the only quoted strings are team names
  (`Filadelfijos „Warriors“`, `Niujorko „Knicks“`, `Bostono „Celtics“`, `Mineapolio
  „Lakers“`, lines 6513–6519) — non-work proper names, no change needed.
- `istorija.json`: **contains translated foreign work titles that the phase 3 scan
  missed** (Must-fix 1). The scan note's heuristic only looked for quoted strings and
  for work keywords with a *non-Lithuanian* title, so Lithuanian-rendered titles
  (`Iliadą`, `Odisėją`, `Hamletą`, `Monos Lizos`, `Davidas`, `Odisėja`, `Kunigaikštis`)
  slipped through.

## Must-fix

1. **`data/questions/istorija.json`: translated foreign work titles remain (S30 reopened).**
   D047 applies to the S28–S30 cleanup and requires work titles in their original
   language. Current text and the minimal correction (same English-reference convention as
   the R7 map; keep every `id`, `type`, `difficulty`, choice shape and `answers[0]` /
   `choices` relation):

   | id | field | current | suggested |
   |---|---|---|---|
   | `istorija-008` | `choices` + `answers` | `Odisėja`, `Iliada`, `Eneida`, `Metamorfozės` / answer `Odisėja` | `Odyssey`, `Iliad`, `Aeneid`, `Metamorphoses` / answer `Odyssey` (keep `Odyssey` first in `choices`) |
   | `istorija-073` | `prompt` | `Kas parašė Iliadą ir Odisėją?` | `Kas parašė „Iliad“ ir „Odyssey“?` |
   | `istorija-088` | `prompt` | `Kas parašė Hamletą?` | `Kas parašė „Hamlet“?` |
   | `istorija-089` | `prompt` + `source.text` | `Kas nutapė Monos Lizos portretą?` / `…informacija apie Monos Lizą` | `Kas nutapė paveikslą „Mona Lisa“?` (or `Kas nutapė „Mona Lisa“ portretą?`) / `…informacija apie „Mona Lisa“` |
   | `istorija-090` | `prompt` | `Kas sukūrė skulptūrą Davidas?` | `Kas sukūrė skulptūrą „David“?` |
   | `istorija-302` | `prompt` | `Kas parašė veikalą „Kunigaikštis“?` | `Kas parašė veikalą „The Prince“?` (`Il Principe` if strict original is preferred; pick one and note it) |
   | `istorija-499` | `answers` + `source.text` | answer `Iliada`; source `Homero poema Iliada` | answer `Iliad`; source `Homero poema „Iliad“` |
   | `istorija-290`, `istorija-291` | `source.text` | `Herodoto „Istorija“` | `Herodoto „Histories“` (English Wikipedia title; `Historiai` if Greek transliteration is preferred) |
   | `istorija-292` | `source.text` | `Plutarcho „Aleksandro biografija“` | borderline: `Plutarcho „Life of Alexander“`, or drop the quotes and keep it as a descriptive citation (`Plutarcho Aleksandro biografija`) |

   These are 7 quiz-facing questions (`008`, `073`, `088`, `089`, `090`, `302`, `499`) plus
   3 `source.text` lines (`290`, `291`, `292`). For `istorija-008`, `Eneida` →
   `Aeneid` and `Metamorfozės` → `Metamorphoses` are distractors; both are foreign works
   too and must follow the same rule (kultura already uses `Aeneid`, `Iliad` and `Odyssey`
   in its converted questions). No new questions, no changes outside these ids; the fix is
   a hand edit (no LLM budget, D043).

2. **`docs/research/R7-proper-names-scan.md`: the phase 3 section is inaccurate and must be
   rewritten after Must-fix 1.** Currently it says "Result: **no changes needed.**" and:
   - `istorija.json`: "all 6 distinct quoted strings are Lithuanian publications or words
     (`Aušra`, `Varpas`, `Pavasario balsai`, `Birutė`, `Kunigaikštis`,
     `Nenugalimajai armadai`)". `Kunigaikštis` is Machiavelli's translated title, not a
     Lithuanian work; the distinct quoted strings also include `„Istorija“` (Herodotus,
     lines 5515 and 5534), `„Aleksandro biografija“` (Plutarch, line 5553), `„Gernika“`
     (source article for the town, line 10451 — fine) and the many
     `Visuotinė lietuvių enciklopedija, straipsnis „…“` article names.
   - `sportas.json`: "no quoted strings and no work-title hits" — it has five lines with
     quoted team names (`sportas.json` 6513–6519). They are not works, so the *conclusion*
     stays "no changes", but the statement is wrong.
   - The heuristic description should say that it also has to catch **Lithuanian-rendered
     foreign titles** (unquoted or inflected), otherwise the phase 3 result is not
     reproducible. The rewritten section should list the changed `istorija` ids and the
     untouched `lietuva`/`sportas` conclusion, and note the USD line ($0.00, hand edit).

## Nice-to-have

1. **`kultura.json`: already-original foreign titles left unquoted.** `Kas sukūrė operą
   Aida?` (`kultura-229`, line 4345), `Operos Aida veiksmas vyksta ___.` (`kultura-565`,
   line 9988), `Kas sukūrė operą Turandot?` (`kultura-321`, line 6093),
   `Operos Turandot veiksmas vyksta ___.` (`kultura-567`, line 10015),
   `Kas sukūrė kantatą Carmina Burana?` (`kultura-186`, line 3528),
   `Džiuzepė Verdis Requiem sukūrė…` (`kultura-476`, line 8808), and the source lines
   `Operos Don Carlo libretas…` (line 6560), `Operos Orfeo ed Euridice informacija`
   (line 6617), `Verdžio opera Aida…` / `Verdžio Requiem…` / `…operos Aida siužetas` /
   `…operos Turandot siužetas`. They are in the original language and uninflected, so
   D047's translation rule is satisfied and they were outside the approved "translated
   title" widening; but R5 section 4 says a foreign title stays uninflected *in Lithuanian
   quotes*, and phase 1/`menas` do quote them (`menas-050` `Kas parašė operą „Aida“?`,
   and the `menas` `„Requiem“` true/false prompt at line 8791). A small follow-up pass
   adding `„…“` around these (and around `Operos Don Carlo`/`Orfeo ed Euridice` in the
   two source lines) makes kultura internally consistent.

2. **Cross-pack quoting of standalone titles in `choices`/`answers`.** `kinas.json` keeps
   quoted title values in some choice/answer arrays (`„Joker“`, `„Anora“`, `„Parasite“`,
   lines 6418–6424 and similar), while phase 2 uses bare titles (`The Thinker`, `David`,
   `The Human Comedy`, `Gioconda`, `Sunrise`, `New`). Neither breaks a rule (choices are
   standalone strings, not inside a sentence); pick one convention in a later cleanup so
   the packs look uniform.

3. **`menas-281` `„Žalgirio mūšis“` is the one remaining inconsistency in `menas`
   (map section 3.3 already flags it).** Matejko's painting is Polish (`Bitwa pod
   Grunwaldem`, English Wikipedia "Battle of Grunwald (painting)"), while the analogous
   `menas-241` Shishkin painting (`Rytas pušyne`) was changed to `Morning in a Pine
   Forest`. The S29 task named `Žalgirio mūšis` as a Lithuanian work to keep, so leaving it
   follows the task; please record that choice in `docs/decisions.md` (or the backlog) so
   the pair is not read as an oversight, or align both in a later content pass.

4. **`menas-294` `„Krioklys“` (Frank Lloyd Wright's Fallingwater).** Architecture is not in
   D047's list of works and the map keeps it Lithuanian (section 3.5), while the sculpture
   `Debesų vartai` became `„Cloud Gate“` (`menas-310`). Defensible; decide whether named
   buildings count as works and note the call.

5. **Subtitle convention (`The Scream` vs `Skrik`, `The Night Watch` vs `De Nachtwacht`,
   `Ode to Joy` vs `An die Freude`, `Girl with a Pearl Earring` vs `Meisje met de parel`).**
   The map states the convention as "the form the work carries in English-language
   reference works (English Wikipedia article title)", which matches D047's own `Mona
   Lisa` example and phase 1, and the edit is internally consistent with it. `kultura-557`
   (answer `Ode to Joy` for Schiller's poem) and `menas-181` (line 3433, `„Ode to Joy“`,
   Beethoven's Ninth) are the most visible cases: the German original is `An die Freude`.
   Record the convention in R5 section 4 (or a D047 note) so a later reviewer does not read
   the English reference forms as untranslated leftovers; changing just `Ode to Joy`
   would break the convention.

6. **`kultura-573` reads compressed:** `Homėro „Odyssey“ Odisėjas grįžta į ___ salą.`
   `Homėro „Odyssey“ herojus Odisėjas grįžta į ___ salą.` would read better; the title and
   the blank stay unchanged.

7. **Pre-existing source typo in `menas-154` and word order in `menas-155` (map section
   3.11).** `menas-154` `source.text` (line 2931) contains `Rodenо` with a Cyrillic `о`;
   `menas-155` (line 2950) says `San Pietro in Vincoli bažnyčios Roma kolekcija`. Both
   predate S29 (and are not title-rule defects); put them on the backlog.

8. **Pre-existing grammar in kultura `source.text`: `Džiuzepės Verdis operos …`**
   (lines 9902, 9915, 9967, 9980, 10046, 10059, and the `Aida`/`Turandot` sources at
   9993/10020). The genitive is `Džiuzepės Verdžio`, as used correctly in `kultura-585`
   (line 10249) and `kultura-466` (`Verdžio opera Aida, 1871 m.`, line 8647). Pre-existing
   wording in lines the title swap touched; cheap backlog fix.

9. **`kultura-596` prompt has a non-Lithuanian character: `Petros mieste Jordānijoje`**
   (Latvian-style `ā` instead of `Jordanijoje`). Untouched by S29; pre-existing typo for
   the backlog.

10. **`menas-548` fibbage answers `["Pilėnai", "„Pilėnai“"]`** (lines 9790–9791): the
    second accepted truth is a quoted duplicate that a player cannot type on a phone. The
    displayed truth is `answers[0]` = `Pilėnai`, so it is harmless in play; the scan note
    lists `menas-548` as untouched, so this predates S29. Drop the quoted variant in a
    later cleanup.

11. **`istorija-509` `Biblija` / `Gutenbergo Biblija`** (answers and source, lines
    9270–9274) and `lietuva.json` line 5922 `Bibliją`: the Bible is a work, but `Biblija` is
    its usual Lithuanian name, not a translated title in the same sense as `Iliada` /
    `Hamletas`. Decide whether D047's original-title rule applies here (`Gutenberg Bible` /
    `Biblia Latina`) or record an exception.

12. **`istorija-539` (`„Birutė“` author) conflicts with two other packs:**
    prompt answer `Mikalojus Konstantinas Čiurlionis` and source
    `Mikalojaus Konstantino Čiurlionio opera „Birutė“` (lines 9670–9675), while
    `menas-282` and `kultura-289` both give the first Lithuanian opera `Birutė` to
    `Mikas Petrauskas`. Not a proper-name issue, but a cross-pack factual mismatch worth
    verifying and batching separately.

13. **Pre-existing English person-name forms in `source.text`** (`menas`: `„Bertolt
    Brecht“`, `„Frans Hals“`, `„Georges Seurat“`, `„Henri Matisse“`, `„Johann Sebastian
    Bach“`, `„Paul Cézanne“`, `„Pieter Bruegel the Elder“`, `„Kazimir Malevich“`,
    `„Édouard Manet“`; `kultura`: `Camille Saint-Saëns`, `John Milton`, `Honoré de
    Balzac`, `Jules Verne`, …) while prompts use the Lithuanian forms. D047 asks for the
    Lithuanian form, but the map records these as left alone and they predate S29 (same
    situation the S28 review noted for `kinas`); backlog for a later content pass instead
    of widening S29.

## Constraint-by-constraint check

| Task constraint | Verdict | Evidence |
|---|---|---|
| Titles original-language in `prompt`, `choices`, `answers`, `source.text` (phases 2) | pass | Exhaustive quoted-string scan and surface greps in both packs; 0 surviving translated surfaces. Sources name the same original title as their prompt (`menas-310` `„Cloud Gate“`, `menas-007` `„Sunflowers“`, `menas-499` `„Discobolus“`; `kultura-502` `„Guernica“`, `kultura-465` `„From the New World“`, `kultura-583`/`585`/`587`/`588`). |
| Titles original-language (phase 3) | **fail** | `istorija-008`, `073`, `088`, `089`, `090`, `302`, `499`, plus sources `290`, `291`, `292` — Must-fix 1. `lietuva` and `sportas` pass. |
| Quoted in `„…“` and uninflected | pass for edited phase 2 titles; one exception list | Every edited title is inside `„…“` and uninflected; the noun or surrounding sentence carries the case (`paveikslą „…“`, `skulptūrą „…“`, `operą „…“`, `pjesę „…“`, `baletą „…“`, `simfoniją „…“`, `romanu „…“`, `freską „…“`, `graviūrą „…“`, `ciklą „…“`). Unquoted already-original titles are Nice-to-have 1. |
| Person and character names Lithuanian | pass in phase 2 and 3 | `Don Kichoto` / `Don Kichotas` as characters (`kultura-417`, `576`, `10132`), `Karmen` character (`kultura-561`), `Hamletas`/`Odisėjas`/`Piteris Penas`/`Romeo ir Džiuljeta`/`Guliveris`/`Hobitas` in running text, `Mikalojus Konstantinas Čiurlionis`, `Vydūnas`, `Šatrijos Ragana`; only `source.text` keeps pre-existing English forms (Nice-to-have 13). |
| Country / city names Lithuanian | pass | `Ispanijoje`, `Italijoje`, `Florencijoje`, `Paryžiuje`, `Sankt Peterburge`, `Niujorke`, `Hagoje`, `Amsterdame`, `Vienoje`, `Prūsijoje`, `Lenkijoje`, `Vokietijoje`, `Japonijoje`, `Kinijoje`, `Egipte`. `Narnijos` in `kultura-421` is the place, not the title. |
| Lithuanian works kept | pass | `menas-281` `„Žalgirio mūšis“`, `282` `„Birutė“`, `488` `„Tautiška giesmė“`, `548` `„Pilėnai“`; kultura works listed above; `istorija-539` `„Birutė“`, `540` `„Pavasario balsai“`, `541` `„Varpas“`, `596` `„Aušra“`; lietuva works (`Metai`, `Anykščių šilelis`, `Balta drobulė`, `Altorių šešėly`, `Dievų miškas`, `Mindaugas`, `Pavasario balsai`, `Sename dvare`, `Tūla`, `Silva rerum`, `Velnio nuotaka` — all kept Lithuanian). |
| Non-title strings and blanks handled correctly | pass | `menas-457` `„tylus“`, instrument/art-form/dance/movement quotes, `„Campbell“`, `„Krioklys“` prompt and source; blank templates `„La ___“`, `„Impression, ___“`, `„From the ___ World“`, `„La Dame aux ___“`, `„___“` intact. |
| No id/type/difficulty/choices-shape change; `answers[0]` in `choices`; fibbage `___` present and answers match | pass by inspection; commands still to be run | Ids ascend 001–600 in both packs; every sampled choice question has `answers[0]` verbatim in `choices` (including `kultura-108`, `117`, `244`, `267`–`270`, `297`–`300`, `158`–`165`; `menas-003`, `004`, `166`–`174`, `182`, `281`–`282`); every sampled fibbage prompt carries `___` and no `choices`; `true_false` pairs keep `Tiesa`/`Netiesa`. `kultura-556` keeps answer `šešis` after the prompt edit; `menas-514`/`582`/`594` and `kultura-570`/`585` move the blank inside the title with matching answers. I could not run the validator or diff mechanically. |
| Lithuanian sentence grammatical around original title | pass, 1 wording nit | Cases carried by the surrounding noun throughout; structural edits `menas-182`/`185`/`186`/`219`/`467`/`600`, `kultura-421`/`557`/`561`/`570`/`573`/`574`/`580`/`581`/`583`/`585` read correctly. `kultura-573` compressed wording is Nice-to-have 6. |
| R5 readability (about 25 words) | pass | Longest sampled prompt is 13 words (`menas-332`, line 6302, `„Lives of the Most Excellent Painters, Sculptors, and Architects“`) and the kultura prompts stay short; no new "kuris iš šių" lists. |
| No new questions, no deletions | pass | 600 ids in ascending order in `menas.json` and `kultura.json`; no ids added or removed in phase 3 (no edits made there). |
| No LLM/logs touched (D043) | pass | `logs/questions-ai.jsonl` last pack entry is line 153, `2026-12-30T15:02:17.373Z` (`kinas`, S12); no timestamp after `2026-12-30T15:02` or on a later date. Spend against the $2.00 cap: $0.00. |
| Other packs (`kinas`, `gamta`, `geografija`, `mokslas`, `pasaulis`) untouched | cannot verify without git | Nothing read suggests otherwise, but only the diff can prove it — see "Commands the delegator must run". |

## Acceptance verdicts (S29 task)

- Review file exists with Must-fix/Nice-to-have and both requested verdicts: **yes**
  (this file).
- Whether any translated work title remains in `menas`/`kultura`: **no, none remains**;
  both packs pass the title rule, with only consistency nits (Nice-to-have 1–2).
- Whether phase 3 is truly a no-op: **no** — `lietuva` and `sportas` are clean, but
  `istorija` still has translated foreign work titles (Must-fix 1) and the phase 3 scan
  report is inaccurate (Must-fix 2). S30 needs a small hand-edit reopening before the
  phase-3 cleanup can be called done.

## Commands the delegator must run

- `npm run typecheck`
- `npm test`
- `npm run build`
- `npm run validate:questions`
- `npm run questions:check`
- `npm run questions:check -- data/questions/menas.json data/questions/kultura.json`
- `git status --porcelain` and `git diff --stat` — to prove only
  `data/questions/menas.json`, `data/questions/kultura.json` (plus the research/review
  notes) changed from the pre-S29 working tree, and that `kinas`, `gamta`, `geografija`,
  `mokslas`, `pasaulis`, `lietuva`, `istorija`, `sportas`, `logs/questions-ai.jsonl`,
  `src/`, `schemas/`, `tests/`, `.pi/`, `AGENTS.md` and `docs/decisions.md` are clean.
- `git diff -- data/questions/menas.json data/questions/kultura.json` — confirm no key
  reordering or formatting churn, and check the card counts claimed in the scan note
  (`menas`: 183 changed / 417 untouched; `kultura`: 243 changed / 357 untouched) against
  the diff.
- After the `istorija` fix: `npm run validate:questions`,
  `npm run questions:check -- data/questions/istorija.json`, and `git diff --stat` to
  confirm only the `istorija` ids listed in Must-fix 1 changed (plus the scan note).
