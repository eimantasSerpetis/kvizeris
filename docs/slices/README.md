# Slice plan

S00 and S01 produce no application code. Every slice after them ends with something the
user can run and try. The order of S07 to S09 may change after the research in S01.

| Slice | Name | Result for the user |
|---|---|---|
| S00 | Workflow check | The delegator and all subagents work as `docs/process.md` describes |
| S01 | Research and decisions | Approved stack, question format, image approach, reviewer model |
| S02 | Skeleton | The server runs, the TV view opens, a phone joins with a room code |
| S03 | Lobby | Nicknames, player list on the TV, the host starts the game |
| S04 | Game loop | Questions on the TV, answers on phones, speed-based scoring |
| S05 | Results | Final scores on the TV and a play-again button |
| S06 | Fibbage-style mode | A second mode in the same room flow |
| S07 | QR join | A QR code on the TV that opens the phone view |
| S08 | Question packs | Question format, a validation command, a seed set of Lithuanian questions written by `question-author` |
| S09 | Image questions | Questions with images stored in the project |
| Later | Music mode | Audio questions |

The first playable version is S02 to S06 plus S07. It covers one classic quiz mode, a
fibbage-style mode, room code and QR join, a TV game view and a phone player view.

## Rules

- One spec file per slice: `SNN-name.md`.
- A slice is sized for one or two `worker` runs.
- A slice is not started while the previous one has uncommitted, unapproved changes.
- S04 works with a minimal question file written by `worker`. S08 replaces it with the
  designed format, a validation command and questions from `question-author`.
