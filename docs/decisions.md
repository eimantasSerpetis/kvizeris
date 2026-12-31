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
| D013 | Images | Images come from the internet, Wikimedia Commons and similar sources. Storage part superseded by D033: images are loaded on demand and not stored. | accepted |
| D014 | Researcher | `researcher` writes notes only, in `docs/research/`. | accepted |
| D015 | Reviewer | `reviewer` inspects and evaluates only, and writes its own review file in `docs/reviews/`. | accepted |
| D016 | Storage format | Questions are plain JSON, one file per pack at `data/questions/<pack>.json`, each with an integer `schemaVersion` and a `categories` map of slug to Lithuanian label. One question object serves every mode: `answers` is always an array (classic scores `answers[0]` and shows `choices`; fibbage accepts any entry as truth). Types `multiple_choice`, `true_false`, `fibbage`, `image`, `audio`; difficulty `easy|medium|hard`; media at `data/media/images|audio/<question-id>.webp|.ogg`; `source` attribution required for images. Validated by ajv-cli against `schemas/question-pack.v1.schema.json` (draft 2020-12) behind `npm run validate:questions` (R2). | accepted |
| D017 | Language | TypeScript and JavaScript for the server, the browser views and the tooling. | accepted |
| D027 | Frameworks and libraries | `node:http` + `ws`, no server framework; Vite, TypeScript and plain CSS with hand-built DOM for both views (Preact was dropped in S03); Vitest for tests. Join by LAN IP printed as text and QR on the TV screen, without relying on `.local`. Room codes from `crypto.randomInt` over an unambiguous 32-character alphabet (A-Z without I and O, digits 2-9), 4 characters; QR SVG encoded in the browser with `qr`. Skeleton packages: `ws`, `qr`; dev: `typescript`, `vite`, `vitest`, `@types/node`, `@types/ws` (R1). | accepted |
| D026 | Workflow check | Slice S00 runs a small task on every agent type before any research. Research starts only if every check passes. | accepted |
| D028 | Coder thinking | `worker` uses thinking level `high`. `medium` was the earlier plan, but `deepseek-v4.1-flash-1214` exposes only `low`, `high`, `max` and `none` through OpenRouter, and pi clamps `medium` up to `high`. Changed by the user in S00. | accepted |
| D018 | Reviewer model | Keep `openrouter/deepseek/deepseek-v4.1-flash-1214` at `high` as reviewer for now. Run the S02 same-task test (one coding task, one seeded-defect review task, each on both models) and switch to `deepseek/deepseek-v4-pro-0813` only if it catches seeded defects flash misses at acceptable cost (R3). | accepted |
| D019 | First playable scope | One classic quiz mode and a fibbage-style mode, room code or QR join, TV game view, phone player view. | accepted |
| D020 | Question types | Multiple choice and true or false first. The fibbage-style mode is part of the first playable version. Image and audio questions come in later slices. | accepted |
| D021 | Players and scoring | At most 15 players in one room. A faster correct answer scores more. | accepted |
| D022 | Seed questions | `question-author` writes the first seed questions in slice S12. The user reviews the Lithuanian text there. | accepted |
| D024 | Delegator start | `.pi/settings.json` starts the main session on `deepseek/deepseek-v4.1-flash-1214` with thinking level `high`. It was `z-ai/glm-5.4` until S00; the user switched it. `start-delegator.cmd` or `start-delegator.sh` starts pi in the project folder with project files trusted. | accepted |
| D029 | Model enforcement | `.pi/settings.json` is the only place subagent models are set. It pins each agent to a model and rejects any model outside `openrouter/deepseek/*`. The reviewer entry changes after research topic R3. Every subagent thinking level there is `high`; the delegator checks the level of each run in S00. | accepted |
| D023 | Session caps | Set in `~/.pi/agent/extensions/subagent/config.json`: 30 spawns per session and one active run. The file applies to every project. | accepted |
| D030 | Project agents | The four project roles (worker, reviewer, researcher, question-author) are defined in `.pi/agents/` and shadow the pi-subagents builtins. Models and thinking levels stay in `.pi/settings.json`. | accepted |
| D031 | Game style | Follow `docs/research/R5-style.md`: the TV owns question, timer, reveal and score while phones are input only; self-hosted Inter (OFL 1.1) with the R5 palette and colour always paired with shape or text; 10-20 s answer window, 5-6 s reveal, 5-8 s scoreboard; use the Lithuanian strings in R5 section 4; CSS-only motion behind `prefers-reduced-motion`; player identity by number, shape and hue (5 x 3 = 15). | accepted |
| D032 | Adding questions after shipping | A dev-time authoring CLI (`scripts/`, run with npm) lets the host add questions to a shipped build: an AI mode sends a Lithuanian generation prompt built from the R2 schema and the R5 style guide to an OpenAI-compatible chat API using a key from a gitignored `.env`, validates the returned pack with ajv, drops duplicate ids, and appends it to `data/questions/`; a manual mode validates a hand-edited file. The game itself never calls the internet (D002). | accepted |
| D036 | Juice | S10 adds a vibrant colour/gradient pass on top of the R5 tokens, canvas 2D particle effects (confetti, spark, floating shapes) capped at 200 particles and off under reduced motion, more Web Audio cues, livelier transitions, a slightly more playful Lithuanian tone with at most one exclamation per screen, and a 10 s ws heartbeat that drops silent sockets. | accepted |
| D034 | Game options | Before starting, the TV lobby lets the host pick the round duration (10/20/30/45 s, default 20), the categories present in the pack (all ticked by default) and the mode (classic or fibbage), sent in `startGame`; the server validates all of it. | accepted |
| D035 | Sounds | All game sounds are synthesized with the Web Audio API (no audio files), played on the TV only, unlocked by the first host click, with a persisted mute toggle. | accepted |
| D033 | Images on demand | No image files are stored in the project. An image question carries the absolute https URL of its image in `media.image` plus `media.alt`; the TV view loads that URL when the question opens and the round timer starts only after the TV reports the image loaded and painted. The server still owns the timer and starts it on that ready signal. Image questions therefore need internet on the host when played, which amends D002 for image questions only. | accepted |
| D037 | Image questions in fibbage | S13 supports `media` on classic `image` questions only: `type: image` questions carry `choices` and play in classic mode, with `endsAt: null` until the TV reports `imageReady`. The pack schema gives `fibbage` no `choices` and no media path in the S09 flow, so fibbage questions with images (including how the lie/vote timer would start) are a later slice. Superseded in part by D042 (fibbage images added in S20). | accepted |

