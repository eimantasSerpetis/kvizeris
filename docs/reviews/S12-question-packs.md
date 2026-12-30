# S12 question packs review

Reviewed the uncommitted S12 change against `docs/slices/S12-question-packs.md`
(authoritative), `AGENTS.md`, `docs/decisions.md` D016/D020/D022/D025,
`docs/research/R5-style.md` section 4 and `schemas/question-pack.v1.schema.json`, in these
files: the 10 packs in `data/questions/*.json`, the deletion of
`data/questions/lt-basics.json`, `tests/fixtures/questions/lt-basics.json` and the test files
that now read it.

I have no shell. I could not run `git status`/`git diff`, so the changed-file list is taken
from the task text. I could not run `npm run validate:questions`, `npm run questions:check`,
`npm run typecheck`, `npm test` or `npm run build`, and I did not re-verify the structural
counts the delegator reports (600 per pack, 360/120/120 types, 240/240/120 difficulty, unique
ids, no duplicate prompt inside a pack, 4 choices, `answers[0]` in `choices`, `["Tiesa",
"Netiesa"]`, one `___` per fibbage, no `media`, no `source.url`, 126 cross-pack prompt
groups). Those are quoted below as the delegator's numbers, not as findings of mine. The S11
CLI logging follow-up committed as 3036c3c is out of scope here.

One housekeeping item: while writing this file I accidentally created
`docs/reviews/S12-question-packs.md.tmp-fix` and I have no tool to delete it. It is empty
apart from a "DELETE ME" line; please run
`rm "docs/reviews/S12-question-packs.md.tmp-fix"` before committing. No other file was
touched.

## What was sampled

Roughly 390 questions (about 6,5 % of 6000) in 8 of the 10 packs; `mokslas` and `kultura`
were touched only through greps. Reads used `offset`/`limit`, never a whole 110 KB file.

| Pack | Ids read | Count |
|---|---|---|
| `geografija` | 001-040 (mc), 361-480 (true_false, the whole block), 481-505 and 581-600 (fibbage), 167, 342 | ~205 |
| `kinas` | 001-010, 206-208, 289-292 (mc), 361-385 (true_false), 481-500 (fibbage) | ~63 |
| `lietuva` | 001-006 (mc), 361-374 (true_false), 481-496 (fibbage) | ~36 |
| `menas` | 001-006, 020-028, 038-039 (mc), 361-368 (true_false), 481-485 (fibbage) | ~28 |
| `gamta` | 263 (mc), 499-528 (fibbage) | ~31 |
| `sportas` | 072-074, 172-174 (mc), 588-594 (fibbage) | ~10 |
| `pasaulis` | 145-147, 158-161 (mc) | ~7 |
| `istorija` | 001-006 (mc) | ~6 |

Plus whole-tree greps for placeholders, URLs, `media`/`url`/`license` keys, "Kuris iš šių",
`Šaltinis:` prefixes, digits in prompts, prompt terminal punctuation and very short prompts;
and a read of `tests/fixtures/questions/lt-basics.json`, the `package.json` scripts,
`src/server/questions.ts`, `src/server/game.ts` (fibbage answer matching) and the test imports.

## What checks out

- **No banned content.** Grep over `data/questions` for `Kažkas|kažkas|TODO|TBD|XXX|lorem|
  FIXME|placeholder|http|www\.` returns nothing, and so does a grep for `"media"`, `"url"`,
  `"license"`: no URLs, no media blocks, no placeholder words anywhere (S12 target: media
  absent).
- **Prompt shape.** Every `"prompt":` line ends in `?`, `.` or the `___` blank; no double
  spaces; no "Kuris iš šių" list question. Numeric answers in `multiple_choice` are spelled
  out (`geografija-009` "Trys", `menas-002` "Septynios", `sportas-172` "Trisdešimt dvi"),
  which matches R5 section 4.
- **Pack layout.** `schemaVersion`, `pack`, `categories` (single slug plus Lithuanian label)
  and the id blocks are as the spec asks: `001-360` multiple_choice, `361-480` true_false,
  `481-600` fibbage, in that order, in every pack I opened.
- **Lithuanian.** Diacritics and quotation marks (`„…“`) are correct in everything I read,
  including declension in answers (`geografija-486` "Kuršių ___" → "marias", `kinas-492`
  "tetą ___" → "Petuniją", `lietuva-492` "penkerius metus"), and names are in the usual
  Lithuanian form (the "Fransis/Frensis Kopola" case is noted under Nice-to-have).
