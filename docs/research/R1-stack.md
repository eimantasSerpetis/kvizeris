# R1: Tech stack

Answer: `node:http` + `ws`, Preact on Vite, Vitest, LAN IP shown as text and QR, room codes from `node:crypto`. Labels: **[E]** direct from the source, **[I]** my interpretation or inference; "unpacked" is the npm registry package size.

## 1. Server and real-time transport
- `socket.io` 4.8.4, MIT, depends on `engine.io` + `ws`; offers rooms, automatic reconnection with exponential back-off, HTTP long-polling fallback [E] (https://socket.io/docs/v4/, https://registry.npmjs.org/socket.io/latest), and it wraps `ws` [E] (https://socket.io/docs/v4/changelog/4.8.3).
- `ws` 8.23.4, MIT, no dependencies of its own, no rooms or reconnect layer [E] (https://registry.npmjs.org/ws/latest).
- Benchmarks split `ws` from Socket.IO only at ~1000+ connections; at small room sizes every option is fast enough [E] (https://sahaj.dev/blog/socketio-benchmark).
- Fastify 5.12.10 and Express 5.3.0 are both MIT [E] (registry); Fastify leads on raw throughput [E] (https://fastify.dev/benchmarks/).
- [I] For 15 players on one Wi-Fi Socket.IO's features are replaceable: one room = one broadcast list, reconnect = rejoin with a player token. Kvizeris needs ~4 routes plus one WS upgrade, so `node:http` + `ws` keeps it to one dependency; take Fastify only if HTTP routes grow past ~10.

## 2. TV and phone views
- Preact 11.3.0, MIT, described as "fast 4kb React-compatible Virtual DOM" [E] (https://registry.npmjs.org/preact/latest); Preact 11 is ESM-only [E] (https://bsky.app/profile/jovidecroock.com/post/3mwqfclju5s2s).
- Third-party builds of one counter: Preact 11.2 ≈5.6 kB, Svelte 5.57 ≈10.2 kB, React 19.3 ≈69 kB gzip; different harnesses, treat as approximate [E] (https://blog.hipro.cc/frontend-dev/blog/2026-12-04/preact-tutorial-preact-11-bundle-5-6-kb-style-px-defaultprops-signals-compat, https://devtrillo.com/writing/why-svelte-2-svelte-is-a-compiler/).
- [I] Learning cost: Preact = React API (JSX, hooks), one model for both views; Svelte adds a compiler and new syntax; plain TypeScript means hand-written DOM diffing for a 15-row scoreboard. Recommendation: Preact, TypeScript, plain CSS, no UI library.

## 3. Build and dev tooling
- Vite 8.4.6, MIT, needs Node `^20.19 || >=22.12`; its dev server binds `localhost` only until `server.host` / `--host` is set [E] (https://registry.npmjs.org/vite/latest, https://vite.dev/config/server-options).
- TypeScript 7.1.2 is npm `latest` [E] (https://registry.npmjs.org/typescript/latest). [I] One `tsconfig.json`, `strict`, `moduleResolution: bundler`; `tsc` builds the server, Vite builds both views into one `dist/`.
- Vitest 5.1.2, MIT, needs Node `^22.12 || ^24 || >=26` [E] (https://registry.npmjs.org/vitest/latest); `node:test` is the zero-dependency alternative [E] (https://nodejs.org/api/test.html). [I] Vitest wins for TypeScript + ESM scoring tests with no extra config.

## 4. How phones reach the host
- [I] Serve on `0.0.0.0`, read the LAN IPv4 from `os.networkInterfaces()` and print it on the TV join screen as `http://<ip>:<port>/` plus the QR. Phones never use `localhost`.
- mDNS `.local`: Android resolves `.local` only since the November 2021 Google Play system update, and VPN or mobile-data connections are excluded [E] (https://source.android.com/docs/core/ota/modular-system/dns-resolver). [I] So `.local` is a convenience at best and breaks on some phones and with adapter changes; the IP is the reliable path, and the TV screen is where it must appear.

## 5. Room codes and QR codes
| Need | Package | Version | License | Size |
|---|---|---|---|---|
| Room code | none (`crypto.randomInt` from `node:crypto`) | built-in | Node | 0 |
| Room code, alt | `nanoid` | 6.0.2 | MIT | 14.7 kB unpacked |
| QR | `qr` | 0.7.3 | MIT OR Apache-2.0 | 549 kB unpacked, zero deps [E] (https://registry.npmjs.org/qr/latest) |
| QR, alt | `qrcode` | 1.5.4 | MIT | 135 kB unpacked [E] (https://registry.npmjs.org/qrcode/latest) |
- [I] 4 characters from a 32-character unambiguous alphabet (A-Z without I and O, digits 2-9) is ~1.05M codes, enough and readable aloud, so `crypto.randomInt` removes a dependency; the QR SVG is generated on the server so the browser bundle pays nothing.

## 6. Exact skeleton package list
- `dependencies`: `ws`, `qr`
- `devDependencies`: `typescript`, `vite`, `vitest`, `@types/node`, `@types/ws`; `preact` when the first view slice lands
- Explicitly not used: `socket.io`, `socket.io-client`, `fastify`, `express`, `react`, `svelte`, `nanoid`

## Recommendation
Use `node:http` + `ws` with no server framework: one dependency, and Socket.IO's rooms and reconnect are easy to rebuild for one 15-player room. Use Preact with Vite and TypeScript (about 5 kB gzip, React API) and Vitest for tests. Join by LAN IP, shown as text and QR on the TV screen; treat `.local` as unreliable. Make room codes with `crypto.randomInt` and the QR SVG with `qr` (MIT/Apache-2.0, zero deps).
