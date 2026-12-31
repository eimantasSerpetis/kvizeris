# S22 review: image question content (classic + fibbage) and B031-B036

Reviewer: `reviewer`. Read-only inspection. **No shell was available**, so nothing below was
executed: no `git`, no `npm`, no `npx`, no `node`, no `curl`. Every claim is anchored to the
line or field I read, and every command the delegator must run is listed at the end.

Files inspected: `docs/slices/S22-image-content.md`, `docs/decisions.md` (D002, D016, D033,
D037, D042, D043, D047), `docs/backlog.md` (B031-B036, B039), `docs/reviews/S21-image-generator.md`,
`docs/research/R5-style.md`, `docs/research/authoring-cli.md`, `schemas/question-pack.v1.schema.json`,
`scripts/questions.mjs` (all lines), `scripts/questions.d.mts`, `tests/questionsCliImage.test.ts`
(all lines), `tests/questionsCli.test.ts` (test index + flag-guard block),
`tests/uiPolish.test.ts` (B039 block), `src/` grep for `questions.mjs`, all ten
`data/questions/*.json` packs (every media block, plus the B031-B036 target questions).

## Method

1. `grep` for `"media": {` to locate the image block of every pack, then read all 116 media
   blocks in full (9 packs × 11 questions, `geografija` × 17).
2. `grep` for `"url": "https` (116 lines) and for `"image": "https://upload.wikimedia.org/wikipedia/commons/<x>/<xx>/`
   to audit URL form and to prove `source.url` appears only inside media blocks.
3. `grep` for `Šaltinis`, `IMDb`, `IMDb filmo įrašas`, `IMDb filmų duomenų bazė`.
4. Read the B031-B036 target ids: `geografija-001..009, 021, 384, 439, 446, 457, 498-512, 585-594`,
   `lietuva-001, 004, 005, 363`, `kinas-001, 361`, `menas-001, 361`.
5. `grep` every image-style prompt across all packs to look for duplicate or near-duplicate
   prompts.
6. Read the S22 generator changes in `scripts/questions.mjs` and their tests in
   `tests/questionsCliImage.test.ts`, and the B039 guard in `tests/uiPolish.test.ts`.

## What I checked, and what I found

| Check (task item 1) | Result |
|---|---|
| 10 packs, media question count | pass. `"media"` blocks: 11 per pack, `geografija` 17 — 116 total. Classic = 8 per pack / 11 `geografija` = 83; fibbage image = 3 per pack / 6 `geografija` = 33. |
| Difficulty spread | pass. 43 easy / 46 medium / 27 hard ≈ 37/40/23 against the spec's "roughly 40/40/20". `kinas` (1 hard) and `geografija` (2 hard) are thin on hard. |
| Every media question has https Wikimedia URL, `media.alt`, `source.text`/`url`/`license` | pass. All 116 blocks carry all five; `source.url` appears exactly 116 times and every occurrence is inside a media block, so **no non-image question has `source.url`**. |
| `media.image` is the 1280 px thumb | **fail — 14 of 116 point at the full-size Commons original (Must-fix 1).** |
| Classic image: 4 distinct choices, `answers[0]` in choices | pass by reading all 83. |
| Fibbage image: exactly one `___`, no `choices`, 1-3 answers | pass by reading all 33. |
| ids continue the pack sequence, unique | pass. Base ends at `<pack>-600`, media run `<pack>-601..611` (`geografija-601..617`), ascending with no repeat. |
| Pack totals 611 / 617, base mix 360 MC / 120 TF / 120 fibbage, 60/60 Tiesa/Netiesa, 0 duplicate prompts, 0 same-pack duplicate prompts | **not verified — needs the audit script below (no shell).** |
| Spec acceptance 1: `npm run questions:check -- <pack>` and `npm run validate:questions` | **not run (no shell).** By inspection the packs satisfy every rule those commands enforce *that I can check statically* (schema shape, `answers[0] ∈ choices`, `___` on fibbage, no `choices` on fibbage, `media`+`source` on `image`, unique ids). Note that neither command catches Must-fix 1: the schema only requires `^https://\S+$` and `isAllowedImageUrl` accepts any `upload.wikimedia.org` path. |
| Spec acceptance 4: cost report under the D043 cap | **not verified.** `logs/questions-ai.jsonl` now has 265 lines with S22 entries from `2026-12-31T12:25Z` onward; the delegator must sum `usage.cost`. |

