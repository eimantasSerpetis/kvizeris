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
| S06 | Fibbage-style mode | A second mode in the same room flow |
| S07 | Question authoring tool | A dev-time CLI (D032) that adds questions to a shipped build with AI or validates hand-edited packs |
| S08 | Question packs | A seed set of Lithuanian questions written by `question-author`, replacing the S02 placeholder pack |
| S09 | Image questions | Questions with an image URL loaded on demand on the TV; the timer starts once the image has loaded (D033) |
| Later | Music mode | Audio questions |

The first playable version is S02 to S06. It covers one classic quiz mode, a fibbage-style
mode, room code and QR join, a TV game view and a phone player view. S02 already carries
the question schema, the validation command and a placeholder seed pack (D016, D025).

## Rules

- One spec file per slice: `SNN-name.md`.
- A slice is sized for one or two `worker` runs.
- A slice is not started while the previous one has uncommitted, unapproved changes.
- S02 works with a minimal question file written by `worker` in the D016 format. S08
  replaces the questions with ones from `question-author`.
- The specs for the next slice are written by the delegator before it starts; S02 and S03
  already exist.
