# S23 review: fibbage tone refresh (prompt tone block + 480 easy fibbage questions)

Reviewer: `reviewer`. Read-only inspection. **No shell was available**, so nothing below was
executed: no `git`, no `npm`, no `npx`, no `node`, no `curl`. Every claim is anchored to the
line or field I read. The delegator's own check results (`validate:questions`,
`questions:check`, `npx vitest run` 287/287, `npm run typecheck`, the node audit, the cost
report) are taken as reported and are **not** re-claimed here.

Files inspected: `AGENTS.md`, `docs/slices/S23-fibbage-tone.md`, `docs/decisions.md`
(D043, D044, D047), `docs/research/R5-style.md` (section 4), `docs/research/authoring-cli.md`
(grep), `README.md` (grep), `scripts/questions.mjs` (tone block, `buildPrompt`,
`buildImagePrompt`), `schemas/question-pack.v1.schema.json`, `tests/questionsCli.test.ts`
(`buildPrompt` block), `tests/questionsCliImage.test.ts` (`buildImagePrompt` block), and the
easy fibbage block **`<slug>-481`..`<slug>-528` of all ten packs, read in full (480 questions)**.

## Method

1. Read `FIBBAGE_TONE` (`scripts/questions.mjs:257-270`), `FIBBAGE_IMAGE_TONE`
   (`scripts/questions.mjs:272-283`) and both injection sites (`scripts/questions.mjs:325-329`,
   `1325-1328`) and matched them clause by clause against the approved tone block in
   `docs/slices/S23-fibbage-tone.md` and D044.
2. Located the easy fibbage block in every pack with `grep` on `"id": "<slug>-481"` and read
   lines `8889..~9570` of all ten files (all 48 easy fibbage questions per pack, 480 total).
3. Grepped across all packs for `vienintel`, `The Scream|Divine Comedy|…`, `Varhol|Warhol|
   Merilin|Stalon`, `"url":`, two-sentence prompts, and the S23 constants in `tests/`.

## 1. Prompt tone block (task item 1): correct, fibbage-only, no bug

| Approved clause (S23 spec / D044) | `FIBBAGE_TONE` | `FIBBAGE_IMAGE_TONE` |
|---|---|---|
| Surprising, concrete, verifiable fact (odd number, strange custom, counter-intuitive detail, absurd historical footnote) | rule 1 (exact) | rule 1 (exact) |
| Never a dictionary word or obvious next word (no "arklio jauniklis vadinamas ___") | rule 2 (uses the example, capitalised) | rule 1 tail |
| Enough context for a plausible lie, never hand over the answer: no country, person or giveaway clue next to the blank; "no way — really?", not "obviously" | rules 3-4 (exact) | rule 2 (exact) |
| Dry, conversational, a little mischievous; adult/NSFW a notch bolder than mild: sexual innuendo and double entendres, awkward bodily facts, drunken debauchery, bizarre bedroom customs, historical smut; gasp-and-laugh, not cringe | rules 5-6 (exact) | rule 4 (exact) |
| Hard limits: no explicit/pornographic, no minors, no slurs, no harassment or mocking of players or groups, nothing encouraging illegal or dangerous acts, no medical or financial misinformation, no current politics; tease the situation, never a nationality, gender or religion | rules 7-8 (exact, all six limits present) | rule 5 (exact, all six limits present) |
| Truth stays real and checkable; 1-3 short answers in correct Lithuanian case plus natural variant spellings/numbers | rule 9 | rule 6 |
| Exactly one `___`, no choices, one sentence, ~25 words at most, no abbreviations | rule 10 | rule 6 |
| Image fibbage: use the picture for the odd detail, not a signpost; do not ask for the landmark or country the photo obviously shows | (not applicable) | rule 3 (exact) |
| Bluff copy teases the lie, never the player | rule 11 | rule 7 |