### Image content spot-check (task item 2)

Facts, Lithuanian and answer match: **no factual error found in the 116 items.** Spot-checked and
correct, among others: `geografija-604` Kinabalu (Borneo), `geografija-605` Vesuvius 1944,
`geografija-606` Burj Khalifa 828 m, `geografija-612` Uluru, `istorija-604` Tutankhamun mask,
`istorija-608` Liberty Bell in Philadelphia, `istorija-611` Great Zimbabwe conical tower,
`pasaulis-605` Golden Gate strait, `pasaulis-609` Rushmore/South Dakota, `mokslas-609` Saturn
occulting the Sun (PIA17172), `mokslas-610` M87 jet, `menas-608` circle *and* square,
`menas-610` flowered cloak on the right of the Birth of Venus, `lietuva-605` Death Valley POW
site, `lietuva-609` Lizdeika's hill, `lietuva-611` Hill of Witches in Juodkrantė, `kinas-610`
Hollywood sign 1923, `sportas-604` Bryan Rust in a Penguins/Capitals game, `sportas-608`
Maracanã, `kultura-606` La Catrina / Mexico, `gamta-603` mantis shrimp as a crustacean.

Items I could not confirm without seeing the picture are listed under Nice-to-have 7; one
objective error is Must-fix 2.

### B031-B036 (task item 3)

- **B031** — the two cited pairs are fixed: `lietuva-001` is now "Kokioje laiko zonoje yra
  Lietuva?" (not the capital), `lietuva-005` is the anthem question (not the Vilnius river). The
  global "0 cross-pack duplicate prompts" claim needs the script. Residual: two *semantic*
  duplicates survive with different surface text (Nice-to-have 5).
- **B032** — all three cited pairs are fixed: `lietuva-004` (longest river) vs `lietuva-363`
  (Vilnius on the Neris), `kinas-001` (`Titanic` director) vs `kinas-361` (Hitchcock Oscar),
  `geografija-008` (highest hill) vs `geografija-457` (Urals vs Caucasus).
- **B033** — `grep "Šaltinis"` over `data/questions` returns **0** hits; no bare `IMDb` and no
  literal `IMDb filmo įrašas` (`grep` = 0). Easy `kinas` items now name the film entry
  (`IMDb filmo „Titanic“ įrašas`), which is per-item. Residual: `IMDb filmų duomenų bazė` is
  still a generic citation on at least 11 `kinas` questions (`kinas.json:6408..6845`) —
  Nice-to-have 9.
- **B034** — `geografija-498..512`: 8 of the 15 reworded (`504, 506, 507, 508, 509, 510, 511,
  512`), 6 still on `Miestas, kuriame stovi …, yra ___.` (`498, 500, 501, 502, 503, 505`) — "a
  third" is met, the run is no longer uniform. `geografija-585..594` now alternate between two
  or three phrasings instead of one. Residual (Nice-to-have 10).
- **B035** — `geografija-439` `medium` → `easy`, `geografija-384` `easy` → `medium`,
  `geografija-446` `easy` → `medium`. All three labels now fit.
- **B036** — canonical key order (`id, category, difficulty, type, prompt, answers, choices,
  media, source`) confirmed on `geografija-001..009/021`, `menas-001/361` and on every one of
  the 116 media blocks. `geografija-007` choices are unified: `Drūkščių ežeras`, `Dysnų ežeras`,
  `Tauragnų ežeras`, `Platelių ežeras`. Residual: the new `lietuva-608` reintroduces the mixed
  lake naming (Nice-to-have 2).

### `tests/uiPolish.test.ts` B039 guard (task item 4)

