# S14: Backlog fixes (game, server, tests)

## Goal

Clear the open backlog items that touch game logic, the server, the protocol and the test
suite, so later feature slices start from a clean base. No new features.

## Scope

`src/server/game.ts`, `src/server/rooms.ts`, `src/server/app.ts`, `src/server/questions.ts`,
`src/server/socketHub.ts`, `src/shared/protocol.ts`, `src/web/tv/tv.ts` (only where a
backlog item names it), `src/web/phone/phone.ts` (only B007), `src/web/style.css` (only
B018), `tests/`.

## Inputs

- `docs/backlog.md` items: B002, B004, B005, B006, B007, B008, B009, B010, B011, B012,
  B016, B017, B018, B037, B038, B040, B041.
- `docs/decisions.md` D016, D031, D033, D036; `docs/reviews/S05-results.md`,
  `S10-juice.md`, `S11-authoring.md`, `S13-image-questions.md` for the details behind each
  item.

## Constraints

- Fix each item as described in `docs/backlog.md`; keep each change small and local.
- B002: the runtime pack loader (`src/server/questions.ts`) enforces the same cross-field
  rules the CLI validator enforces (category is a key of `categories`, id unique in the
  pack, `answers[0]` in `choices` for choice types, `fibbage` has `___` and no `choices`,
  `image` has `media.image` + `source`), skipping malformed questions instead of crashing
  the server at boot and logging one warning per skipped question.
- B004: the `scoreboard` frame carries `endsAt`; the TV computes the remaining time on
  reconnect instead of restarting the 6 s countdown.
- B005: `progress.total` counts participants only, never spectators.
- B012: a fibbage round in which nobody submitted a lie must not pay the +1000 truth bonus;
  pick one rule (no lie -> no truth points for anyone) and note it.
- B016: export the heartbeat intervals on `KvizerisServerOptions` so a test drives them with
  a 100 ms/50 ms pair and a raw `ws` client that never pongs; assert the socket is dropped.
- B037: forward `imageReadyTimeoutMs` from `KvizerisServerOptions` to `RoomRegistry` and add
  a WS case with `imageReady { index, failed: true }` and one for the fallback.
- B038: move `PhoneQuestionMessage` into `src/shared/protocol.ts` and type the phone's
  question frame with it.
- B041: validate the optional boolean `imageReady.failed` in the frame handler; keep the
  timer behaviour (the timer starts either way).
- B018: delete the redundant `.answer-button.chosen.is-pressed` rule.
- B040: on an image question the TV plays `roundStart()` on `questionReady`, not when the
  screen opens.
- B011: if `Taškai` stays, add it to the string list in `docs/research/R5-style.md`
  (a docs-only edit is allowed in this slice); otherwise reuse an R5 term.
- No dependency changes; no protocol change beyond what the items name; keep `game.ts`
  pure with the injected clock and random.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build` exit 0.
2. Each named backlog item is fixed and covered by a test (or, for B011/B017, named in the
   result as docs-only/comment-only).
3. A boot test with a malformed pack question shows the loader keeps serving the valid
   questions.
4. The heartbeat test runs in under 2 s and leaves no open handles.

## OUT OF SCOPE

New features (difficulty, question count, recent-question memory, co-host, phone prompt,
fibbage images), content changes, CLI changes (S15), S10-S13 skill polish.

## RETURN

`AGENTS.md` result format with the list of fixed B-ids and any choice made in B002/B012.
