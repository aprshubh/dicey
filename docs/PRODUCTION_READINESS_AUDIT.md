# Dicey production-readiness audit

**7 December 2026 · Release recommendation: hold.** Resolve session revocation and room consistency first. Establish staging capacity and finish release checks on browsers and signed mobile builds.

## Scope and architecture

Backend and Vite web share the local Dicey repository at `a99932d`. Mobile was checked from `aprshubh/dicey-mobile` at `4d23a7f`, matching the OneDrive copy's reflog. The local mobile copy lacked Git metadata, router files, TypeScript configuration and imported game modules. The complete remote checkout was tested separately.

The backend uses Express, MongoDB for accounts and history, and Redis for sessions, live rooms, deadlines, presence and an outbox. Redis Lua compares room revisions and updates room state and indexes. Pub/Sub drives the native WebSocket gateway. The server owns online game rules and rolls with `crypto.randomInt`. Room service methods check membership and ownership, and moderation routes read the user's current role from MongoDB. Web uses HttpOnly cookies and native uses SecureStore. The checked-in production configuration uses Nginx and Compose on a single Oracle VM. The live VM, real traffic and store releases were outside the verification scope.

## Prioritized findings

The table distinguishes code evidence from measured outcomes. Paths are relative to each repository. The race findings are static code findings.

