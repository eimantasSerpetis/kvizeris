# S01: Research and decisions

## Goal

Answer the five open questions below with sourced notes, so the user can decide the
frameworks and libraries, the question format, the image approach, the reviewer
model and the game style before any application code exists. The language is already
decided: TypeScript and JavaScript everywhere.

## Game constraints the research must respect

- Local network only. One host PC serves the TV view and the phones. No internet at run time.
- Players use phone browsers. The game view runs in a desktop browser on a TV or a PC on HDMI.
- Up to 15 players in one room, joined by room code or QR code.
- A faster correct answer scores more than a slower one.
- The server is authoritative for game state, timing and scoring.
- The first playable version has a classic quiz mode and a fibbage-style mode. More
  modes will be added later, including music.
- Small hobby project: prefer few dependencies and simple tooling over large frameworks.
- TypeScript and JavaScript for the server, the browser views and the tooling.

## Tasks

Each task is one `researcher` run.

### R1: Tech stack, `docs/research/R1-stack.md`

- Server and real-time transport: compare Socket.IO against raw WebSocket (`ws`), and
  Fastify, Express or no framework. Give a recommendation.
- TV and phone views: compare plain TypeScript, Preact or React, and Svelte. Give a
  recommendation with the bundle size and the learning cost.
- Build and dev tooling: Vite or similar, TypeScript config, a test runner.
- How phones reach the host by name or IP on a local network, and how the host shows that
  address. mDNS names such as `.local` as an option.
- Packages for room codes and QR codes, with their license and size.
- A short list of the exact packages the skeleton needs.

### R2: Question storage, `docs/research/R2-question-format.md`

- A JSON schema for questions: id, category, difficulty, type, Lithuanian question text,
  answer data, optional image or audio reference, source attribution.
- Question types to cover: multiple choice, true or false, fibbage-style, image, audio.
- How categories and difficulty levels are stored and named, in a way that lets new modes
  and packs be added later.
- File layout: one file per category or per pack, and where images and audio live.
- A validation approach for the files, usable as a command in a slice acceptance check.
- How to keep the schema versioned if it changes later.

### R3: Coder and reviewer model, `docs/research/R3-models.md`

- What is published about `deepseek-v4.1-flash` and `deepseek-v4-pro` on coding and review
  tasks, from OpenRouter and DeepSeek documentation, release notes or public benchmarks.
  Price and context window for each.
- A recommendation for the reviewer model, given that the coder is `deepseek-v4.1-flash`.
- A small same-task test the delegator can run once the skeleton exists: one coding task
  and one review task, each run on both models, with what to compare.

### R4: Image sourcing, `docs/research/R4-images.md`

- How to search and download images from Wikimedia Commons with its API, including license
  and author attribution fields.
- Other sources that work the same way.
- How to store images in the project: folder layout, file naming, resizing and format.
- A simple download and resize command or script for Node.

### R5: Game style and presentation, `docs/research/R5-style.md`

- Reference party quiz games (Kahoot, Jackbox Fibbage or similar): how the TV view and the
  phone view divide attention, and how the round flow is paced.
- Visual identity: a small colour palette and one or two fonts that bundle offline and cover
  Lithuanian diacritics (ą, č, ę, ė, į, š, ų, ū, ž). Large TV type sizes and contrast that
  read from across a room. No webfonts from the internet.
- The screens to plan for: join screen with room code and QR, nickname entry, question
  screen with timer and answer buttons, answer reveal, scoreboard between rounds, final
  podium, and the phone's matching states.
- Tone and copy: short Lithuanian wording for buttons and states, how questions should read
  aloud, and how the fibbage-style mode should sound (fake answers, bluffing).
- Feedback and polish: which motion and sound cues make answers and scores read clearly,
  and whether they can be done with CSS or need audio files.
- Player identity: avatars or colours that tell up to 15 players apart on the TV.
- The note should read as a short style guide that later UI slices can follow, ending with
  a recommendation in at most five lines.

## Acceptance

- Five notes exist in `docs/research/`, each with sources.
- Each note ends with a recommendation in at most five lines.
- R2 shows how one question file can serve both the classic mode and the fibbage-style mode.
- `docs/decisions.md` has one `proposed` entry for each of D016 to D018, and one for the
  game style (D031).