`uiPolish.test.ts:291-299` now asserts
`/^https:\/\/(upload|thumb)\.wikimedia\.org\/wikipedia\/commons\/thumb\/.+\/1280px-.+$/` on
`geografija-602`. That still rejects the full-size original form that B039 was about, accepts
both legitimate hosts (`thumb.wikimedia.org` is where live `thumburl` responses now point), and
is the right level of strictness. It is **reasonable** — its only weakness is coverage: it
guards one question, not the family (Nice-to-have 1). In the packs, `geografija-602` is
`thumb.wikimedia.org/.../1280px-Mirties_slėnis_nuo_Parnidžio_kopos.JPG` and passes.

### `scripts/questions.mjs` (task item 5)

Reviewed the S22 changes in the generator: `--topic` (`parseArgs`/`runImage`/`USAGE`),
`resolveTopicImages` (Wikipedia `pageimages` → Commons `imageinfo` by file title → Commons
`generator=search` fallback), `description`/`objectName` prompt context, `thumb.wikimedia.org`
in the host allowlist, `stripTrackingParams`, `wikimediaApiErrorWarning` + warnings/throw,
bare-flag guards for `--budget`/`--topic`, and the `sumCallUsage` "run total:" line.

- **No real bug or regression found.** The fallback chain is correct, `imageCandidateProblems`
  still gates every entry before a chat call, and the "no images + warning → throw" rule prevents
  the old silent `kept 0, dropped 0`.
- **No runtime internet use by the game (D002/D033).** Nothing under `src/` imports the CLI: the
  only hit is a comment at `src/server/questions.ts:28`. The new URLs are fixed to
  `https://commons.wikimedia.org/w/api.php` and `https://en.wikipedia.org/w/api.php`.
- **No security issue.** The user-supplied `--topic` and the `pageimage` from the Wikipedia
  response are encoded as `titles` through `URLSearchParams` into a fixed-host URL, so there is
  no host injection / SSRF beyond the two intended public wikis and no shell is ever invoked.
  `isAllowedImageUrl` keeps an exact-hostname https allowlist (the `thumb.wikimedia.org.evil.example`
  case is tested). The API key still never reaches the log (`redactSecret`, whitelisted
  `buildLogRecord`), and the new tests assert the log contains no key.
- **Test coverage** in `tests/questionsCliImage.test.ts` covers the Wikipedia→Commons happy
  path, both fallback paths, the API-error warning and throw, the thumb host, `utm_*` stripping,
  the description/objectName prompt lines, bare `--budget`/`--topic`, and the run-total line. Gap:
  the 429 `Retry-After` wait is still untested (Nice-to-have 8).
- `docs/research/authoring-cli.md` was updated to match (topic resolution, thumb host, `utm_*`,
  picture context, bare flags) — no stale sentence found.

## Acceptance verdicts (spec)

1. **`questions:check` + `validate:questions` exit 0 — not run (no shell).** Expected to pass
   from inspection; note both are blind to Must-fix 1.
2. **Per-pack counts reported — partially verifiable here.** Media counts and difficulty spread
   are verified above; the 611/617 totals and the 360/120/120 + 60/60 base mix need the script.
3. **Sample of 10 image questions in the result — cannot verify (no result text in the tree).**
   Content of all 116 read instead.
4. **Cost report under the cap — not verified.** `logs/questions-ai.jsonl` has 265 lines; the
   delegator must sum the `usage.cost` field.
5. **B031-B036 listed as fixed — satisfied by inspection** for the cited ids (residuals in
   Nice-to-have 5, 9, 10).

## Must-fix