- **Application is fibbage-only.** Text prompts: `...(type === 'fibbage' ? [...FIBBAGE_TONE] : [])`
  (`scripts/questions.mjs:327-329`) — a multiple_choice, true_false or classic prompt gets only
  `TONE_RULES`. Image prompts: `const fibbage = mode === 'fibbage'`
  (`scripts/questions.mjs:1282`) and `...(fibbage ? [...FIBBAGE_IMAGE_TONE] : [])`
  (`1326-1328`) — `mode: 'classic'` is untouched. The block heading is
  `Fibbage tone and content rules (D044 / S23):`.
- **No real bug found.** The only wording differences from the spec are stylistic
  ("bad example:" vs "no", "about 25 Lithuanian words" vs "about 25 words"); no limit, no hard
  rule and no clause is missing or weakened. `D044` is `accepted`, and the same tone note is
  present in `docs/research/R5-style.md` section 4.
- **Residual (nice-to-have 10):** no test asserts the block's presence for fibbage or its
  absence for other types; `FIBBAGE_TONE`/`FIBBAGE_IMAGE_TONE` are private consts.

## 2. Content spot-check (task item 2): all 480 read

- **No violation of a D044 hard limit found** in the 480: no explicit or pornographic
  description, nothing sexual involving minors, no slurs, no harassment or mocking of a group
  or player, nothing encouraging illegal or dangerous acts, no medical/financial
  misinformation, no current politics. Nationality is never the butt of a joke (the
  "Vienoje [regiono] valstybėje…" questions deliberately hide the country).
- **No structure problems found** in the block: every prompt has exactly one `___`, no
  choices, one sentence (the only two-sentence hits from the grep are pre-existing questions
  such as `sportas.json:10742` and `kinas.json:716`), 1-3 answers, and a per-item
  `source.text` with no "Šaltinis:" prefix and no blanket IMDb.
