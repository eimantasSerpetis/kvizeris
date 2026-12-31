# R7: Proper names scan (S28 phase 1 — kinas)

Delegator scan note required by `docs/slices/S28-proper-names-content.md` acceptance 3. The
title mapping applied is in `docs/research/R7-proper-names-map.md`.

## Scope scanned

- Packs scanned: `data/questions/kinas.json` (600 questions: 360 multiple_choice, 120
  true_false, 120 fibbage, 1 category).
- Packs deliberately left for later phases (not scanned here): `menas`, `kultura`,
  `lietuva`, `istorija`, `sportas` (S29/S30).

## Heuristic

Scripted grep pass over prompt, choices, answers and `source.text` for quoted strings
(„…“) and Lithuanian film-title surfaces (e.g. `Titanikas`, `Nemo ieškant`,
`Automobiliai`), then a hand edit per the revised D047 rule: film titles back to the
original language, person/character names stay in traditional Lithuanian form, place and
country names stay Lithuanian, Lithuanian film titles stay, non-title quoted strings
(awards, dialogue lines) stay on purpose.

## Result

- Changed: 552 questions — kinas-001..kinas-003, kinas-005..kinas-025, kinas-027..kinas-037, kinas-041..kinas-042, kinas-044..kinas-054, kinas-057, kinas-060..kinas-067, kinas-069..kinas-094, kinas-096..kinas-138, kinas-142..kinas-162, kinas-167..kinas-186, kinas-188..kinas-231, kinas-233..kinas-262, kinas-264..kinas-271, kinas-274..kinas-277, kinas-279..kinas-289, kinas-291..kinas-300, kinas-302..kinas-335, kinas-337..kinas-356, kinas-358, kinas-361..kinas-398, kinas-400..kinas-404, kinas-406..kinas-417, kinas-419..kinas-437, kinas-439..kinas-471, kinas-473..kinas-478, kinas-480..kinas-516, kinas-518..kinas-519, kinas-521..kinas-522, kinas-524..kinas-525, kinas-527..kinas-561, kinas-563..kinas-569, kinas-571..kinas-575, kinas-577..kinas-579, kinas-582..kinas-587, kinas-589..kinas-593, kinas-595..kinas-600
- Left on purpose: 48 questions — kinas-004, kinas-026, kinas-038..kinas-040, kinas-043, kinas-055..kinas-056, kinas-058..kinas-059, kinas-068, kinas-095, kinas-139..kinas-141, kinas-163..kinas-166, kinas-187, kinas-232, kinas-263, kinas-272..kinas-273, kinas-278, kinas-290, kinas-301, kinas-336, kinas-357, kinas-359..kinas-360, kinas-399, kinas-405, kinas-418, kinas-438, kinas-472, kinas-479, kinas-517, kinas-520, kinas-523, kinas-526, kinas-562, kinas-570, kinas-576, kinas-580..kinas-581, kinas-588, kinas-594
- Distinct surfaces mapped: 174 (see `docs/research/R7-proper-names-map.md`).

## Budget

$0.00 of the $2.00 cap (D043): hand edit, no `questions:ai` call, `logs/questions-ai.jsonl`
untouched (last entry from S12).

## Checks

- `npm run validate:questions` — all 10 packs valid.
- `npm run questions:check -- data/questions/kinas.json` — valid (600 questions, 1 categories).
- `npm test` — 206 passed; `npm run test:ui` — 36 passed.

---

# R7: Proper names scan, phase 2 (S29 — menas + kultura)

Second pass required by the S29 slice (`S28-proper-names-content` method carried over). The
title mapping applied is the phase-2 part of `docs/research/R7-proper-names-map.md`.

## Scope scanned

- `data/questions/menas.json` — 600 questions (360 `multiple_choice`, 120 `true_false`,
  120 `fibbage`, 1 category).
- `data/questions/kultura.json` — 600 questions (360 `multiple_choice`, 120 `true_false`,
  120 `fibbage`, 1 category).
- Packs deliberately left for later phases (not scanned here): `lietuva`, `istorija`, `sportas`
  (S30). `kinas` was done in S28 phase 1.

## Heuristic

1. Scripted pass over `prompt`, `choices`, `answers` and `source.text` of both packs for every
   quoted string (`„…“`).
