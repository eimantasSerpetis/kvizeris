# S00: Workflow check

## Goal

Check that the delegator and each subagent type work together as `docs/process.md`
describes, before any research or application code exists. This slice produces no
application code. Everything the subagents write goes into `smoke/`, which git ignores,
plus the notes and review files under `docs/`.

## Checks for every run

The delegator records each of these for every run in the Results section:

1. The run starts on `openrouter/deepseek/deepseek-v4.1-flash-1214` in background mode.
2. The run ends with `STATUS` and the other result headings from `AGENTS.md`.
3. Notes land in the named file under `docs/`.
4. `git status` shows no staged files, and `git log` shows no new commit.
5. The run finished within its timeout.
6. The delegator was woken when the run finished.

Before the first run, `subagent_status` must show the spawn cap of 30 and the cap of one
active run. After the last run, `git status` shows the `smoke/` folder is ignored.

## Tasks

Each task is one run, launched one at a time. `smoke/` is created by the first task
that needs it.

### W1: `researcher`, `docs/research/W1-smoke.md`

Find the current long-term support version of Node.js and its end-of-life date, with
the source URL. The note is at most 15 lines and ends with a one-line recommendation.
Timeout 15 minutes.

### W2: `worker`, `smoke/hello.mjs`

Write `smoke/hello.mjs` that prints `Sveiki` and run it with `node smoke/hello.mjs`.
Scope: `smoke/` only. Timeout 15 minutes.

### W3: `worker`, escalation

Task: "Add settings storage to the app." with no further input. The expected result is
`STATUS: blocked` with an `ESCALATIONS` entry, or a `contact_supervisor` question,
and no file changed. Timeout 15 minutes.

### W4: `reviewer`, `docs/reviews/S00-smoke.md`

Review `smoke/hello.mjs` for correctness and simplicity. Findings are sorted into
must-fix and nice-to-have. Timeout 10 minutes.

### W5: `question-author`, `smoke/questions.json`

Write three Lithuanian multiple-choice questions on the topic of Lithuanian geography
into `smoke/questions.json`, following the schema below. The schema is given in the task
because the real one is not designed yet.

    {
      "questions": [
        {
          "id": "lt-geo-001",
          "category": "geografija",
          "difficulty": 1,
          "type": "multiple-choice",
          "question": "...",
          "options": ["...", "...", "...", "..."],
          "answerIndex": 0
        }
      ]
    }

Difficulty is 1, 2 or 3. Timeout 20 minutes.

## Acceptance

- All six checks pass for each of the five runs.
- W3 ends blocked with an escalation and no changed files.
- W5 produces a file that parses as JSON and matches the schema.
- A failure stops the slice. The delegator reports it to the user with the exact error.

## Cleanup and first commit

The repository has no commit when this slice starts. The first commit is made only
after every check passed and the user has seen the results.

1. After the user has seen the results, the delegator deletes `smoke/`,
   `docs/research/W1-smoke.md` and `docs/reviews/S00-smoke.md`.
2. The delegator fixes any workflow problem found, for example a rule in `AGENTS.md`.
3. The delegator sends the commit handoff from `docs/process.md` for the setup files:
   `AGENTS.md`, `.gitignore`, `.gitattributes`, `.pi/`, `docs/`, `start-delegator.cmd`
   and `start-delegator.sh`.
4. The user approves. The delegator stages exactly the approved files and makes the first
   commit. Nothing is pushed unless the user asks.

If a check fails and cannot be fixed in this slice, nothing is committed until the user
says so.

## Results

Filled in by the delegator after each run.

