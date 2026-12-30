# S09: Fibbage-style mode

## Goal

A second game mode in the same room flow: the TV shows a prompt with a blank, every phone
types a believable lie, the TV lists all lies anonymously plus the real answer, everyone
votes for what they think is true, and points go to the players who found the truth and to
those whose lie fooled others. Selectable on the TV lobby next to the classic mode.

## Scope

`src/server/game.ts`, `src/server/rooms.ts`, `src/shared/protocol.ts`, `src/web/tv/tv.ts`,
`src/web/phone/phone.ts`, `src/web/style.css`, `tests/`.

## Inputs

- `docs/slices/S04-classic-round.md`, `S05-results.md`, `S07-options-feedback.md` (current
  phases, `startGame` options, `progress` with `answeredIds`, phone reveal split).
- `docs/decisions.md`: D002, D016, D019, D020, D021, D031.
- `docs/research/R5-style.md` section 4 (fibbage copy).
- `data/questions/lt-basics.json` for the two `fibbage` questions and their shape:
  `prompt` contains `___`, `answers` is an array of accepted truths, no `choices`.

## Constraints

- `startGame { mode?, durationMs?, categories? }`: `mode` is `classic` or `fibbage`,
  missing -> `classic`, any other value is dropped like a bad duration. The fibbage question
  set is every question of type `fibbage`, filtered by the chosen categories. No questions
  -> `error { code: 'no_questions' }` and stay in `lobby`.
- TV lobby adds `Žaidimo režimas` with two buttons `Klasika` and `Fibbage` (Klasika by
  default), next to the duration and category settings from S07. Category checkboxes are
  the same for both modes.
- Fibbage phases: `lie` -> `vote` -> `fibreveal` -> `scoreboard` -> next or `finished`.
  `lie` and `vote` each last the chosen `durationMs`; `fibreveal` lasts 8000 ms.
- `lie`: server -> all `lie { index, total, prompt, endsAt }` (phones get `prompt` so the
  blank can be filled). Phone -> server `lie { index, text }`. Server rule: trim, collapse
  inner whitespace, 1-80 characters, reject a text equal (case-insensitive, trimmed) to any
  of the question's `answers` with `error { code: 'lie_is_truth' }`, first submission per
  player stands, other bad frames ignored silently. All participants submitted or timer
  ends -> `vote`. A participant who submitted nothing gets no lie and can still vote.
- `vote`: build options = one truth (`answers[0]`) plus every submitted lie, merged by
  case-insensitive trimmed text; shuffle the option list server-side; server -> all
  `vote { index, total, prompt, options: string[], endsAt }` where options are plain texts
  with no author names. Phone -> server `vote { index, optionId }` (0-based into the
  options). A player cannot vote for the option that holds their own lie; such a `vote`
  frame is ignored silently. First vote per player stands; all participants voted or timer
  ends -> `fibreveal`.
- `fibreveal` (8 s): TV gets `fibreveal { index, prompt, options: [{ text, votes, isTruth,
  authorNickname }], points }` where `points` maps playerId -> points gained this round,
  and `authorNickname` is null for the truth option. Phones get only `{ type: 'fibreveal',
  index, correct, points, truthText }` for that player. Scoring per round: +1000 for a
  player who voted for the truth; +500 to the lie's author for each vote their lie got (if
  two players wrote the same merged lie, both authors get the +500 per vote); truth has no
  author. Points add to `player.score` immediately; `points` carries the delta.
- TV `fibreveal` screen: `Teisingas atsakymas` highlighted in green on the truth option,
  each lie with its author nickname (`... — Jono melas`) and the number of votes; phone
  shows `Surinkai N taškų` or `Teisingai! +N` / `Neteisingai` matching the classic phone
  tone. After `fibreveal` the normal `scoreboard` (6 s) runs, then the next question or
  `finished` with the S05 podium and `Žaisti dar kartą` (which returns to `lobby` with the
  chosen mode reset to `classic`).
- All player strings rendered as text nodes, never innerHTML; nickname and lie length
  caps enforced server-side. Keep `game.ts` pure with an injected clock and injected random.
- Lithuanian strings: `Sugalvok įtikinamą melą`, `Pateikti`, `Tai teisingas atsakymas,
  sugalvok kitą`, `Balsuok už teisingą atsakymą`, `Tai tiesa ar kažkieno melas?`,
  `Teisingas atsakymas`, `Žaidimo režimas`, `Klasika`, `Fibbage`. List any others in the
  result.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build` exit 0.
2. Unit tests on the pure game module: fibbage question selection and category filter;
   lie validation (trim, 80 cap, truth rejected, duplicate merge, first lie stands);
   vote validation (own lie ignored, first vote stands, truth vote gives +1000, each lie
   vote gives the author +500, merged lie pays both authors); option shuffle preserves
   texts; early end when all submitted / all voted.
3. WS integration test: 1 host + 2 players, mode `fibbage`, both write different lies, both
   vote (one for the truth), reach `fibreveal` with the right points, then `scoreboard` and
   `finished`; no phone frame contains the author names or another player's points.
4. Manual: `npm run dev`, pick `Fibbage` on the TV lobby, run the two fibbage questions,
   write lies on the phones, vote on the phones, see the anonymised options and the reveal
   with authors on the TV, finish the game with a podium.

## OUT OF SCOPE

Music, image or audio questions, extra modes, question authoring CLI, persistence.

## RETURN

`AGENTS.md` result format with commands, output and new Lithuanian strings.