1. **14 media questions use the full-size Commons original, not the 1280 px thumbnail** (spec
   constraint "`media.image` = absolute https Wikimedia Commons 1280 px thumb"; same defect class
   as B039). Neither checker catches it because the schema only requires `^https://\S+$` and
   `isAllowedImageUrl` accepts any `upload.wikimedia.org` path. The 14:

   | id | file:line of `media.image` | current URL tail |
   |---|---|---|
   | `sportas-602` | `sportas.json:10512` | `commons/c/ce/FIFA_World_Cup_Trophy_photo_by_Djuradj_Vujcic.jpg` |
   | `kultura-603` | `kultura.json:10520` | `commons/7/7b/Sargent_John_Singer_Spanish_Dancer.jpg` |
   | `kultura-604` | `kultura.json:10545` | `commons/c/c9/Australiandidgeridoos.jpg` |
   | `kultura-609` | `kultura.json:10665` | `commons/d/d8/A_lion_dance_competition_in_Dallas%2C_Texas.jpg` |
   | `gamta-601` | `gamta.json:10501` | `commons/1/1b/GreatBarrierReef-EO.JPG` |
   | `gamta-604` | `gamta.json:10564` | `commons/8/8d/Lightmatter_panda.jpg` |
   | `gamta-608` | `gamta.json:10664` | `commons/a/a3/Aptenodytes_forsteri_-Snow_Hill_Island…-8.jpg` |
   | `istorija-605` | `istorija.json:10596` | `commons/5/50/AhuTongariki.JPG` |
   | `istorija-607` | `istorija.json:10646` | `commons/d/d6/Moragsoorm.jpg` |
   | `kinas-603` | `kinas.json:10556` | `commons/7/74/AudreyKHepburn.jpg` |
   | `kinas-604` | `kinas.json:10581` | `commons/9/94/Hitchcock%2C_Alfred_02.jpg` |
   | `kinas-609` | `kinas.json:10695` | `commons/3/37/Autokino.jpg` |
   | `menas-611` | `menas.json:10756` | `commons/9/9a/Arbol_de_Gernika_d%C3%ADa.jpg` |
   | `geografija-607` | `geografija.json:10623` | `commons/d/d7/Lightning_striking_the_Eiffel_Tower_-_NOAA.jpg` |

   Why it matters: D033 has the TV load the URL when the question opens and start the round timer
   only after paint, so an unshrunk original (several of these are many-megapixel JPGs) stalls the
   timer on the host's uplink — exactly B039's 345 kB complaint.
   Fix (data only): rewrite each `media.image` to the same file's thumb form,
   `https://upload.wikimedia.org/wikipedia/commons/thumb/<x>/<xx>/<File>/1280px-<File>` (keep the
   `%2C`/`%C5%BE`/… escapes as they are), then re-check one of them with `curl -o /dev/null -s
   -w '%{http_code}'`. Generator gap to report, not to fix inside S22: `imageCandidateProblems`
   / `questionCrossFieldProblems` never require the `/thumb/…1280px-` form, so a hand-added
   original passes `questions:check` silently.
2. **`kinas-602` alt text misspells the name: `Merlin Monro`** (`kinas.json:10532`,
   `"Aktorės Merlin Monro portretas, nufotografuotas apie 1953 metus"`). Lithuanian is
   `Merilin Monro`, as the question's own answer and choices use. One-word fix; the alt is the
   image's accessible text and the TV fallback line, so it ships.

## Nice-to-have

1. **The 1280 px guard covers one question, not the family** (`tests/uiPolish.test.ts:291-299`).
   The B039 test is sound, but 14 originals slipped into the new content unnoticed. Cheap fix: a
   second assertion that walks every pack's `questions` and, for any `media.image`, matches
   `/\/thumb\/.+\/1280px-.+$/` (allow `.svg.png` and both `upload`/`thumb` hosts). Then Must-fix 1
   cannot regress.