- **Facts I checked and found correct** (a sample, not a guarantee): `geografija-007`
  Drūkšiai, `-008` Aukštojas (and `-457`, `lietuva-373` both say Netiesa for Juozapinė, so the
  library is consistent there), `-014` "didžiausia **karštoji** dykuma" Sachara (the Antarctic
  trap avoided), `-417` Rusnės sala, `-418` Platelių ežeras in Žemaitijos NP, `-459` Poland the
  shortest land border, `-461` Nemunas shorter than Dauguva, `-464`/`-465` Temzė/Kleidas not
  the longest (Severn/Tay), `-467` Rhine, `-469`/`-470` Congo crosses the equator twice and is
  the deepest river, `-474` Cyprus not second-largest (third), `-475` Corsica larger than
  Crete, `-477` Kazbek lower than Elbrus, `-480` doubly landlocked Uzbekistan, `-587`
  Vaalserberg for the "žemyninės dalies" (Mount Scenery correctly excluded), `-588` Botrange,
  `-589` Gaiziņkalns, `-590` Suur Munamägi, `-591` Śniardwy, `-592` Lubāns, `-593` Peipus,
  `-594` Trichonida, `-596` Aliakmonas, `-597` Iskar, `-598` Váh, `-599` São Miguel, `-600`
  Denmark Strait; `kinas-468`/`-469`/`-473` Oscar facts; `lietuva-364`/`-365` flag and anthem
  (correctly Netiesa), `-371` Trakai castle on a lake island, `-372` Kryžių kalnas not near
  Palanga, `-488` anthem opening, `-494`/`-495` dates; `sportas-072` 1992 bronze, `-073` three
  EuroBasket titles, `-588` 1975 cricket, `-592` 1926 table tennis, `-593` Kramnik 2000,
  `-594` Tal 1960; `istorija-001`-`006` Mindaugas, Vytautas at Žalgiris, Jogaila at Kreva,
  Mažvydas and the Catechism; `menas-001`/`-005` colour mixing, `-361` Mona Liza on a wooden
  panel, and `menas-028`'s answer "Antonijus Vivaldis" for "Keturi metų laikai".
- **Tests and fixture.** No test reads a shipped pack any more: `questionPack.test.ts:15`,
  `questionsCli.test.ts:33`, `options.test.ts:37`, `classicRound.test.ts:36`,
  `fibbageRound.test.ts:35`, `fibbage.test.ts:189`, `game.test.ts:207` and `results.test.ts:34`
  all read `tests/fixtures/questions/lt-basics.json`; a grep for `data/questions` under
  `tests/` finds only the CLI error-message test that asserts a bad `--pack` path. The fixture
  has both categories and all three playable types. No file under `src/` names a pack file;
  `src/server/questions.ts:17-23` loads every `*.json` in `data/questions`, so the 10 new
  packs plus the pack deletion need no code change.
- **Fibbage matching is exact.** `lieKey` (`src/server/game.ts:153`) is trim + lowercase with
  no diacritic folding, and `submitLie` (`:711`) rejects a lie equal to any accepted answer.
  This is what makes the fibbage findings below matter.

## Must-fix

1. **`data/questions/geografija.json` `geografija-484` contradicts three other items.**
   Prompt: "Aukščiausia Europos viršukalnė yra ___." with `answers: ["Monblanas",
   "Monblano kalnas"]`. Three items in the library say Elbrus: `gamta-263` "Koks kalnas yra
   aukščiausias Europoje?" → Elbrusas (Mont Blanc as a distractor), `pasaulis-159` "Kokia
   viršukalnė yra aukščiausia Europoje?" → Elbrusas (Mont Blanc as a distractor), and the same
   pack's `geografija-342` → Monblanas for "aukščiausia **Europos Sąjungoje**". As written,
   `geografija-484` is factually wrong, and a party that gets both `-484` and `gamta-263` in
   one evening will call it out. Smallest fix: change the prompt to "Aukščiausia Europos
   Sąjungos viršukalnė yra ___." and keep Monblanas; leave the other three alone.