- Factual spot-check: all 480 read; factual/date/number claims hold up except the four
  must-fix items below and the items listed under nice-to-have 9. Lithuanian reads naturally
  almost everywhere; D047 forms are used (`Džeimsas Kameronas` kinas-519/528, `Haris Poteris`
  kinas-493, `Stivenas Kingas` kinas-514) and work titles stay in the original language
  (`„Back to the Future“`, `„The Godfather“`, `„Life on the Mississippi“`, `„Pan Tadeusz“`).
  The adult/NSFW register that is present is tasteful: `istorija-527` (Pompeii brothel),
  `kinas-520` (Basic Instinct), `kinas-513` (tortoise mating sounds), `pasaulis-507`
  (phallological museum), `pasaulis-504` (caganer), `pasaulis-486` (Roman laundry urine),
  `menas-491` (Van Gogh's ear to a brothel), `gamta-485` (naked man orchid),
  `mokslas-484`/`mokslas-521` (wombat cube poop, intestinal gas), `sportas-521`
  (gymnasium = naked), `kultura-484` (second-best bed).

## 3. Scope and residuals (task item 3)

- **What S23 changed.** `scripts/questions.mjs` (tone block + two conditional injections) and
  the **48 easy non-image fibbage slots per pack** (`<slug>-481`..`<slug>-528`, difficulty
  `easy`), 480 questions across the 10 packs. The **48 medium + 24 hard fibbage per pack**
  (`529..576`, `577..600`) still carry the older, blander wording; classic/MC/TF and image
  questions were not refreshed (only prompt tinkering where done). This matches the
  delegator's statement.
- **Against the spec constraint "Refresh the existing fibbage set (about 120 per pack) or add
  a sizeable new fibbage batch per pack".** Taken literally, the first branch is **not met**
  (48 of ~120 per pack = 40%), and the second branch (a *new* batch) was not taken at all — the
  48 slots were rewritten in place. Read charitably, 480 rewritten questions is a sizeable
  batch of refreshed fibbage; the review records this as a **partial scope satisfaction**, not
  a defect, and the user should confirm that leaving the medium/hard fibbage in the old tone
  is acceptable (nice-to-have 1).
- **Tone spread.** In the new easy set the dominant register is quirky-trivia, not NSFW: I
  count roughly 15-20 of 480 questions that carry innuendo/bodily/historical-smut content;
  `geografija` and `sportas` have none, and no item matches the "drunken debauchery" example.
  The tone block *permits* rather than *requires* those registers, so this is not a limit
  breach, but D044's "a tad more NSFW than the first draft" is only lightly represented.
  Recommendation: make sure the 10 samples the user sees for acceptance 2 include the NSFW-ish
  items, and decide whether a follow-up slice tops up the register and the medium/hard set.
- **R5/S23 spec state.** `docs/research/R5-style.md` section 4 carries the updated fibbage tone
  note (D044, S23) — satisfied. `docs/decisions.md` records D044 as `accepted`; D047 is
  `accepted`; the S23 spec has no separate "approved" stamp, so D044's accepted line is the
  approval record.

## 4. Residual same-fact repeats and doc staleness (task item 4)

- Cross-pack and in-pack same-fact families are listed in nice-to-have 2-5. The strongest are
  the **Mona Lisa 1911 theft** (`kultura-489`, `menas-481`, `menas-519`), **The Scream**
  (`menas-485`, `menas-492`, `kultura-519`), **Van Gogh's ear** (`menas-491` vs `kultura-522`),
  **Kudirka's death** (`lietuva-505` vs `kultura-494`) and the **flag-colour trio**
  (`lietuva-521`, `istorija-518`, `istorija-531`). The prompt-level dedupe correctly reports 0
  duplicates; these are semantic, so a prompt scan cannot see them.
- Docs: `docs/research/authoring-cli.md` still describes the system prompt without the new
  fibbage block (nice-to-have 11); `README.md` is not yet updated for S23/current features
  (delegator says planned after this review) — nice-to-have 11.

## Acceptance verdicts (S23 spec)

1. **Packs pass `npm run questions:check` and `npm run validate:questions` — satisfied per
   delegator run** (all 10 packs). Reviewer could not re-run; by inspection the refreshed
   block satisfies every rule those commands enforce (key order, single `___`, 1-3 answers,
   non-empty source).
2. **Counts per pack reported; 10 new-tone samples in the result; user approves the tone
   before commit — counts confirmed by inspection; samples and approval are not in the tree.**
   All ten packs contain a continuous `<slug>-481`..`<slug>-528` easy fibbage block (48 each,
   480 total), consistent with the delegator's counts. Whether the result carried 10 samples
   and whether the user has signed off on them is a delegator/user step that cannot be verified
   from the repository; it remains the pre-commit gate.
3. **Cost report under the D043 cap — satisfied per delegator run:** $0.2774 over 99 log
   records for the generation run (77 ok, 22 timeouts with null cost), cumulative
   `logs/questions-ai.jsonl` $1.3803 <= $2.00 cap, no LLM calls in the review runs.
4. **Mix and 60/60 true_false balance untouched — satisfied per delegator audit** (360 MC /
   120 TF 60-60 / 120 fibbage 48-48-24 per pack, image counts unchanged). Not re-run here.

## Must-fix

1. **`kultura-528` prompt misspells Monroe: `Merlina Monro`** (`kultura.json:9541`,
   `"Endžio Varholo paveikslas su Merlina Monro aukcione parduotas už beveik ___ milijonų
   dolerių."`). The Lithuanian form of the name is `Merilin Monro` (as the S22 fix put in the
   `kinas-602` alt, `kinas.json:10573`) or `Merilina Monro` (as the pack's own existing
   question uses, `kultura.json:4896`); `Merlina` is a missing-syllable typo in a proper name
   (D047). Fix: change to `su Merilina Monro` to match the same pack, or standardise both
   `kultura` questions on `Merilin Monro` in the same edit.
2. **`kinas-514` accepts a wrong number as truth** (`kinas.json:9355`): answers are
   `["du šimtai septyniolika", "217", "šimtas septyniolika"]`. `šimtas septyniolika` is 117,
   not 217; a player who types the wrong room number would be credited with the truth. Fix:
   delete the third answer (keep `du šimtai septyniolika` and `217`).
3. **`mokslas-491` prompt overclaims "the only mammal that cannot jump"**
   (`mokslas.json:9035`, `"Dramblys sveria kelias tonas, bet yra vienintelis žinduolis, kuris
   nemoka ___."`). Sloths and manatees/dugongs cannot jump either, so the `vienintelis` claim
   is false even though the answer (`šokinėti`/`šokti`) is right. Fix: drop `vienintelis`
   (e.g. `Dramblys sveria kelias tonas, bet nemoka ___.`); the fact and the answer stay true.
4. **`mokslas-517` prompt overclaims "the only place with no blood vessels"**
   (`mokslas.json:9399`, `"Vienintelė vieta žmogaus kūne, kurioje nėra kraujagyslių, yra ___ —
   todėl ji gauna deguonį tiesiai iš oro."`). Cartilage and the eye lens are avascular too, so
   `Vienintelė vieta` is false. Fix: drop `Vienintelė` (e.g. `Viena vieta žmogaus kūne, kurioje
   nėra kraujagyslių, yra ___ — …`); the answer (`ragena`/`akies ragena`) is correct as is.

## Nice-to-have

1. **Tone register and scope.** Only 48 of ~120 fibbage per pack are refreshed; the 48 medium
   + 24 hard per pack (360 questions) are still in the old tone, and the NSFW register in the
   new set is thin (~15-20 of 480) and absent from `geografija` and `sportas`, with no
   "drunken debauchery" item. Cheap follow-up: either a small top-up batch in the D044
   register, or a short note in the slice/result that the medium/hard fibbage remain on the
   old wording until a later pass. Make the 10 user-facing samples include the NSFW-ish items
   so the "a tad more NSFW" sign-off is informed.
2. **Cross-pack same-fact repeats introduced in the new easy set (semantic, invisible to the
   prompt dedupe).** Retire or re-blank one of each pair when a pack is next touched:
   - Mona Lisa 1911 theft: `kultura-489` (year 1911), `menas-481` (the thief kept it in his
     apartment), `menas-519` (the thief was a former employee).
   - The Scream: `menas-485` (four versions), `menas-492` (2012 auction price), `kultura-519`
     (1994 theft note) — plus pre-existing Scream questions in both packs.
   - Van Gogh's ear: `menas-491` (ear taken to a brothel) and `kultura-522` (cut after the
     quarrel with Gauguin).
   - Vincas Kudirka's death: `lietuva-505` (cause) and `kultura-494` (age), next to
     `lietuva-494` (anthem first printed in `Varpas`).
   - Lithuanian flag colours: `lietuva-521` (red = blood), `istorija-518` (yellow = sun/light),
     `istorija-531` (medium, bottom stripe red).
   - Pre-existing, not S23: `gamta-529` and `lietuva-531` are the same Stelmužė oak fact.