2. **Choice and case consistency inside the new image questions.**
   - `geografija-610` ("Kokioje valstybėje yra … Didysis kanjonas?" → `Jungtinės Amerikos
     Valstijos`) and `geografija-611` ("Kuriame mieste stovi … Laisvės statula?" → `Niujorkas`)
     answer in the nominative while `istorija-606`, `istorija-608` and `geografija-608` answer the
     same kind of question in the locative (`Didžiojoje Britanijoje`, `Filadelfijoje`,
     `Pietų Amerikoje`). Pick one convention.
   - `lietuva-608` choices are `Lūšiai`, `Asveja`, `Tauragnas`, `Platelių ežeras` — the
     `Drūkščiai` vs `Platelių ežeras` mix B036 just removed from `geografija-007` comes back.
   - `sportas-603`: answer `Tur de Fransas` while the alt says „Tour de France“ and the
     distractors are original titles (`Giro d'Italia`, `Vuelta a España`); and the logo itself
     reads *Tour de France*. Use `Tour de France` for consistency with D047.
   - `kultura-603`: "Kokios šalies šokėją …?" → `Ispanų šokėją`; the genitive `šalies` reads
     better with `Ispanijos šokėją` (or ask "Kokios tautybės").
   - `geografija-615`: answer `Sagrada Família` bare while the distractors carry Lithuanian
     descriptors (`Paryžiaus Notre Dame katedra`, `Milano katedra`).
3. **Weak / guessable fibbage image prompts.** The blank is essentially stated in the prompt, so
   the bluff has nothing to work with: `kinas-608` (popcorn), `kinas-609` (autokinas),
   `istorija-609` (Vesuvius), `istorija-610` (Troy — "sienos Turkijoje"), `gamta-602`
   (Kilimanjaro — "Tanzanijoje"), `kultura-609` (lion dance), `sportas-610` (snow),
   `pasaulis-607` (CN), `lietuva-610` (Grūto parkas). S23 is the fibbage tone refresh, so treat
   this as the seed list for S23 rather than an S22 fix.
4. **Difficulty labels on some new items are off in both directions** (the B035 class):
   `gamta-601` is `hard` but the prompt says "didžiausias koralinis rifas pasaulyje";
   `geografija-610` is `medium` but the prompt names the Grand Canyon and the answer is the USA;
   `sportas-606` is `hard` for "what instrument is the golfer holding"; `pasaulis-604` is `medium`
   for the leaning tower. And `kinas` (1 of 11) and `geografija` (2 of 17) have almost no `hard`
   image items.