2. **`data/questions/geografija.json` true_false answers are 107 Tiesa / 13 Netiesa.** I read
   all 120 (`geografija-361`-`480`); Netiesa occurs only at 363, 381, 387, 401, 412, 423, 424,
   430, 457, 464, 465, 474, 477. A player who always presses "Tiesa" scores 89 % in that pack,
   and the correct choice is never in doubt in long runs (`-373`-`-380`, `-388`-`-400` are
   almost all Tiesa). That is a gameplay defect rather than a schema one, so the call is the
   user's, but the fix is cheap: rewrite about 40 of the Tiesa prompts into their false form
   (for example alongside `-381` "Lietuvoje yra miestas, turintis daugiau nei vieną milijoną
   gyventojų"; "Kuršių nerija yra sala" from `-376`; "Kaunas yra prie Baltijos jūros" from
   `-377`). My partial samples of the other packs are better (`lietuva-361`-`374`: 6 of 14
   Netiesa; `kinas-361`-`385`: 4 of 21), so count every pack first with the command in the
   last section and only then fix the outliers.

3. **`data/questions/gamta.json` `gamta-499`-`528` fibbage items have no checkable truth.**
   Thirty consecutive easy fibbage items ask for a word, not a fact: `gamta-500` "Gaidys ryte
   ___." → "gieda", `-501` "Višta deda ___." → "kiaušinius", `-502` "Katė gaudo ___." →
   "peles", `-504` "Lokys labai mėgsta ___." → "medų", `-522` "Pavasarį sniegas ___." →
   "tirpsta", `-523` "Rudenį lapai ___." → "krinta", `-524` "Po lietaus gatvės būna ___." →
   "šlapios", `-525` "Rūkas dažniausiai būna ___." → "ryte", `-527` "Aukšta žemės vieta
   vadinama ___." → "kalnu", `-528` "Upės pradžia vadinama ___." → "šaltiniu". Because
   `lieKey` compares the exact text, "purvinos", "vakare", "kalva", "versmė" and "žuvį" are
   accepted as *lies*, and the TV then shows a true answer flagged as a lie. S12 requires
   checkable, unambiguous facts, and these are the kind of item the "no placeholders" rule
   targets. Smallest fix: replace them with noun facts — `gamta-526` "Ryto žvaigžde dažnai
   vadinama ___" (Venera / Aušrinė) and `geografija-486` "plaukiama per Kuršių ___" (marias)
   are the right shape — or at minimum delete the ~20 that have no single correct word.

4. **`data/questions/lietuva.json` `lietuva-494` and `lietuva-495` fibbage answers are long
   phrases with no short variant.** `lietuva-494` "Liepos šeštąją minima Lietuvos valstybės ___
   diena." accepts only "karaliaus Mindaugo karūnavimo"; `lietuva-495` "Lietuvos valstybės
   atkūrimo aktas buvo pasirašytas ___ metų vasario šešioliktąją." accepts only "tūkstantis
   devyni šimtai aštuonioliktųjų". A player typing "Mindaugo karūnavimo" or "1918" — the
   obvious answers — passes the `lieKey` check and becomes a lie option sitting next to the
   near-identical truth. The library already shows the right pattern: `sportas-588` accepts
   both "1975" and the spelled-out form. Smallest fix: `-494` accept "Mindaugo karūnavimo"
   (and accept both with and without "karaliaus"), `-495` put "1918" first and keep the
   spelled-out form second.

5. **`data/questions/menas.json` `menas-028` has the wrong name in `source.text`.** The answer
   and choices use "Antonijus Vivaldis"; the source says "Muzikos enciklopedija, straipsnis
   apie **Antaną** Vivaldį". One-word fix: "apie Antonijų Vivaldį". A source line that
   disagrees with its own answer undercuts the "facts checkable" promise.

6. **`data/questions/menas.json` `menas-004` has a second defensible answer.** "Kas sukūrė
   skulptūrą „Dovydas“, stovinčią Florencijoje?" with `answers: ["Mikelandželas"]` and
   "Donatelas" as a distractor — Donatello's bronze David also stands in Florence (Bargello).
   Smallest fix: add one qualifier, "Kas sukūrė **marmurinę** skulptūrą „Dovydas“, stovinčią
   Florencijoje?" (Donatello's David is bronze); no choice change needed.

## Nice-to-have

- **Cross-pack duplicates, including identical presentation.** `geografija-001` and
  `lietuva-001` are the same prompt ("Kokia yra Lietuvos sostinė?") with the same four choices
  in the same order; `geografija-006`/`lietuva-005` ("Kokia upė teka per Vilnių?"),
  `geografija-002`/`lietuva-004` (longest Lithuanian river, reworded) and
  `gamta-263`/`pasaulis-159` (highest mountain in Europe) repeat the same fact. This only
  bites when the host ticks two categories, and the arithmetic is kind: with ~126 duplicate
  pairs over 6000 questions, a 12-question classic round has well under a 1 % chance of
  showing both. Cheap improvement when a pack is next touched: rotate the choice order on the
  duplicate, or retire one copy.
