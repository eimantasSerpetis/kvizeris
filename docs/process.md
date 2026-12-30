# Working process

`AGENTS.md` holds the short rules every agent reads. This file holds the full process
for the delegator.

## Slices

Work is split into slices. Each slice ends with something the user can run and try,
except S00 and S01. Each slice has a spec in `docs/slices/` with:

- Goal, one paragraph
- Scope: files and folders that may change
- Inputs: research and decisions it depends on
- Acceptance: commands to run and behaviour to check by hand

A slice is sized so that `worker` finishes it in one or two runs. If a spec grows past
that, the delegator splits it before launching.

## Pipeline for one slice

1. **Research**, if the slice depends on unknown facts. One `researcher` run per topic.
   The delegator writes a summary and a `proposed` decision in `docs/decisions.md`.
2. **Spec.** The delegator writes `docs/slices/SNN-name.md`.
3. **Code.** One `worker` run with the spec as input. The worker runs the acceptance
   commands itself and reports them in `CHECKS RUN`.
4. **Check.** The delegator runs the acceptance commands itself. A failed check goes to
   the fix batch below, not to a new slice.
5. **Review.** One `reviewer` run. It reads the diff against the spec and writes
   `docs/reviews/SNN-name.md`. Findings are sorted into must-fix and nice-to-have.
6. **Fix batch.** Must-fix findings and failed checks go to `worker` in one run. If the
   batch is small, the delegator may hold it until the next slice to save spawns.
7. **Sign-off.** The delegator sends the user the handoff below and waits.
8. **Commit.** The user says what to commit. The delegator stages and commits exactly
   the files the user named. Pushes only on request.

The first commit of the repository is the end of S00 and contains only the setup files.
Before that, every setup file stays uncommitted.

## Small fixes

Small fixes and nice-to-have review findings go to `docs/backlog.md` instead of a new
run. They are sent to `worker` in one batch when any of these is true:

- five or more items are waiting
- an item blocks the next slice
- the user asks for a batch

## Commit handoff

Before every commit the user receives:

    SLICE: SNN-name
    RESULT: what the user can now do
    CHANGED FILES: added | modified | deleted, one line each with what changed
    CHECKS: commands run and their result
    REVIEW: must-fix findings and how each was resolved, open nice-to-have items
    KNOWN ISSUES: anything broken, missing or untested
    NOT INCLUDED: backlog items and out-of-scope changes made in this slice
    PROPOSED COMMIT: files to stage and the commit message

## Launch settings

The delegator launches one subagent at a time and waits for its completion before
launching the next. Default is background mode.

| Agent | `timeoutMs` | Output file | Notes |
|---|---|---|---|
| `researcher` | 3600000 | `docs/research/<topic>.md` | Absolute path |
| `worker` | 3600000 | none | `acceptance: { level: "checked", evidence: ["changed-files", "commands-run", "no-staged-files"] }` |
| `reviewer` | 1800000 | `docs/reviews/<slice>.md` | The reviewer writes the file itself into the path named in the task |
| `question-author` | 3600000 | none | Its pack file is the output |

- The `output` launch field is not used. The task text names the note or review path and the
  subagent writes the file itself.
- Spawn cap: 30 per session. When the cap is reached, the delegator stops and asks the user.
- Hard stop after 3 failed runs on the same task. The delegator then reviews the task
  and asks the user.
- Model pins and the model allow-list are in `.pi/settings.json`.
- Each launch is named with a short `label`.

## Cost rules

- Specs are precise. The cheap model works best with a narrow task and explicit acceptance.
- Subagents get only the files they need in `INPUTS`.
- Review output is a file, not inline text.
- The delegator reads the result and the notes, not the child transcript, unless a run failed.
