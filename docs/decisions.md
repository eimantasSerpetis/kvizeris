# Decisions

Status is `accepted`, `proposed` or `open`. The user changes a status to `accepted`.

| ID | Topic | Decision | Status |
|---|---|---|---|
| D001 | Name | The project is called Kvizeris and lives in `Software projects/kvizeris`. | accepted |
| D002 | Network | The game runs on one local Wi-Fi. The host PC serves the TV view and the phones. No internet at run time. | accepted |
| D003 | Players | No accounts. Players pick a nickname when they join. | accepted |
| D004 | Language | Code, comments and docs are English. UI strings and questions are Lithuanian. | accepted |
| D005 | First version | Start barebones. Every major slice ends in a playable version. | accepted |
| D006 | Security | Usual web input handling everywhere. Extra care for the parts that must be right: server authority, nickname sanitising, room codes. | accepted |
| D007 | Delegator | The main session is the delegator. Its duties and limits are in `AGENTS.md`. It writes notes and specs, never application code. | accepted |
| D008 | Subagent models | `researcher`, `worker`, `reviewer` and `question-author` run on `deepseek-v4.1-flash-1214` through OpenRouter. | accepted |
| D025 | Seed questions for development | The first playable version runs on a minimal question file written by `worker`. `question-author` replaces it in S08. | accepted |
| D009 | One at a time | One subagent runs at a time. | accepted |
| D010 | Run limits | 30 spawns per session, then stop and ask the user. 60 minute timeout per research, code or question run, 30 minutes per review. Background run mode. | accepted |
| D011 | Git | The user approves every commit and push. Subagents never run git commands that change the repository. | accepted |
| D012 | Small fixes | Small fixes are batched before a `worker` run. See `docs/process.md`. | accepted |
| D013 | Images | Images come from the internet, Wikimedia Commons and similar sources, and are downloaded into the project so the game works offline. | accepted |
| D014 | Researcher | `researcher` writes notes only, in `docs/research/`. | accepted |
| D015 | Reviewer | `reviewer` inspects and evaluates only, and writes its own review file in `docs/reviews/`. | accepted |
| D016 | Storage format | Research topic R2. JSON is the starting point. | open |
| D017 | Language | TypeScript and JavaScript for the server, the browser views and the tooling. | accepted |
| D027 | Frameworks and libraries | Research topic R1: transport, server framework, view library, tooling. | open |
| D026 | Workflow check | Slice S00 runs a small task on every agent type before any research. Research starts only if every check passes. | accepted |
| D028 | Coder thinking | `worker` uses thinking level `high`. `medium` was the earlier plan, but `deepseek-v4.1-flash-1214` exposes only `low`, `high`, `max` and `none` through OpenRouter, and pi clamps `medium` up to `high`. Changed by the user in S00. | accepted |
| D018 | Reviewer model | Research topic R3: `deepseek-v4.1-flash` against `deepseek-v4-pro`. | open |
| D019 | First playable scope | One classic quiz mode and a fibbage-style mode, room code or QR join, TV game view, phone player view. | accepted |
| D020 | Question types | Multiple choice and true or false first. The fibbage-style mode is part of the first playable version. Image and audio questions come in later slices. | accepted |
| D021 | Players and scoring | At most 15 players in one room. A faster correct answer scores more. | accepted |
| D022 | Seed questions | `question-author` writes the first seed questions in slice S08. The user reviews the Lithuanian text there. | accepted |
| D024 | Delegator start | `.pi/settings.json` starts the main session on `deepseek/deepseek-v4.1-flash-1214` with thinking level `high`. It was `z-ai/glm-5.4` until S00; the user switched it. `start-delegator.cmd` or `start-delegator.sh` starts pi in the project folder with project files trusted. | accepted |
| D029 | Model enforcement | `.pi/settings.json` is the only place subagent models are set. It pins each agent to a model and rejects any model outside `openrouter/deepseek/*`. The reviewer entry changes after research topic R3. Every subagent thinking level there is `high`; the delegator checks the level of each run in S00. | accepted |
| D023 | Session caps | Set in `~/.pi/agent/extensions/subagent/config.json`: 30 spawns per session and one active run. The file applies to every project. | accepted |
| D030 | Project agents | The four project roles (worker, reviewer, researcher, question-author) are defined in `.pi/agents/` and shadow the pi-subagents builtins. Models and thinking levels stay in `.pi/settings.json`. | accepted |

## Notes

### Model enforcement

`.pi/settings.json` holds every subagent model in two places. `subagents.agentOverrides.<agent>.model`
pins one agent, and `subagents.modelScope` rejects any launch that resolves to a model
outside its allow-list, including per-run overrides. After research topic R3, the reviewer
entry is changed there and nothing else. Run `/subagents-models` in a session to see the
models that are actually loaded.

### D023
The project settings can pin models and limit tools. The spawn cap and the cap on
simultaneous runs are read from `~/.pi/agent/extensions/subagent/config.json`, which
applies to every project. The same file turns on `activeRunsPrompt`, which lists running
background runs in the delegator's prompt so a launched run is not launched twice.