- **The same fact is asked twice inside one pack, in two classic types.** `lietuva-004` (mc,
  "Kokia yra ilgiausia Lietuvos upė?"), `lietuva-363` (true_false, "Nemunas yra ilgiausia
  Lietuvos upė.") and `lietuva-481` (fibbage) are one fact three times; `lietuva-006` and
  `lietuva-482` repeat Drūkšiai; `kinas-001` (mc) and `kinas-361` (true_false) both ask who
  directed Titanic; `geografija-008` and `geografija-457` both turn on Aukštojas versus
  Juozapinė. One copy per mode (classic vs fibbage) is defensible; within classic it is the
  "near-identical variants" the spec asks to avoid.
- **`source.text` style is inconsistent between packs.** `kinas`, `lietuva` and `gamta` prefix
  every value with "Šaltinis: " ("Šaltinis: IMDb", "Šaltinis: Visuotinė lietuvių
  enciklopedija"), while `geografija` and `menas` do not. The prefix carries no information —
  the field is already a source — and every `kinas` easy item (`kinas-001`-`020` etc.) shares
  the bare value "Šaltinis: IMDb", which is a blanket label rather than a per-item source.
  Dropping the prefix and, for the easy `kinas` items, naming the film's IMDb entry (as the
  medium items already do: "IMDb filmo „Krikštatėvis“ įrašas") would make the field honest.
- **Long template runs.** `geografija-498`-`512` are all "Miestas, kuriame stovi X, yra ___.";
  `geografija-585`-`590` are all "Aukščiausia X viršukalnė yra ___." and `-591`-`594`
  "Didžiausias X ežeras yra ___." The items are correct, but a 12-question round drawn from
  one category can land three of them and the party will notice the boilerplate. When the
  packs are next edited, reword a third of each run.
- **Thin easy items.** `kinas-367` "Filme „Žaislų istorija“ pagrindiniai veikėjai yra
  žaislai.", `kinas-374` "Filme „Liūtas karalius“ Simba yra liūtas.", `kinas-377` "Olafas yra
  sniego senis.", `geografija-376` "Kuršių nerija yra siaura smėlio nerija." and `geografija-379`
  "Trakai yra netoli Vilniaus." carry no real tension — worth swapping out during the
  true/false rebalancing in Must-fix 2.
- **`pasaulis-158` "Kuri valstybė turi daugiausiai salų pasaulyje?" → Švedija.** The claim
  depends on the counting body (Sweden's SCB counts ~267 000; Finnish and Norwegian counts are
  quoted in the same range), and the distractor set holds both Suomija and Kanada. Either
  qualify the prompt ("pagal Švedijos statistikos tarnybos duomenis") or replace the item.
- **`geografija-595` "Ilgiausia Portugalijos upė yra ___." → Težas.** The Tagus is the longest
  river on the Iberian Peninsula, but the Douro has the longer course inside Portugal, so
  "Douras" is a fair player answer that `lieKey` will treat as a lie. Add "Douras" as a second
  accepted answer.
- **`kinas-484` "Filme „Šrekas“ Fionos tėvas karalius vardu ___." → Haroldas.** King Harold
  appears in "Šrekas 2", not in the film named in the prompt; add the "2" to the title (and to
  `kinas-483` if it means the sequel too).
- **`geografija-007` choice naming.** The choices mix "Drūkšiai" with "Platelių ežeras"; either
  put the word in the prompt ("Koks ežeras yra didžiausias Lietuvoje?") or drop the redundant
  "ežeras" from the choice.
- **"Fransis Fordas Kopola" (`kinas-008`, and the same form wherever it recurs).** The usual
  Lithuanian form is "Frensis Fordas Kopola" (Francis → Frensis). Worth one grep-and-replace
  with the user's preferred spelling.
- **Key order inside `questions[]` is not uniform.** `menas-001` puts `answers` before
  `choices` while `menas-361` puts `choices` before `answers`; `geografija-001` and
  `geografija-021` differ the same way. Harmless to the schema and to the game, but one
  normalising pass makes future diffs readable.
- **Difficulty labels are loose.** `geografija-439` "Pekinas yra į šiaurę nuo Šanchajaus." is
  labelled medium; `geografija-384` "Lietuvos pajūris yra apie šimtą kilometrų ilgio." and
  `geografija-446` "Suomijoje yra daugiau nei šimtas tūkstančių ežerų." sit in easy where a
  count trivia item fits medium. The 240/240/120 split per pack already matches the 40/40/20
  target, so no change is needed for acceptance; a calibration pass while editing would help.

## Commands the delegator must run

I could not run any of these. Run them from the repo root and put the exit codes in the
handoff.

1. Schema and the project's own checker over all 10 packs:
   `npm run validate:questions` then `npm run questions:check -- data/questions/*.json`
2. Regression gates for S12 acceptance 3:
   `npm run typecheck`, `npm test`, `npm run build`
3. Tiesa/Netiesa split per pack (supports Must-fix 2; modifies no file):
   `node -e "const fs=require('fs');for(const f of fs.readdirSync('data/questions').sort()){const p=JSON.parse(fs.readFileSync('data/questions/'+f,'utf8'));const tf=p.questions.filter(q=>q.type==='true_false');const t=tf.filter(q=>q.answers[0]==='Tiesa').length;console.log(f,'true_false',tf.length,'Tiesa',t,'Netiesa',tf.length-t);}"`
4. Duplicate prompt groups across all packs (supports the first Nice-to-have):
   `node -e "const fs=require('fs');const m=new Map();for(const f of fs.readdirSync('data/questions').sort()){const p=JSON.parse(fs.readFileSync('data/questions/'+f,'utf8'));for(const q of p.questions){const k=q.prompt.toLowerCase();if(!m.has(k))m.set(k,[]);m.get(k).push(q.id);}}const d=[...m].filter(([,v])=>v.length>1);console.log('groups',d.length);console.log(d.map(([k,v])=>k+' :: '+v.join(', ')).join('\n'));}"`
5. Confirm the seed pack is gone and the fixture is in place before commit:
   `test -f data/questions/lt-basics.json && echo PRESENT || echo absent` and
   `test -f tests/fixtures/questions/lt-basics.json && echo PRESENT || echo absent`
6. Remove the stray file I created: `rm "docs/reviews/S12-question-packs.md.tmp-fix"`
7. Confirm nothing is staged: `git status --short` (read-only; the delegator runs git, I do
   not).

## Resolutions (delegator, after the must-fix batches)

- **Must-fix 1** — `geografija-484` prompt now asks for the highest peak of the **European
  Union** (`Aukščiausia Europos Sąjungos viršukalnė yra ___.`), answers kept.
- **Must-fix 2** — true_false rebalanced to 60 Tiesa / 60 Netiesa in every pack (was 874 /
  326 overall): geografija 47 flips, istorija 36, sportas 37, menas 39, kinas 41, lietuva
  17, gamta 19, mokslas 15, kultura 10, pasaulis 13 = 274 flips. Thin easy statements
  (geografija-376, -379, kinas-367, -374, -377) replaced with content-bearing false
  statements as part of the flips. Verified: 600 Tiesa / 600 Netiesa across 10 packs.
- **Must-fix 3** — gamta-499..528 rewritten: 29 easy fibbage items that asked for a natural
  word were replaced with checkable fact-based fibbage items (gamta-526 kept).
- **Must-fix 4** — lietuva-494 now accepts `Mindaugo karūnavimo`; lietuva-495 lists `1918`
  first and keeps the spelled-out form.
- **Must-fix 5** — menas-028 `source.text` now names Antonijų Vivaldį.
- **Must-fix 6** — menas-004 prompt now asks for the **marble** David.
- Extra small fixes from the nice-to-have list folded into the same batches:
  geografija-595 accepts `Douras`; kinas-484 names `Šrekas 2`; `Fransis Fordas Kopola` →
  `Frensis Fordas Kopola` (9 strings in kinas); pasaulis-158 qualified with the Swedish
  statistics source.
- Delegator checks after the fixes: `npm run typecheck`, `npm run build` exit 0; `npm test`
  13 files / 122 tests passed; `npm run validate:questions` exit 0 (10 packs);
  `npm run questions:check -- data/questions/*.json` valid for all 10; per-pack mix check
  600 = 360/120/120, difficulty 240/240/120, ids `<slug>-001..600`, 0 intra-pack duplicate
  prompts, true_false 60/60; 122 prompt groups still repeat across packs (~2%).
- Remaining nice-to-have items moved to `docs/backlog.md` (B031-B036).