| D038 | Round options | The TV lobby lets the host pick a difficulty (`Visa` mixed default, `Lengva`, `Vidutinė`, `Sunki`) and a question count (`5`/`10`/`15`/`20`, default `10`), sent in `startGame` and validated on the server; the filtered question pool is shuffled per game so the draw is random instead of pack order. | accepted |
| D039 | Recent questions | Each room keeps the ids of its last 20 shown questions in memory; the next game excludes them from the draw and only relaxes the oldest ids when the remaining pool would be too small. | accepted |
| D040 | Co-host | The host can promote one player to co-host from the TV; the co-host's phone shows the lobby controls (mode, duration, difficulty, count, categories) and may send `startGame`/`playAgain`, which the server accepts from a host socket or the co-host's socket. | accepted |
| D041 | Question text on phones | Phones show the question prompt (and for image questions the hint `Žiūrėk į ekraną`); they still never receive image URLs, the image, or correctness before the reveal. Amends D031/R5 "phones are input only". | accepted |
| D042 | Fibbage images | A `fibbage` question may carry `media` (image URL + alt); the TV shows it in lie, vote and reveal, and the lie timer starts on `imageReady`/`questionReady` with the 12 s fallback, like classic. Supersedes the classic-only scope note of D037. | accepted |
| D043 | Generation budget | Every generation slice names a hard USD cap for LLM calls (default $2.00 unless the user raises it), read from the cumulative cost in `logs/questions-ai.jsonl`; the run stops at the cap and reports what remains. | accepted |
| D044 | Fibbage tone | Fibbage questions should be more surprising, funnier and harder to guess, with adult/NSFW humour where it stays tasteful; bluff copy still teases the lie, never the player. The user confirmed the tone before S23 with a tad more NSFW than the first draft; the approved tone block is in `docs/slices/S23-fibbage-tone.md` (sexual innuendo, bodily facts, debauchery and historical smut are in; explicit content, minors, slurs, harassment and illegal acts stay out). | accepted |
| D045 | Fibbage truth bonus with no lies | In a fibbage round where no player submitted a lie, nobody receives the +1000 truth bonus (the truth option stays votable and its votes still show on the reveal). Implemented in S14 (B012). | accepted |
| D046 | UI screenshot automation | Add automated browser tests of the TV and phone views that catch layout breakage (overflow, one-character-per-line wrapping, missing timer bar), driven against the real server with the injected clock and random; the tool and its dependency weight are chosen by the S24 research (R6) before setup. A browser/dev dependency installed on the dev machine only is acceptable; the running game still makes no internet requests. | accepted |
| D047 | Proper names in questions | Titles of works (film, song, album, book, game, painting, sculpture) stay in their original language inside the Lithuanian sentence (e.g. „Titanic“, „Star Wars“, „Mona Lisa“), never translated into Lithuanian. Foreign person and character names keep their traditional Lithuanian form (`Džeimsas Kameronas`, `Haris Poteris`), and foreign place/country names stay Lithuanian (`Vokietija`, `Lenkija`). Lithuanian names stay Lithuanian. Applies to the S27 prompt/docs and the S28-S30 content cleanup (budget-capped at USD 2.00 per D043 where an LLM is used). | accepted |
| D048 | UI pass | The round timer becomes a horizontal bar spanning the screen; user text (names) never wraps one character per line; every TV and phone screen is audited with long text and 15 players at 1080p, 720p and a small phone viewport. | accepted |
| D049 | Lobby sync TV <-> co-host phone | Lobby options (mode, duration, difficulty, question count, category ticks) live on the server as room state; TV and co-host phone both send `setLobbyOptions` and both render from the broadcast `lobbyOptions` frame, so the two views always agree. | accepted |
| D050 | Stop game | The TV and the co-host phone can stop a running game and return the room to the lobby (same room, players kept, lobby options reset to defaults). Implemented in S32. | accepted |
| D051 | Restart server from the TV | The TV lobby has a confirmed `Perkrauti serverį` control for error recovery: the server clears all rooms and hard-restarts by re-executing itself (detached spawn of the same node + script + env, exit after spawn succeeds; failed spawn keeps the process alive). Implemented in S33. | accepted |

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