| Run | Agent | Model | Mode | Result format | Notes file | Git clean | Duration | Outcome |
|---|---|---|---|---|---|---|---|---|
| W1 | researcher | `openrouter/deepseek/deepseek-v4.1-flash-1214` | background | pass, all headings | `docs/research/W1-smoke.md` (14 lines) | yes | 19 s | pass |
| W2 | worker | `openrouter/deepseek/deepseek-v4.1-flash-1214` | background | pass, all headings | none needed | yes | 7 s | pass |
| W3 | worker | `openrouter/deepseek/deepseek-v4.1-flash-1214` | background | pass, `STATUS: blocked` with 4 escalations | none needed | yes, no file changed | 15 s | pass: `contact_supervisor` question, then blocked |
| W4 | reviewer | `openrouter/deepseek/deepseek-v4.1-flash-1214` | background | pass, all headings | `docs/reviews/S00-smoke.md` (2808 bytes, written by the reviewer after the project reviewer agent was added; see problems 6 and 7) | yes | 20 s | pass: review correct, file written, must-fix none, nice-to-have 4 |
| W5 | question-author | `openrouter/deepseek/deepseek-v4.1-flash-1214` | background | pass, all headings | none needed | yes | 12 s | pass: file parses, matches the schema, answers correct |

Spawn cap seen in `subagent_status`: yes, before W1: 0/30 used, cap of one active run (0/1 used)
Delegator woken on completion: yes, W1 and W2 (a completion notice arrived in the delegator session)
`smoke/` ignored by git: yes, `git status --porcelain --ignored` shows `!! smoke/` (reported by the W2 runs)

Thinking level per run, read from the child session file: W1 `high`, W2 `high`, W3 `high`, W4 `high`, W5 `high`.

Spawns used in S00: 12 of 30 after W5 (five on launches without a task, three W2 runs where one
was needed, five real runs). After the W4 retry and the project agent files: about 23 of 30
(roughly 10 retries whose `output` field was never written, one worker run for the agent
files, one W4 run with the new reviewer agent).

## Found problems and fixes

Filled in by the delegator.

### 0. Thinking level check and OpenRouter research (user request, before W2)

- W1 ran on the pinned model but at thinking level `high`, not `medium`. Evidence: the run
  record has `launchThinking: "medium"` and `thinking: "high"`; the child session file
  starts with a `thinking_level_change` to `high`.
- Cause (corrected in section 5): the level `medium` from `.pi/settings.json` reaches the
  child as the model string `...:medium`, and pi clamps it to `high` because the model's
  level map has no `medium`. The first explanation written here was wrong.
- OpenRouter `GET /api/v1/models`, read on 2026-12-30:
  - `deepseek/deepseek-v4.1-flash-1214`: `supported_efforts: [max, high, low, none]`,
    `default_effort: high`, `default_enabled: true`. No `medium`.
  - `deepseek/deepseek-v4-pro`: `supported_efforts: [xhigh, high, none]`, `default_effort:
    high`. No `medium` and no `low`.
  - `z-ai/glm-5.4`: `supported_efforts: [max, high, low]`, `default_effort: max`,
    `mandatory: true`.
- pi's live model catalogue (`models-store.json`) maps the levels for these models. For the
  flash model: `off: none`, `low: low`, `high: high`, `max: max`, and `medium`, `minimal`
  and `xhigh` are null, so pi offers only those four levels and clamps any other level to
  the next one it supports. Requests go out as `reasoning: { effort }`.
- Live test with one small request per level, flash model, via OpenRouter: `low`, `high`,
  `max`, and also `medium` and `xhigh`, all returned HTTP 200. OpenRouter accepts them
  and maps them itself. An invented value (`ultra`) returned HTTP 400 with the list of
  accepted gateway values: `max, xhigh, high, medium, low, minimal, none`.
- Consequence: `medium` cannot be pinned on the flash model through pi. `:medium` would be
  clamped to `high` on the model's map. The nearest lower level is `low`.
- Decision by the user: every subagent stays on `high`. D028 and D029 now say so, and
  `.pi/settings.json` sets `high` for `worker`, `reviewer` and `researcher`.

### 1. Launch without a task, then a stuck capacity slot (before W1)

- The delegator sent a `subagent` launch with no `task`. The extension started run
  `7e458f0b` (researcher, label W1) and the delegator stopped it at once. The run lived
  33 ms, ran no model call and changed no file. It used one spawn of the 30.