2. **Widened for `kultura.json`** (supervisor decision on the S29 task): the quoted-string scan
   finds only the 12 fibbage titles `kultura-577..588`, while ~230 questions of that pack carry
   the translated title **unquoted and in a Lithuanian case** (`Kas nutapė paveikslą Mona Liza?`,
   `Kas parašė pjesę Hamletas?`, `Paveikslas Mona Liza saugomas Florencijoje.`,
   `Leonardo da Vinčio paveikslo Mona Liza aprašas`). A second pass therefore scanned those
   packs for title surfaces next to the work nouns (`paveikslas`, `skulptūra`, `opera`, `baletas`,
   `simfonija`, `oratorija`, `koncertai`, `pjesė`, `romanas`, `poema`, `epas`, `apysaka`,
   `novelė`, `pasaka`, `knyga`, `freska`, `graviūra`, `siuita`, `ciklas`, `filmą`) and for every
   mapped Lithuanian surface in any field. `menas.json` is quoted throughout, so only one
   unquoted leftover was found there (`menas-499` and `menas-309` `source.text`).
3. Hand edit per the revised D047 rule: work titles back to the original language (in `„…“`
   when they sit inside a sentence), person and character names stay in traditional Lithuanian
   form, place and country names stay Lithuanian, Lithuanian works stay, non-title quoted
   strings (instruments, art forms, occupations, movements, museums, `tylus`) stay on purpose.

## Result

- `menas.json`: **changed 183, untouched 417**.
  - Changed: menas-003..004, 007, 011, 013, 015..017, 027..028, 038, 049, 051..052, 061..065,
    113..114, 145..156, 166..179, 181..183, 185..189, 193..196, 198, 216..219, 227, 229, 231,
    237..238, 241, 243..248, 256..257, 259..260, 267..271, 273..274, 276..280, 295..324,
    326..329, 331..332, 338, 341, 343..347, 349, 351, 357..361, 461, 463, 467, 478..479, 491,
    499..500, 506..509, 514..516, 524, 527..528, 531..532, 534, 559..561, 571..572, 576..578,
    580..582, 584, 592..595, 597..600
  - Untouched on purpose: menas-001..002, 005..006, 008..010, 012, 014, 018..026, 029..037,
    039..048, 050, 053..060, 066..112, 115..144, 157..165, 180, 184, 190..192, 197, 199..215,
    220..226, 228, 230, 232..236, 239..240, 242, 249..255, 258, 261..266, 272, 275, 281..294,
    325, 330, 333..337, 339..340, 342, 348, 350, 352..356, 362..460, 462, 464..466, 468..477,
    480..490, 492..498, 501..505, 510..513, 517..523, 525..526, 529..530, 533, 535..558,
    562..570, 573..575, 579, 583, 585..591, 596
  - Distinct quoted surfaces mapped: 144 -> 138 distinct titles (plus `Don Juan` in `menas-326`).
- `kultura.json`: **changed 243, untouched 357**.
  - Changed: kultura-029, 031..035, 041, 045, 056, 058..064, 067..070, 073..076, 108, 110..114,
    116..120, 125..127, 135..139, 143, 155..156, 158..174, 183..185, 187..188, 194..208,
    210..215, 220, 228, 230, 236..237, 239, 241..247, 255..257, 267..272, 274..275, 297..304,
    313..314, 322..334, 336, 339..341, 345..346, 348..349, 351..352, 357..360, 373..374,
    377..378, 384, 393, 395..404, 406..408, 417..430, 455..456, 460..462, 465, 467, 472,
    478..479, 497, 499..515, 521, 556..564, 566, 568..588
  - Untouched on purpose: kultura-001..028, 030, 036..040, 042..044, 046..055, 057, 065..066,
    071..072, 077..107, 109, 115, 121..124, 128..134, 140..142, 144..154, 157, 175..182, 186,
    189..193, 209, 216..219, 221..227, 229, 231..235, 238, 240, 248..254, 258..266, 273,
    276..296, 305..312, 315..321, 335, 337..338, 342..344, 347, 350, 353..356, 361..372,
    375..376, 379..383, 385..392, 394, 405, 409..416, 431..454, 457..459, 463..464, 466,
    468..471, 473..477, 480..496, 498, 516..520, 522..555, 565, 567, 589..600
  - Distinct surfaces mapped: 155 -> 140 distinct titles, plus the manual entries
    (`The Human Comedy` etc. in kultura-244, `The Chronicles of Narnia`, `Götterdämmerung`,
    `Le roi s'amuse`, `camélias`).
