# Backlog

Small fixes and nice-to-have findings that wait for a batch. Format:
`- [ ] id | slice or source | what | why it is small`

Sent to `worker` in one batch when five or more items wait, when an item blocks the next
slice, or when the user asks. Move an item to "Done" with the slice that fixed it.

## Open

- [ ] B002 | S02 review | question schema does not enforce cross-field rules: `category` is a key of the pack's `categories`, `id` unique in a pack, `answers[0]` one of `choices` for choice types; enforce in the pack loader/validator once it exists | the schema can only do so much, cheap loader check

## Done

- [x] B001 | S03 | `/api/info` `lanUrl` now picks the RFC1918 default-route address and skips `169.254.*` (`src/server/lan.ts`)