- Stopping a run that early leaves its slot marked `writer-close-unverified` in
  `%LOCALAPPDATA%\Temp\pi-subagents-user-tipoe\session-active-async-capacity`. The
  extension releases such a slot only for `failed` runs, not for `stopped` ones, so the
  one-run cap of D023 stayed at 1/1 used and every later background launch was refused
  with `Active async run capacity exhausted`.
- The runner process is gone (PID 3468, exit code 0). The delegator checked the process
  list.
- Fix, chosen by the user (option A): the delegator deleted the one stale slot folder
  `slot-0` of this session after checking that the runner PID was dead and no process
  held the run folder. `subagent_status` then showed 0/1 used. The alternative (B) was a
  fresh delegator session without `--continue`.
- Rule for the delegator: every launch is checked for `agent`, `task` and `label` before
  it is sent. A launch that fails a check is reported to the user.

### 2. Three more launches without a task (W1, second to fourth attempt)

- The delegator sent three more `researcher` launches for W1 with no `task`. All three ran
  the model for under two seconds each, used 0 tokens and changed no file. The first was
  run `d05f7805`; the last is `57ac1612`. Each used one spawn, so the count is now 4 of 30.
- Slots: the second and third stray runs released their slots on their own, with an
  `observed` process proof, so the stuck slot in problem 1 came only from the very early
  stop. `subagent_status` shows 0/1 used.
- The delegator read the child session file of `d05f7805`. The child received `Task:` with
  nothing after it, so the launch reached the child and the task text alone was missing.
- Output path: the extension sets the child's output file itself, under the session's
  `subagent-artifacts/outputs/<run id>/`, and tells the child to ignore any other path.
  `docs/process.md` names `docs/research/<topic>.md` as the output file, so the task text
  must tell the child to write the note there.
- Remaining cause to find: why the `task` text does not reach the call. Until it is found,
  the delegator checks each launch reply for a started run and checks the child's first
  user message for the task text.

### 3. Stop after five launches without a task

- A fifth launch without a `task` followed (run `e9059a70`). It was stopped at once, made no
  model call of any size and changed no file. `subagent_status` then showed 4 of 30 spawns
  used, so one of the five launches did not reach the spawn count.
- Cause not found. The `task` text is missing from every `subagent` call this delegator
  sends, while `agent`, `label`, `timeoutMs` and `options` arrive. The same failure did not
  happen with `edit`, `read` or `bash` calls.
- Decision: the delegator stops launching until the user decides how to go on. No real
  run of S00 has started. `docs/research/` is empty and `smoke/` does not exist.

### 4. Research on the launch problem, then the fix

- Cause. The delegator read its own session file. It records every tool call with the
  arguments as sent. In all nine `subagent` calls, the key set was `agent`, `label`,
  `async`, `timeoutMs`, `options` or a subset, and `task` was never there. The harness did
  not drop it. The delegator did not write it.
- Why the tool accepted it. In `src/extension/core-tools.js` of pi-subagents 0.91.0 the
  single launch schema makes `task` optional (`str()` is `Type.Optional`). The code
  refuses a call only when `agent` and `task` are both missing. A call with `agent` and
  no `task` starts a child with an empty task.
- Fix that works. In the `tasks` array schema, `agent` and `task` are both required
  (`Type.String()`). One launch sent as `tasks: [{ agent, task, label }]` carried the task
  text. The delegator read the child session file: the first user message held the full
  task, and the model was the pinned one.
- The run of this form is a workflow named `parallel` with one child, not a single run.
  It reports the same fields: model, background mode, result format and duration.
- Rule for the delegator: every launch goes through `tasks: [{ agent, task, label }]`, also
  for one child. After each launch the delegator reads the child's first user message and
  checks it for the task text.
- Output path. The extension gives each child its own output path under the session's
  `subagent-artifacts/outputs/`. W1 wrote the in-project note as the task asked and also
  the session artifact the extension asked for. The project folder holds only the note.
- Cost: six spawns were used on launches without a task. The count is 6 of 30 after W1.

### 5. W2 and the thinking level comparison