- Both packs together: **426 questions changed of 1200**, **225 distinct original titles**
  (139 in menas, 140 in kultura, 54 shared).

## Budget

$0.00 of the $2.00 cap (D043): hand edit driven by a local script, no `questions:ai` call,
`logs/questions-ai.jsonl` untouched.

## Checks

- `npm run validate:questions` — all 10 packs valid, exit 0.
- `npm run questions:check -- data/questions/menas.json data/questions/kultura.json` —
  `valid (600 questions, 1 categories)` for both, exit 0.
- Structure diff against the pre-edit files: no key reordering, no changed `id`/`category`/
  `difficulty`/`type`, no changed array lengths, `answers[0]` in `choices` for every choice
  question, every fibbage prompt still contains `___`.
- Re-scan of the distinct quoted strings: 206 in `menas.json`, 144 in `kultura.json`; each one
  is an original-language title, a Lithuanian work kept, a non-title kept on purpose, or a
  blank template (list in `docs/research/R7-proper-names-map.md` section 4).

## Phase 3 (S30): lietuva, istorija, sportas

Packs scanned: `data/questions/lietuva.json`, `data/questions/istorija.json`,
`data/questions/sportas.json` (1800 questions).

Heuristic: scripted grep for quoted strings („…“), a read of every distinct quoted string,
and a work-keyword pass (`filmas`, `paveikslas`, `skulptūra`, `romanas`, `opera`,
`simfonija`, `daina`, `knyga`, `poema`, `pjesė`, `veikalas`, `baletas`) that also flags
**Lithuanian-rendered foreign titles** (quoted or unquoted, often inflected), not only
non-Lithuanian surfaces. The first pass missed this last case; the result below is the
corrected record (`docs/reviews/S29-proper-names-content.md` must-fix 1).

Result: **`istorija.json` changed in 10 questions; `lietuva.json` and `sportas.json`
unchanged.**

- `istorija.json` — changed 10 questions to original-language work titles using the
  English-reference convention of the R7 map: `istorija-008` (`choices` + `answers`:
  `Odyssey`, `Iliad`, `Aeneid`, `Metamorphoses`, answer `Odyssey`), `istorija-073`
  (`Kas parašė „Iliad“ ir „Odyssey“?`), `istorija-088` (`Kas parašė „Hamlet“?`),
  `istorija-089` (`Kas nutapė paveikslą „Mona Lisa“?`) and its `source.text`,
  `istorija-090` (`Kas sukūrė skulptūrą „David“?`), `istorija-302`
  (`Kas parašė veikalą „The Prince“?`), `istorija-499` (answer `Iliad`) and the three
  `source.text` lines `istorija-290` / `istorija-291` (`Herodoto „Histories“`) and
  `istorija-292` (`Plutarcho „Life of Alexander“`).
  The pack has 30 distinct quoted strings before the fix and 35 after; the remaining ones
  are Lithuanian publications, person names, historical terms and encyclopedia article
  names (`Aušra`, `Varpas`, `Pavasario balsai`, `Birutė`, `Nenugalimajai armadai`,
  `Gernika`, ...).
- `lietuva.json` — unchanged. 61 distinct quoted strings (73 occurrences); every one is a
  Lithuanian work, place, person or historical-term name, a team name, or a single
  Lithuanian word used in a grammar question (`Metai`, `Anykščių šilelis`, `Balta
  drobulė`, `Altorių šešėly`, `Pavasario balsai`, `Tautiška giesmė`, `Žalgiris`,
  `Lietuvos rytas`, `Neptūnas`, `„gražus“`, `„bėgti“`, ...). No foreign work titles.
- `sportas.json` — unchanged. 5 quoted occurrences, 4 distinct surfaces (`Warriors`,
  `Knicks`, `Celtics`, `Lakers`): club names in Lithuanian place forms
  (`Filadelfijos „Warriors“`, ...). Not works, nothing to change.

Budget: **$0.00** of the $2.00 cap (D043) — hand edit, no `questions:ai` call,
`logs/questions-ai.jsonl` untouched.

Checks:

- `npm run validate:questions` — all 10 packs valid, exit 0.
- `npm run questions:check -- data/questions/istorija.json` — `valid (600 questions,
  1 categories)`, exit 0.
- Mapping recorded in `docs/research/R7-proper-names-map.md`, phase 3 section.