| Priority | Finding and source | Root cause and impact | Proposed fix |
| --- | --- | --- | --- |
| P0 High | Stale realtime tickets can affect a current connection. `server/src/modules/realtime/ticket.routes.ts`, `websocket.auth.ts`, `websocket.server.ts`, `server/src/modules/auth/auth.service.ts` | Upgrade accepts a consumed ticket's stored identity and auth version without checking current session status, then replaces the existing peer. Ordinary logout blacklists the access token and closes existing sockets. Outstanding tickets have no binding to the blacklist entry. Directed account fanout can start after upgrade. | Bind the ticket to its issuing session and validate revocation before upgrade or replacement. Check that simultaneous upgrades preserve the newest valid connection. |
| P0 High | Concurrent login can violate single-device enforcement. `server/src/modules/auth/auth.service.ts`, `auth.model.ts`, `utils/redis-token.util.ts` | Login increments a loaded Mongo document, saves it, then separately revokes Redis sessions and installs a refresh token. Concurrent logins can read the same version and interleave revocation and installation. A Mongo read followed by a cache fill can also race status invalidation. | Use an atomic, monotonic session generation and fence Redis installation, cache fills and realtime revocation with it. Test with two API instances. |
| P1 High | Room membership and outgoing fanout can diverge. `server/src/modules/rooms/room.service.ts`, `room.store.ts`, `server/src/modules/realtime/websocket.handlers.ts`, `websocket.server.ts` | Room state commits before a separate Pub/Sub removal. Fanout trusts process-local room sets. A missed removal can leave delivery eligibility stale. Subscription enters the fanout set before the final membership check and can overlap an unsubscribe. | Fence outgoing eligibility by membership revision, reconcile after subscriber outages and serialize subscription transitions on each connection. |
| P1 High | A game can lose its server-side turn deadline. `server/src/modules/rooms/room.service.ts` (`processExpiredTurn`, `sweepExpiredTurns`), `room.worker.ts` | Any room-read failure takes the deadline-removal path. Some cleanup and retry writes do not compare the expected revision or score, so a racing update can lose its new deadline. The worker handles up to 20 candidates serially per 1.5-second tick. | Distinguish absence from dependency errors. Make deadline cleanup and retry conditional on observed state. Measure overdue age and test recovery while racing rolls, moves and rematches. |
| P1 High | Single-host failure domain and incomplete recovery evidence. `docker-compose.yml`, `scripts/backup-mongodb.sh`, `DEPLOYMENT.md`, `.github/workflows/cd.yml` | App, MongoDB and Redis share a VM. The supplied backup is MongoDB-only and off-VM copying is optional. Redis AOF is local. The documented restore simultaneously decompresses the input and asks `mongorestore` to expect gzip. | Agree on recovery objectives and redundancy. Feed compressed archives directly to `mongorestore --archive --gzip` and verify restoration in isolation. Decide which active games and pending results must survive. |
| P1 Medium | Redis and client reconnect pressure can amplify an outage. `server/src/modules/realtime/websocket.peer.ts`, `websocket.server.ts`, `server/src/config/redis.ts`, `client/src/api/realtime.ts`, mobile `src/shared/network/realtime.ts` | Control pings branch before the app message limiter and trigger Redis expiry work. Peer handlers have no in-flight budget. Redis reconnects without an explicit offline command queue bound. Both clients use deterministic retry delays. The edge caps concurrent connections at 30 per observed IP and ticket issuance is 30 per IP per minute. | Bound queues and message concurrency, coalesce presence renewals and jitter reconnects. Measure shared-NAT behavior and reconnect waves in staging. |
| P1 Medium | Presence can flicker or disappear after reconnect. `server/src/modules/realtime/websocket.handlers.ts` (`room:unsubscribe`, `removePeer`) | The remove, cardinality check and delete are separate Redis commands. New presence can arrive after the zero-count observation and be deleted by the old socket. TTL expiry itself sends no offline event. | Make the final-connection transition atomic and version notifications. Reconcile expired presence with what clients display. |
| P1 Medium | History growth and outage recovery need measurement. `server/src/modules/matches/match-history.service.ts`, `match-history.model.ts`, `match.routes.ts`, `server/src/modules/rooms/room.store.ts` | Player/date and winner indexes exist. History uses unrestricted offset pagination and an exact count on every read. Outbox retry reads the full set and processes writes serially on each replica. Pending records expire after 30 days. | Capture Mongo execution plans at representative size, adopt cursor pagination where warranted, and batch or claim outbox work. Alert on backlog size and age. |
| P1 Medium | Readiness can stay green while realtime fanout is down. `server/src/shared/routes/health.routes.ts`, `server/src/modules/realtime/websocket.server.ts`, `.github/workflows/cd.yml` | HTTP readiness checks the main Mongo and Redis connections. Realtime uses a separate Pub/Sub connection. Deployment probes HTTP health and readiness. | Include subscriber state and a synthetic subscribed broadcast in staging checks. Monitor worker and outbox lag. |
| P2 Medium | Redis partitioning needs an explicit design. `server/src/modules/rooms/room.store.ts`, `server/src/config/redis.ts` | The room CAS script writes per-room keys and global indexes in one call. Keys do not share a Redis Cluster hash tag. The current client and atomicity model assume a single Redis primary. | Keep the atomicity contract when adding availability. If sharding is required, design room ownership and index partitioning before switching to Redis Cluster. |
| P2 Medium | Initial Vite chunk exceeds the build's warning threshold. `client/src/App.tsx`, `client/vite.config.ts` | Production output puts 550.85 kB of minified JavaScript in the initial chunk, 175.04 kB gzip. Route splitting is already present. | Profile the home route on a mid-range phone, identify the initial chunk's expensive imports and set a compressed JS budget. |
| P2 Medium | Mobile web online roll timing fails its release smoke test. Mobile `scripts/smoke-web.cjs:246`, `src/features/game/table/TableView.tsx:383`, `src/features/game/motion.ts:4` | Two browser runs failed the assertion that pawn actions become available within 500 ms of the announced dice value. The shared table can wait up to the remaining portion of an 860 ms dice animation before enabling controls, while the accessible dice label updates with the result. The implementation and the assertion were introduced in the same commit. | Confirm the intended timing between server confirmation, dice announcement and move availability. Implement a single timing contract for visual, keyboard and screen-reader interactions and assert it in the browser smoke test. |
| P2 Low | Native board texture lifetime needs device verification. Mobile `src/features/game/board/useBoardTexture.ts` | The size-bounded cache inserts a texture during render and retains it later in an effect. Cache pressure can see the new image as unreferenced before that effect. This was identified in code. | Stress rotation, theme changes and repeated board navigation on low-memory devices. If reproduced, acquire ownership before eviction can dispose of the texture. |