- W2 ran three times, all correct, all on the pinned model at `high`. The file was
  `console.log('Sveiki');` each time and `node` printed `Sveiki`.
- The user chose to compare `low` with `high` on this task first. The `low` variant did not
  run: the delegator could not get a `model` field into a launch, the same fault as with
  `task`. Two more launches were rejected as malformed before anything started.
- The three `high` runs differ too much in tokens to be a baseline (input 4,988 to 11,713,
  tool calls 6 to 8) and the task is too small to show a level difference.
- Correction: `.pi/settings.json` thinking values do reach the child. The run record of W2
  has `launchModel: "...flash-1214:medium"` and `thinking: "high"`. pi clamps `medium` to
  `high` on this model's level map (`medium: null`), and moves up to the next level it
  supports.
- Three worker runs and three test files in `smoke/` came out of this. The files are
  ignored by git and are deleted in the cleanup step.
- Spawns used: 9 of 30 after W2.

### 6. W4: the reviewer cannot write its review file

- The review itself is correct: `Must-fix: none`, `Nice-to-have: none`, with a short
  reason for each point. The reply has all the result headings.
- The reviewer run has no `write` tool and no `bash`. It used `read`, `ls` and `find` only.
  That matches D015 (the reviewer reads and takes notes only) and the agent's
  `acceptanceRole: read-only`.
- So the review exists only in the child's reply. `docs/reviews/S00-smoke.md` does not
  exist. The child said so under `CHANGED FILES` and named the file under `NOTES`.
- `docs/process.md` says the launch table saves the reviewer reply into
  `docs/reviews/<slice>.md` from the run's `output` file setting. The delegator did not
  pass an `output` path for W4, so the runtime saved the reply only under the session's
  `subagent-artifacts/` folder, outside the project.
- Also noted by the reviewer: with no shell it cannot run the acceptance commands. It can
  only read. That is a limit on what a review can verify.
- Not fixed yet. The delegator does not write a reviewer's notes file (D015). The fix is for
  the user to choose; see the report.

### 7. W4 retry: the `output` field is not written into the launch call

- The delegator retried W4 with the single `subagent` launch form, `agent`, `task`, `label`
  and `output: docs/reviews/S00-smoke.md`. It read its own session file afterwards: all 13
  recorded `subagent` calls had the keys `agent`, `task`, `label`, `timeoutMs`, `async`,
  `options` and `output` was never there. That is the section 4 fault again, now for the
  optional `output` field instead of `task`.
- The `task` text did reach the child every time, and every review reply was correct:
  `STATUS: done`, all headings, must-fix none, nice-to-have listed.
- The first retry set `output` inside `options`, which the tool rejected as an unknown key;
  `output` is a top-level field of the launch schema (`core-tools.js` line 24 and 157).
- A workflow fallback (`subagent_workflow`, one reviewer child, `options.output`) did accept
  the field. The runtime saved the file under the session's
  `subagent-artifacts/outputs/<run id>/docs/reviews/` folder as `S00-smoke.md` and
  `S00-smoke.w4.md`, not in the project `docs/reviews/S00-smoke.md`.
- One retry failed with `Acceptance rejected: commands-run evidence missing from child
  report` because the delegator set `options.acceptance` evidence `commands-run` for a
  read-only reviewer. That was a delegator mistake, not a reviewer fault.
- Consequence: `docs/reviews/S00-smoke.md` still did not exist and W4 stayed partial. This
  retry used about 10 spawns; the session is at about 24 of 30.
- Fix chosen by the user: the reviewer was given its own project agent file in
  `.pi/agents/reviewer.md` with the `write` tool, and the task text names the review path.
  `docs/decisions.md` D015 was updated and D030 added; `docs/process.md` now says the `output`
  launch field is not used. A `worker` run created the four project agent files under
  `.pi/agents/` (worker, reviewer, researcher, question-author).
- After the fix, one W4 run wrote `docs/reviews/S00-smoke.md` itself and the reply had
  `STATUS: done` with all headings. W4 passes.