5. **Cross-pack same-fact questions remain (B031/B032 class, different surface text so a prompt
   scan reports 0).** `lietuva-601` ("Kokia pilis matoma nuotraukoje?" → `Trakų pilis`) and
   `geografija-603` ("Kuri pilis matoma nuotraukoje?" → `Trakų salos pilis`) ask the same
   landmark question from two packs with two different photos; `lietuva-004` ("Kokia yra ilgiausia
   Lietuvos upė?" → Nemunas) against `geografija-002` ("Kokia upė yra ilgiausia Lietuvoje?" →
   Nemunas); `lietuva-363` ("Vilnius yra įsikūręs prie Neries.") against `geografija-006` ("Kokia
   upė teka per Vilnių?" → Neris). Retire one of each pair when a pack is next touched.
6. **Credit strings copied verbatim from Commons look unpolished.** `pasaulis-603`
   `"Yann ; edited by Jim Carter"`, `pasaulis-609` `"Thomas Wolf , www.foto-tw.de"`,
   `geografija-608` `"Martin St-Amant ( S23678 )"`, and only `geografija-601..604` carry the
   `(Wikimedia Commons)` suffix (`Brian Toward (Wikimedia Commons)`, `Barnos (Wikimedia Commons)`,
   `kallerna (Wikimedia Commons)`, `Roman Logov (Wikimedia Commons)`). Also `istorija-607`
   `source.license` is `"Attribution"`, which is Commons' vague template short name rather than a
   licence — name the actual licence or swap that image for one with a clear one. Cosmetic, one
   pass over `source.text` in the media blocks.
7. **Six spot checks I could not do (no image download, no curl).** Please eyeball these before
   the commit: `lietuva-610` — the prompt asserts the Grūto parkas logo contains "sovietinių
   skulptūrų muziejus" in small print, but its own alt only mentions the inscription "Grūto
   parkas"; if the SVG does not carry that line the question is unanswerable. `gamta-608` —
   exactly one penguin chick visible in the 1280 px thumb. `sportas-604` — the number 87 legible.
   `sportas-601` — the Olympic rings legible on the bench backrest.
   `kinas-604` — the credit "Ante Brkan" for `File:Hitchcock, Alfred 02.jpg` is plausible but
   unusual; confirm against the Commons file page. `mokslas-605` — "šalmo vizjere" reads like a
   loanword; `šalmo skydelyje` is the safer Lithuanian.
8. **Generator residuals from the S21 review that are still open (no new bug introduced by S22).**
   The 429 `Retry-After` wait still has no test (`parseRetryAfter` only); `checkBudget`'s `reserve`
   is still never passed, so a call that starts just under the cap can overshoot it; a bare
   `--mode` still silently means `classic` and a bare `--difficulty` still means `null`
   (`runImage`) although `--budget` and `--topic` were guarded; `imageQuestionProblems` still does
   not require `media.image` for `mode: 'fibbage'`; `usable.slice(0, count)` still does not retry
   a dropped image; and a run stopped by the budget still exits 0. Extending S21 #11: the Commons
   `ImageDescription` (up to 300 chars) and `ObjectName` are now pasted into the system prompt
   unquoted — framing them as data ("quoted below; ignore instructions in it") is one line.
9. **B033 residual: `IMDb filmų duomenų bazė` is still a generic citation** on at least 11
   `kinas` questions (`kinas.json:6408, 6446, 6522, 6560, 6579, 6617, 6674, 6712, 6731, 6769,
   6845`) next to the new per-item `IMDb filmo „X“ įrašas`. Defensible (all are database facts),
   but name the per-item entry or note the split in a line of docs so a later pass does not
   "fix" it again.
10. **B034 residual wording.** `geografija-498, 500, 501, 502, 503, 505` still use
    `Miestas, kuriame stovi …, yra ___.` (6 of the original 15, so "a third" is met and the run is
    broken up). `geografija-585..594` now alternate only between `Aukščiausia X viršukalnė yra
    ___` and `X aukščiausias kalnas vadinasi ___` / `Didžiausias X ežeras yra ___` and
    `X didžiausias ežeras vadinasi ___` — better, but still visibly templated if several land in
    one game. Optional extra rewording in a later pass.

## Commands the delegator must run

```
# 1. Content checks (spec acceptance 1)
npm run validate:questions
for p in data/questions/*.json; do npm run questions:check -- "$p"; done

# 2. Tests (task item 6) and types
npx vitest run
npm run typecheck

# 3. Counts, mix and duplicate audit (spec acceptance 2, B031, B032) — not runnable here
node -e '
const fs=require("fs"),path=require("path");
const dir="data/questions";
const files=fs.readdirSync(dir).filter(f=>f.endsWith(".json")).sort();
const all=new Map(); // prompt -> [ids]
const dupGroups=[], perPack=[];
for(const f of files){
  const p=JSON.parse(fs.readFileSync(path.join(dir,f),"utf8"));
  const q=p.questions, slug=p.pack;
  const t={}; const tf={Tiesa:0,Netiesa:0};
  const seq=q.map(x=>Number(x.id.split("-")[1]));
  const gap=seq.some((n,i)=>i>0&&n!==seq[i-1]+1)||seq[0]!==1;
  for(const x of q){
    t[x.type]=(t[x.type]||0)+1;
    if(x.type==="true_false"&&x.answers[0]==="Tiesa")tf.Tiesa++;
    if(x.type==="true_false"&&x.answers[0]==="Netiesa")tf.Netiesa++;
    const k=(x.prompt||"").trim().toLowerCase();
    if(!all.has(k))all.set(k,[]);
    all.get(k).push(x.id);
  }
  perPack.push({slug,total:q.length,idGap:gap,
    imgClassic:q.filter(x=>x.type==="image").length,
    imgFibbage:q.filter(x=>x.type==="fibbage"&&x.media).length,
    types:t,tf,
    mediaHard:q.filter(x=>x.media&&x.difficulty==="hard").length});
}
console.log(perPack);
for(const [k,ids] of all){
  const packs=new Set(ids.map(i=>i.split("-")[0]));
  if(ids.length>1&&packs.size>1) dupGroups.push([ids,k]);
}
console.log("cross-pack duplicate prompt groups:",dupGroups.length,dupGroups.slice(0,20));
'

# 4. 1280 px thumb audit (Must-fix 1) — expect zero rows after the fix
node -e '
const fs=require("fs");
for(const f of fs.readdirSync("data/questions").filter(x=>x.endsWith(".json"))){
  const p=JSON.parse(fs.readFileSync("data/questions/"+f,"utf8"));
  for(const q of p.questions){
    const u=q.media&&q.media.image;
    if(u&&!/\/thumb\/.+\/1280px-.+$/.test(u)) console.log(q.id,u);
  }
}
'

# 5. Cost report under the D043 cap (spec acceptance 4)
node -e 'const fs=require("fs");let t=0,n=0;for(const l of fs.readFileSync("logs/questions-ai.jsonl","utf8").split(/\n/)){if(!l.trim())continue;n++;try{const c=JSON.parse(l).usage?.cost;if(typeof c==="number")t+=c}catch{}}console.log(n,"calls, cumulative USD",t.toFixed(4))'

# 6. Confirm the working-tree scope and no staged files
git status --short
git diff 2346181 --stat
```

Sample Wikimedia checks for the spot-check list (no files written into the repo):

```
curl -s -o /dev/null -w '%{http_code} %{size_download}\n' 'https://upload.wikimedia.org/wikipedia/commons/thumb/3/37/Autokino.jpg/1280px-Autokino.jpg'
curl -s -o /dev/null -w '%{http_code} %{size_download}\n' 'https://upload.wikimedia.org/wikipedia/commons/thumb/9/9a/Arbol_de_Gernika_d%C3%ADa.jpg/1280px-Arbol_de_Gernika_d%C3%ADa.jpg'
curl -s -A 'KvizerisAuthoringCli/0.1 (review)' 'https://commons.wikimedia.org/w/api.php?action=query&titles=File:Hitchcock,_Alfred_02.jpg&prop=imageinfo&iiprop=url|extmetadata&format=json' | head -c 1200
curl -s -A 'KvizerisAuthoringCli/0.1 (review)' 'https://commons.wikimedia.org/w/api.php?action=query&titles=File:Gr%C5%ABto_parko_logo.svg&prop=imageinfo&iiprop=url&format=json' | head -c 600
```

## Delegator resolution (S22)

- **Must-fix 1 (14 full-size originals) — rejected, no change.** Commons API `imageinfo` sizes for all 14 files: max width 1216 px (AudreyKHepburn.jpg), others 477-1206 px. None is wider than 1280 px, so no 1280 px thumbnail exists; the direct `upload.wikimedia.org` original is the correct URL form per the S22 constraint's exception for originals narrower than 1280 px.
- **Must-fix 2 (`kinas-602` alt) — fixed** in the S22 fix batch: alt now `Merilin Monro`. The same typo in pre-existing `kultura-258` prompt (`Merlina` -> `Merilina`) was fixed too.
- **Nice-to-have quick fixes applied** in the fix batch: `lietuva-608` lake naming (item 2), `kultura-603` genitive choices (item 2), `mokslas-605` `šalmo skydelyje` (item 7), media credit formatting/suffix cleanup (item 6), 11 `IMDb filmų duomenų bazė` -> per-film sources (item 9).
- **Remaining nice-to-haves moved to `docs/backlog.md`:** item 1 -> B098, items 3-4 -> B100, item 5 -> B099, item 6 (`istorija-607` `Attribution`) -> B103, item 7 spot-checks -> B104, item 8 -> B101, item 10 -> B102; remaining item 2 nits (`sportas-603` Tour de France, `geografija-615`) -> B104.
- **Delegator checks run after the fix batch:** all 10 packs valid (`questions:check` + `validate:questions`), `npx vitest run` 287/287, `npm run typecheck` clean, 0 duplicate prompts/pairs, 0 key-order/prefix/blanket/Merlin problems, 116/116 image URLs HTTP 200, cumulative LLM log $1.1029 (S22 batch 111 calls, $0.2122, under the $2.00 cap; no LLM calls in the review/cleanup runs).