## Changes and automated coverage

- **High dependency advisories.** Updated Mongoose 9.11.4 to 9.13.2 and the web lint toolchain's cross-spawn 7.1.0 to 7.1.2 in `server/package-lock.json` and `client/package-lock.json`. Both high-severity audit checks pass with one low-severity minimatch dev-tool advisory each. The advisory findings establish affected package versions. [Mongoose filter](https://github.com/advisories/GHSA-25v4-hrwm-qj9f), [Mongoose projection](https://github.com/advisories/GHSA-xfcm-rmv3-crmq), [cross-spawn](https://github.com/advisories/GHSA-w3gc-668g-rf8f).
- **Medium deployment defects.** Updated all Nginx templates and the local config to permit same-origin microphone access and omit ticket query strings from realtime access logs. Added optional TURN settings to Compose and CD so host settings reach the backend. The CD workflow preserves an existing VM-specific Nginx config. Validate and apply the analogous policy there during an approved rollout. [Microphone directive](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Permissions-Policy/microphone).
- **Low WebSocket validation defect.** Reject invalid JSON and non-object payloads with a protocol error. Added regression assertions for those values, revoked heartbeats and denied non-member subscriptions in `server/test/voice.realtime.unit.test.ts`. The default backend test command now runs realtime unit tests.
- **Low mobile retention defect.** In mobile `src/shared/network/realtime.ts`, bounded the round map to ten rooms and evicted the associated chat with stale round metadata. Previously the app-wide connection retained metadata for every visited room until disconnect. Device heap verification remains pending.
- **Medium integration test gap.** Connected `server/test/room.e2e.test.ts` to MongoDB and asserted actual winner persistence, chat archival, outbox cleanup and conflict types. The previous room test passed after logging a buffered Mongo write timeout.
- **Recovery runbook.** Corrected the compressed input in `DEPLOYMENT.md`. Restoration still needs a test against an isolated database.

## Verification

| Check | Result |
| --- | --- |
| Backend | Lint, typecheck, build, unit/engine tests, all 27 API integration scenarios, and expanded room integration passed against isolated MongoDB 8 and Redis 8. |
| Web | Lint, typecheck, all 23 tests, Vite production build and SEO prerender passed. |
| Mobile | The complete checkout passed lint, typecheck, all 41 tests and both Expo Android and web exports before and after the cache fix. Browser smoke passed cold routes, offline play and saved-game checks, then failed the online roll timing assertion twice. Signed releases and device profiling remain pending. |
| Deployment | Backend and frontend Dockerfiles built locally. Compose config and all three Nginx configurations passed validation. The TLS syntax check used a throwaway certificate. Production and its data were outside the verification environment. |
| Dependencies | Backend and web high-severity audits passed after the targeted updates. Mobile reported three moderate advisories through Expo/minimatch and no high advisory. The recommended force-fix would downgrade Expo, so an SDK-compatible fix should be reviewed. |

The automated suites cover ticket single use, existing socket termination, refresh rotation, peer authorization, CAS conflicts, timeouts, forfeits, blockade and bonus-roll rules, both Snakes & Ladders entry rules and 2v2. Missing release evidence includes a two-instance failover scenario, rematch under contention, long-run memory behavior and real-device voice handoff.

Source checks found keyboard handlers on web pieces, labeled dice and pawn controls, reduced-motion branches, and native modal accessibility. Keyboard-only play, screen readers, dynamic type, contrast and touch-target checks remain release tasks.

## Concurrent-user load profiles