3. **Subject clustering within one pack.** `menas` alone has five new easy Mona Lisa questions
   (`481, 495, 519, 520, 528`), plus `kultura-481` and `kultura-489` across the pack boundary;
   `kinas` has three Titanic items (`509, 528, 529`, plus `istorija-482`); other clusters:
   Eiffel Tower (`geografija-506`, `istorija-506`, `kultura-488`), Colosseum (`istorija-502`,
   `istorija-526`, `menas-507`), Napoleon (`istorija-486`, `istorija-501`, `lietuva-503`,
   `menas-495`). Each fact is different, but two items from the same cluster can land in one
   game. Optional cap of one question per subject per category draw, or diversify on the next
   pass.
4. **"Vienintelė pasaulio valstybė, kurios vėliavoje…" template and a contested claim.**
   `geografija-482` (automatic rifle), `pasaulis-481` (building) and `geografija-504` (dragon)
   share the opening. `pasaulis-481`'s "the only flag with a building" is commonly printed but
   contestable (San Marino's towers in the coat of arms, Afghanistan's former mosque); soften
   `Vienintelė` or pivot the prompt to Angkor Wat.
5. **`pasaulis` is heavily templated.** About 33 of its 48 new easy questions open with
   `Vienoje [regiono] valstybėje…` and hide the country. One at a time it is fine and it does
   obey the "do not name the country" rule, but three in one game reads as a chant. Vary the
   openings (`Vienoje šalyje`, `Žemėje yra valstybė, kurioje…`, name the custom first) in a
   later wording pass.
