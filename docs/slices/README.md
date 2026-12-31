# Slice plan

S00 and S01 produce no application code. Every slice after them ends with something the
user can run and try. The order of S07 to S09 may change after the research in S01.

| Slice | Name | Result for the user |
|---|---|---|
| S00 | Workflow check | The delegator and all subagents work as `docs/process.md` describes |
| S01 | Research and decisions | Approved stack, question format, image approach, reviewer model |
| S02 | Skeleton | The server runs on the LAN, the TV starter page shows a room code and QR, the question schema validates a seed pack |
| S03 | Lobby | Nicknames, player list on the TV, join by room code or QR link, reconnect, 15-player cap |
| S04 | Classic round loop | Questions on the TV, answers on phones, speed-based scoring |
| S05 | Scoreboard and podium | Scoreboard between rounds, final podium and play again in the same room |
| S06 | Look and polish | R5 palette, bundled Inter, bigger QR, fullscreen toggle, transitions |
| S07 | Game options and feedback | Duration and category selection, TV player bubbles, phone timer/nickname/own result |
| S08 | Sound and timer warning | Web Audio cues with a mute toggle, colour-changing pulsing timer ring |
| S09 | Fibbage-style mode | A second mode in the same room flow |
| S10 | Juice | Vibrant colour, particle effects, more sound cues, livelier motion, playful copy, ws heartbeat |
| S11 | Question authoring tool | `npm run questions:ai` / `questions:check`: AI-written packs appended to `data/questions/`, cross-field validation |
| S12 | Question packs | 10 categories x 600 Lithuanian questions (3600 multiple_choice, 1200 true_false, 1200 fibbage) via the S11 CLI + `question-author` review |
| S13 | Image questions | Image URL loaded on demand on the TV; the timer starts once the image has loaded (D033) |
| S14 | Backlog fixes (game, server, tests) | B002, B004-B012, B016-B018, B037, B038, B040, B041 cleared |
| S15 | Backlog fixes (UI polish, CLI nits, data) | B013-B015, B019-B030, B039 cleared |
| S16 | Round options | Random question draw, difficulty selector and question-count selector in the lobby |
| S17 | Recent-questions memory | Last 20 questions of a room are not shown in the next game |
| S18 | Co-host on the phone | Host promotes a player; that phone gets the lobby controls and can start games |
| S19 | Question text on phones | Phones show the prompt; image questions show a "look at the screen" hint |
| S20 | Fibbage image questions | Fibbage questions can carry an image; the lie timer starts on imageReady |
| S21 | Image question generator | `npm run questions:image` builds validated Commons image questions with a budget cap |
| S22 | Image question content | ~80 classic image questions + ~30 fibbage image questions, reviewed, budget-capped; B031-B036 cleared |
| S23 | Fibbage tone refresh | Funnier, trickier, mildly adult fibbage questions (after a few play sessions; user approves the tone) |
| S24 | UI test automation research | R6: how to screenshot-test the TV and phone views, which tool and what it costs |
| S25 | UI test automation setup | The browser test harness and the first layout guards for the TV and phone views |
| S26 | UI pass | Timer as a full-width bar, no vertical per-character name wrapping, full overflow audit of every TV and phone screen |
| S27 | Proper names rule | Generation prompt and docs: works and foreign names stay in their original language inside Lithuanian text |
| S28 | Proper names content cleanup | Existing questions with translated film, song or foreign names fixed, budget-capped and reviewed |
| Later | Music mode / audio questions | Skipped for now |

The first playable version is S02 to S09 (skeleton through fibbage). S02 already carries
the question schema, the validation command and a placeholder seed pack (D016, D025).
D022's seed questions now land in S12; the authoring CLI (D032) is S11, image questions (D033) S13, and S10 adds the juice pass plus a ws heartbeat.

Priority after S18: S24 (research) -> S25 (setup) -> S26 (UI pass) -> S19 (phone
question text) -> S20-S23 (fibbage images, image generator, image content, fibbage tone)
-> S27 (proper names rule) -> S28 (proper names cleanup). S27/S28 depend on D047 being
accepted by the user.

## Rules

- One spec file per slice: `SNN-name.md`.
- A slice is sized for one or two `worker` runs.
- A slice is not started while the previous one has uncommitted, unapproved changes.
- S02 works with a minimal question file written by `worker` in the D016 format. S08
  replaces the questions with ones from `question-author`.
- The specs for the next slice are written by the delegator before it starts; S02 and S03
  already exist.