`scripts/load-realtime.mjs` uses one account per virtual user. Each account reads its own room, requests a ticket, subscribes, receives a snapshot, and sends application heartbeats through a shared steady-state interval. The script checks session completion, HTTP failures and iteration count, and reports subscription and heartbeat latency. It covers authenticated room reads and realtime transport. Gameplay writes, TURN media, mobile rendering, database failover and reconnect storms need separate scenarios. [k6 WebSocket API](https://grafana.com/docs/k6/latest/javascript-api/k6-ws/connect/), [k6 per-user iterations](https://grafana.com/docs/k6/latest/using-k6/scenarios/executors/per-vu-iterations/).

1. Run an isolated local backend with `NODE_ENV=test`, MongoDB database `dicey_load_test` and dedicated loopback Redis database 13. Use the same configuration for the backend and the seeder. Allow an hour of access-token lifetime on this test stack for the longest profile.
2. From `server/`, set the environment variables `USERS` and `FIXTURES`, then run `node --env-file=.env --import tsx test/seed-load-fixtures.ts`. Use a new fixture path outside the repository. The seeder writes short-lived credentials for synthetic users grouped into private rooms. Protect the fixture file as credential material.
3. Run k6 from the repo root. `BASE_URL` defaults to `http://127.0.0.1:10000`. Set `WS_ORIGIN` when the server's allowed client origin differs from `http://localhost:5173`. Use a separately provisioned synthetic fixture file for HTTPS staging. Pass its authorized host with `-e DICEY_LOAD_CONFIRM=staging.example.com` and set `BASE_URL` to match. The script rejects the production hostname.

```sh
k6 run -e USERS=100  -e FIXTURES=/tmp/dicey-load-100.json  scripts/load-realtime.mjs
k6 run -e USERS=500  -e FIXTURES=/tmp/dicey-load-500.json  scripts/load-realtime.mjs
k6 run -e USERS=1000 -e FIXTURES=/tmp/dicey-load-1000.json scripts/load-realtime.mjs
```

The default ramp targets under 30 ticket requests per source IP per minute. Estimated run windows are 5, 20 and 38 minutes. Nginx's 30-connection per-IP cap still applies, so gateway-inclusive capacity runs need an approved staging network and representative gateway configuration. Collect 429s, 5xx responses, disconnects, Redis command latency, Mongo pool wait, deadline lag, CPU and RSS alongside k6 results.

| Profile | Observed result |
| --- | --- |
| 1 user | Local smoke passed all four checks. |
| 100 users | The first attempt opened 54 sockets and ended at the duration limit with zero full iterations. A retry after the Expo builds finished passed a 25-second shared hold. It completed all 100 sessions and all 400 checks, with zero failed HTTP requests out of 200. Local p95 was 12.04 ms for subscription acknowledgement and 11 ms for application heartbeat. The target was the loopback backend, with isolated MongoDB 8 and Redis 8 and no Nginx gateway. |
| 500 and 1,000 users | Both configurations passed `k6 inspect` with synthetic fixtures. No traffic was generated for these profiles. |

The local results cover synthetic waiting rooms on this machine. Stage the same workload through the gateway before using it for a capacity decision.

## Release checklist

- [ ] Approve session fencing, membership reconciliation, and deadline consistency changes. Verify them on two backend replicas with dependency failure and recovery.
- [ ] Run all concurrency profiles through the staging gateway with agreed latency and error budgets. Include realistic NAT behavior, active games, reconnect waves and a memory soak.
- [ ] Verify history query plans and database pool wait. Monitor overdue turns, outbox age, Redis memory, socket counts, subscriber health and failed logins.
- [ ] Validate TLS, microphone consent, TURN-relayed calls, WebSocket access logs and transactional email in staging.
- [ ] Rehearse off-host restore and image rollback in isolation. Record recovery time and data-loss windows.
- [ ] Verify signed Android and iOS releases on real devices, including background/foreground, network handoff, invite links, audio and low-memory behavior.
- [ ] Run keyboard-only and screen-reader checks, contrast, large text, touch targets and reduced-motion verification on the core game and account flows.
- [ ] Obtain release approval before production deployment.
