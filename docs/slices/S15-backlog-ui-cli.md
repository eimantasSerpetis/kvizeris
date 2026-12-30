# S15: Backlog fixes (UI polish, CLI nits, data)

## Goal

Clear the open backlog items that are CSS/UI polish and authoring-CLI/documentation nits,
plus the one image-URL cleanup, so the authoring tool and the TV/phone views are tidy
before the next features.

## Scope

`src/web/style.css`, `src/web/tv/tv.ts`, `src/web/phone/phone.ts`, `scripts/questions.mjs`,
`scripts/questions.d.mts`, `package.json` (only if a new script is named), `tests/`,
`docs/research/authoring-cli.md`, `docs/research/R5-style.md` (string list only),
`data/questions/geografija.json` (only B039).

## Inputs

- `docs/backlog.md` items: B013, B014, B015, B019, B020, B021, B022, B023, B024, B025, B026,
  B027, B028, B029, B030, B039.
- `docs/reviews/S10-juice.md`, `docs/reviews/S11-authoring.md` for the details behind each.

## Constraints

- CLI (B020-B030): follow the suggestions in `docs/reviews/S11-authoring.md` nice-to-have
  list: cross-field messages win over raw ajv messages, fix the prompt wording (B021) and
  keep the `Tiesa`/`Netiesa` rule either enforced in the validator or clearly documented,
  add the missing default-config/object-reply tests (B022), `kept 0` prints nothing-written
  (B023), request timeout 120 s (B024), `--count` cap 50 and `--type`/`--difficulty` enum
  checks (B025), atomic write via `.tmp` + rename (B026), doc notes (B027, B030), `check
  --help` exits 0 (B028), `deriveLabel` multi-word or documented `--label` (B029).
- UI polish (B013, B014, B015, B019): 15-player vote layout without overflow (cap the text
  and check), the S06 nits, tile badge contrast >= 7:1, `.fib-option.is-truth` votes contrast
  >= 7:1. Keep the R5 tokens and the reduced-motion guard.
- B039: `geografija-602` uses the 1280 px Commons thumb URL; re-check it returns 200.
- No dependency changes, no new feature behaviour, no protocol changes.

## Acceptance

1. `npm run typecheck`, `npm test`, `npm run build` exit 0.
2. `npm run validate:questions` and `npm run questions:check -- data/questions/geografija.json`
   exit 0.
3. Every named backlog item fixed and covered by a test where it is code; the CLI tests
   cover the new B020-B030 behaviour with the existing fake fetch (no real API call).
4. Contrast arithmetic for B015/B019 stated in the result (`>= 7:1`).

## OUT OF SCOPE

Game logic (S14), content-wide data items B031-B036 (they land with the content slices
S22/S23), new features.

## RETURN

`AGENTS.md` result format with the list of fixed B-ids.