6. **`pasaulis-513` source typo.** `source.text` spells the Icelandic naming committee
   `Mannananefnd`; the correct name is `Mannanafnanefnd` (`pasaulis.json` easy block). Source
   text is metadata, but it ships in the pack.
7. **`kultura-528` is the only non-image question in any pack with `source.url`**
   (`kultura.json:9548`, `https://www.christies.com`). The schema permits it and no other
   non-image question has one (the rest are the 115 media attributions). A bare homepage is not
   a citable source; drop the field or point it at the specific lot, so the `source` shape stays
   consistent across non-image questions.
8. **Answer-variant and wording nits.** `istorija-484` accepts `garo` although the slot reads
   `varomi ___` (instrumental `garu` or `garvežiais`; `garo lokomotyvais` is already there);
   `geografija-482` accepts genitive `Mozambiko` after `vadinasi ___` (nominative expected);
   `kultura-528` prompt says `už beveik ___ milijonų` (195 takes `milijonus` after `už`);
   `menas-493` `ant Marijos skersinio` is odd Lithuanian for the sash (`perjuostės`);
   `gamta-484` accepts `bananų medis` while the same prompt calls the banana a herbaceous plant
   (not a tree).
9. **Six facts/numbers to verify against the cited sources before commit** (offline review;
   all are within the sources' ballpark but one is likely off): `geografija-492` — "counting
   lakes smaller than 0.5 ha, about 6,000 lakes": the ~6,000 figure is usually the count of
   lakes *larger* than 0.5 ha, so counting smaller ones should be higher; `kultura-512` —
   "more than 900" moai (the EISP inventory is often quoted as 887; check the actual number
   behind the answer 900); `menas-517` — "about 400 paintings" by Čiurlionis (the museum total
   may include sketches; often ~300 paintings); `mokslas-520` — 400,000 laughs in a lifetime
   (pop-literature figure, the source admits it); `mokslas-523` — Earth's core "about six
   thousand degrees" (usually ~5,700 °C ≈ 6,000 K); `menas-498` — accepting `dviejų su puse`
   for a 2.30-gulden price.
10. **No test pins the S23 tone block.** `tests/questionsCli.test.ts:176-235` and
    `tests/questionsCliImage.test.ts:531-560` check the prompt shape but not the fibbage
    block. Cheap fix: in the existing `buildPrompt` test add `expect(system).toContain('Fibbage
    tone and content rules (D044 / S23)')` for `type: 'fibbage'` and `.not.toContain(...)` for
    the default call; in the `buildImagePrompt` test add the same pair for `mode: 'fibbage'`
    and `mode: 'classic'`. This keeps the block fibbage-only if the prompt is edited later.
11. **Doc staleness.** `docs/research/authoring-cli.md:114-122` still lists what the system
    prompt carries (schema, ids/prompts, R5 tone, D047 proper names) without the new D044/S23
    fibbage block; one sentence there (`--type fibbage` and `--mode fibbage` append
    `FIBBAGE_TONE`/`FIBBAGE_IMAGE_TONE`) keeps the CLI reference accurate. `README.md` is not
    yet updated for S23/current features (delegator: planned after this review) — note it in
    the handoff.

## Commands the delegator must run

Most were already run and reported; these cover the must-fixes, the unverified checks and the
review-only items.

```
# 1. Re-run after the must-fix edits
npm run validate:questions
for p in data/questions/*.json; do npm run questions:check -- "$p"; done
npx vitest run
npm run typecheck

# 2. Confirm the must-fix edits landed
grep -n '"Merlina Monro"\|šimtas septyniolika\|vienintelis žinduolis\|Vienintelė vieta žmogaus' data/questions/*.json
# expect: no hits

# 3. Confirm no other non-image question carries source.url, and no "Šaltinis:" / blanket IMDb
node -e '
const fs=require("fs");
for(const f of fs.readdirSync("data/questions").filter(x=>x.endsWith(".json"))){
  const p=JSON.parse(fs.readFileSync("data/questions/"+f,"utf8"));
  for(const q of p.questions){
    if(q.source&&q.source.url&&!q.media) console.log("non-image source.url:",q.id,q.source.url);
  }
}
'

# 4. Counts / mix / duplicate audit (already passed per delegator; re-run to confirm scope note)
node -e '
const fs=require("fs"),path=require("path");
for(const f of fs.readdirSync("data/questions").filter(x=>x.endsWith(".json")).sort()){
  const p=JSON.parse(fs.readFileSync(path.join("data/questions",f),"utf8"));
  const q=p.questions, fib=q.filter(x=>x.type==="fibbage"&&!x.media);
  const by={easy:0,medium:0,hard:0}; fib.forEach(x=>by[x.difficulty]++);
  console.log(p.pack, q.length, "fibbage", by);
}
'

# 5. Cost report under the D043 cap (already reported $0.2774 run / $1.3803 cumulative)
node -e 'const fs=require("fs");let t=0,n=0;for(const l of fs.readFileSync("logs/questions-ai.jsonl","utf8").split(/\n/)){if(!l.trim())continue;n++;try{const c=JSON.parse(l).usage?.cost;if(typeof c==="number")t+=c}catch{}}console.log(n,"calls, cumulative USD",t.toFixed(4))'

# 6. Working-tree scope and staged state (reviewer ran no git commands)
git status --short
git diff --stat
```

## Delegator resolution

- **Must-fix 1 (`kultura-528`)** — fixed: prompt now `su Merilina Monro aukcione parduotas už beveik ___ milijonus dolerių`; bare `source.url` removed.
- **Must-fix 2 (`kinas-514`)** — fixed: wrong `šimtas septyniolika` removed from answers (kept `du šimtai septyniolika`, `217`).
- **Must-fix 3 (`mokslas-491`)** — fixed: overclaim dropped, prompt now `Dramblys sveria kelias tonas, bet nemoka ___.`
- **Must-fix 4 (`mokslas-517`)** — fixed: `Vienintelė vieta` -> `Viena vieta`.
- **Quick nits fixed in the same batch:** `pasaulis-513` source `Mannanafnanefnd`; `istorija-484` removed wrong-case `garo`; `geografija-482` removed genitive `Mozambiko`; `gamta-484` removed `bananų medis`; `pasaulis-481` softened contested `Vienintelė`; `geografija-492` lake-count prompt corrected to lakes larger than 0.5 ha; `kultura-512` `daugiau nei 900` -> `apie 900`; `menas-498` removed `dviejų su puse`.
- **Nice-to-have 10** — done: test assertions for the fibbage tone block in `tests/questionsCli.test.ts` and `tests/questionsCliImage.test.ts` (suite 288 tests).
- **Nice-to-have 11** — done: `docs/research/authoring-cli.md` sentence; `README.md` updated for S23/current features.
- **Remaining nice-to-haves moved to `docs/backlog.md`:** item 1 (medium/hard old tone + thin NSFW spread) -> B105; item 2 (semantic same-fact repeats) -> B106; items 3-5/4 (subject clusters, templates) -> B107; remaining item 8/9 nits and verifications -> B108.
- **Delegator final checks after the fix batch:** `npm run validate:questions` all 10 valid; `questions:check` x10 passed (611/617); `npx vitest run` 288/288; `npm run typecheck` clean; 0 duplicate prompts / duplicate (prompt, answers) pairs; 0 non-image `source.url`; canonical key order; cumulative LLM log $1.3803 (S23 generation run $0.2774, under the $2.00 cap; no LLM calls in reviews).
