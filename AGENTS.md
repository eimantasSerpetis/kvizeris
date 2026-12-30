# Kvizeris: agent working rules

Kvizeris is a local-network party quiz game. Players join a room with a QR code or a room
code from their phones; the main game view runs in a browser on a TV or a PC on HDMI.
UI text and questions are Lithuanian. Code, comments and docs are English.
The game must work without internet access at run time.

## Roles

- **Delegator**: the main session (`deepseek-v4.1-flash-1214`). It plans, splits work into slices, writes specs
  and notes, and launches one subagent at a time. It never writes application code and never
  commits or pushes without the user's explicit approval for that specific change.
- **Subagents** (DeepSeek): `researcher`, `worker`, `reviewer`, `question-author`.
  Each gets one scoped task and runs in the background.
- **User**: final say on every commit, push and decision recorded in `docs/decisions.md`.

## Hard rules for every subagent

1. Never run `git commit`, `push`, `tag`, `stash`, `reset`, `checkout`, `branch` or `add`.
   Leave all changes in the working tree for the delegator to list.
2. Stay inside the `SCOPE` of your task. Do not edit files outside it.
3. Do not add dependencies or install global tools unless the task says so.
4. Never create or edit files under `.pi/`, `AGENTS.md` or `docs/decisions.md`.
5. No nested subagents.
6. Only `worker` and `question-author` may write inside the folders named in their task.
   `researcher` and `reviewer` write notes only.
7. Never start more than the smallest correct change. No scaffolding for future needs.

## Product rules the code must follow

- The server is authoritative: scoring, timing, correct answers and game state live on the
  server, never on the phones.
- All player input (nicknames, answers) is validated on the server and rendered as text.
- The game makes no requests to the internet at run time.
- Lithuanian appears only in UI strings and question data.

## Ambiguities

- **Big** means guessing wrong is expensive: data model, dependencies, architecture, room or
  game flow, anything the user will see that is hard to change later. Put it in
  `ESCALATIONS` with the options and a recommendation, then stop that part of the work.
  `worker` may also use `contact_supervisor` with `need_decision`.
- **Small** means cheap to reverse and local. Decide, then list the choice in `ASSUMPTIONS`.

## Task and result format

The delegator sends each task with these headings:

    AGENT / SLICE / GOAL / INPUTS / SCOPE / CONSTRAINTS / ACCEPTANCE / OUT OF SCOPE / RETURN

The subagent replies with exactly these headings and nothing after them:

    STATUS: done | partial | blocked
    SUMMARY: at most 5 lines
    CHANGED FILES: path and one line per file, or "none"
    CHECKS RUN: command and result for each, or "none"
    ASSUMPTIONS: small choices made without asking, or "none"
    ESCALATIONS: big ambiguities with options and a recommendation, or "none"
    NOTES: path of any notes written, or "none"

`STATUS: done` requires every `ACCEPTANCE` check to pass. Otherwise use `partial` or
`blocked` and say why.

## Documents

| Path | Purpose |
|---|---|
| `docs/process.md` | Full workflow: slices, pipeline, batching, commit handoff, limits |
| `docs/slices/SNN-name.md` | Spec for one slice: goal, scope, files, acceptance |
| `docs/research/topic.md` | Research notes |
| `docs/reviews/SNN-name.md` | Review findings |
| `docs/decisions.md` | Decisions, each with status `open`, `proposed` or `accepted` |
| `docs/backlog.md` | Small fixes waiting to be batched |
