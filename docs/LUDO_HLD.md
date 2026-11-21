# Dicey Ludo — High-Level Design

**Status:** V1 design, aligned to the current repository  
**Last updated:** 2026-11-16

## 1. Purpose

Dicey is a browser-based, turn-based Ludo game for 2–4 authenticated players. A host creates an invite room, friends join with its code, and the server owns all game rules and random outcomes. The web client renders the board and submits player intentions; it never decides whether a move is legal or what number the die shows.

V1 targets a single public web origin. Nginx serves the built client and proxies the API and WebSocket endpoint on that same origin in both local Compose and production.

## 2. Goals and scope

### V1 goals

- Register, verify email, sign in, refresh and revoke sessions, manage a profile, and reset/change a password.
- Create and join invite-only rooms for 2–4 players; show room membership and host controls.
- Play a complete server-authoritative Ludo match with live room updates.
- Recover a client after a dropped connection by resubscribing and receiving a full state snapshot.
- Persist completed-match history and per-player statistics.
- Run the frontend, API, MongoDB and Redis together with one Docker Compose command. Deploy the frontend, API, MongoDB and Redis to the Oracle-hosted production stack.

### Out of scope for V1

- Anonymous play, public room discovery, matchmaking, spectators, chat, rankings/leaderboards, tournaments, bots, payments, and cross-device push notifications.
- Persisting every in-progress game to MongoDB or resuming a room after the Redis room TTL expires.
- Additional Ludo rule profiles beyond the selected V1 rules below.

## 3. Users and primary flows

1. **Create an account:** enter name/email/password, verify email, sign in. Development mode may return a verification token for local testing; production sends a link.
2. **Create a room:** choose the table size. The creator becomes host and receives a six-character code.
3. **Join a room:** sign in on another browser/device, enter the code, and receive a seat/color. Rejoining as an existing member returns the same room.
4. **Start:** the host starts when at least two players have joined. The server creates the game state and chooses the first seat according to the configured start order.
5. **Play:** the current player rolls through REST. The server generates the die, checks the game state, and either advances the turn or waits for a token selection. Other clients receive the committed room update over WebSocket.
6. **Finish/leave:** a player wins by bringing all four tokens home. A player leaving an active game forfeits. Completed results feed match history and statistics.
7. **Recover:** after reconnecting, the client obtains a fresh WebSocket ticket, resubscribes, and replaces its local room state with the latest snapshot.

## 4. System context and components

```mermaid
flowchart LR
  Browser[React + Vite client]
  Proxy[Nginx reverse proxy]
  API[Express API + WebSocket gateway]
  Redis[(Redis)]
  Mongo[(MongoDB)]
  Mail[Resend email]

  Browser -->|HTTPS / same origin| Proxy
  Browser <-->|WSS /realtime| Proxy
  Proxy -->|/api/v1 and /realtime| API
  API <-->|rooms, sessions, tickets, presence, rate limits, pub/sub| Redis
  API -->|users and completed match history| Mongo
  API -->|verification and reset links| Mail
```

| Component | Responsibility | V1 source of truth |
|---|---|---|
| `client/` React/Vite | Auth screens, lobby, room, board, move affordances, timer display, profile/history | Local view state only; resync from API/WebSocket |
| Nginx | TLS termination, static SPA delivery, API and WebSocket proxy, request/connection limits | Configuration files and built static assets |
| `server/` Express API | Auth, validation, room commands, game rules, match history | Validates every command before committing |
| WebSocket gateway | Room membership subscriptions, snapshots, broadcasts and presence | Transport only; no game mutations |
| Redis | Active room documents, code mapping, refresh/session data, one-time tickets, rate limits, presence, match-history outbox, pub/sub | Active room state and coordination |
| MongoDB | User accounts and completed match records | Durable account/history records |
| Resend | Verification and password-reset email | External delivery provider |

### Deployment shape

- **Local development:** `docker-compose.dev.yml` runs Nginx/frontend, backend, MongoDB and Redis. Open port 8080; Nginx proxies API and WebSocket traffic to backend on port 10000.
- **Production:** Oracle VM runs the Compose production stack. Nginx is the only public application entry point; database and Redis ports stay private. The frontend and `/api/v1`/`/realtime` share the same HTTPS origin.
- The frontend source and multi-stage Dockerfile live entirely under `client/`; Compose builds the static site into the Nginx image, so no host `dist/` folder is needed.

## 5. V1 game rules and model

### Board coordinates

- Four colors/seats: red, green, yellow, blue; each has four tokens.
- Each token has a server-side `progress`: `-1` yard, `0–51` shared circuit, `52–56` home lane, `57` finished.
- Color start offsets on the 52-cell circuit: red 0, green 13, yellow 26, blue 39.
- Home-lane length is five cells. A token must land exactly on 57 to finish; overshooting is illegal.
- Safe circuit cells: `[0, 8, 13, 21, 26, 34, 39, 47]`.

### Turn and movement rules

| Rule | V1 behavior |
|---|---|
| Leave yard | A token may enter its color's start cell only on a six. |
| Six | A six grants another roll after the move. If no legal token exists, the player may roll again. |
| Three consecutive sixes | The third six forfeits that roll and passes the turn. |
| Exact finish | Tokens cannot move beyond the final home cell. |
| Capture | Landing on one opponent token on a non-safe shared cell sends that token to its yard. Capture grants no extra turn in the default profile. |
| Blockade | Two or more opponent tokens on a shared cell form a blockade; a move cannot pass through it. |
| Safe cell | Opponent tokens on safe cells cannot be captured. |
| Turn timeout | Default 30 seconds. Once expired, the timeout command auto-plays the first legal move if one exists; otherwise it passes the turn. The server validates expiry. |
| Win | A player wins after all four tokens reach 57; the match enters `finished`. |
| Forfeit | A player leaving an active match is marked forfeited. If at most one active player remains, that player wins; otherwise play continues with the next active player. |

Rules are held in `DEFAULT_GAME_CONFIG` and validated by the pure game engine. Rule variants should be explicit, versioned game profiles; do not change the rules mid-match.

### State machine

```mermaid
stateDiagram-v2
  [*] --> WaitingRoom
  WaitingRoom --> AwaitingRoll: host starts with 2–4 players
  AwaitingRoll --> AwaitingRoll: six with no legal move / extra roll
  AwaitingRoll --> AwaitingMove: roll has legal token(s)
  AwaitingRoll --> AwaitingRoll: no legal move and no extra roll / next player
  AwaitingMove --> AwaitingRoll: move completes / next player or bonus roll
  AwaitingMove --> Finished: all four tokens home
  AwaitingRoll --> Finished: forfeits leave at most one active player
  AwaitingMove --> Finished: forfeits leave at most one active player
  WaitingRoom --> Dissolved: all members leave
  Finished --> [*]
```

The room status (`waiting`, `playing`, `finished`) wraps the game phase (`awaiting_roll`, `awaiting_move`, `finished`). The room revision is the concurrency/version number used by clients and Redis compare-and-set writes.

## 6. Backend architecture and write path

The game engine is a pure rules module. It receives an immutable snapshot plus an action, validates the action, and returns a new snapshot and events. Room service owns persistence, authorization and broadcasts.

```mermaid
sequenceDiagram
  participant C as Current player's client
  participant A as Express API
  participant E as Game engine
  participant R as Redis
  participant P as Redis Pub/Sub
  participant W as Other WebSocket clients
  participant M as MongoDB

  C->>A: POST roll/move + expectedRevision (cookie auth)
  A->>R: Load room snapshot
  A->>A: Check membership, phase and revision
  A->>E: Apply server-generated roll or requested token move
  E-->>A: next state + game events
  A->>R: Lua CAS revision; write state and completion outbox atomically
  R-->>A: Commit or revision conflict
  A->>P: Publish committed room revision
  P-->>W: room:updated full snapshot
  A-->>C: REST response with committed room
  A->>M: Upsert completed match (retryable outbox)
```

- Clients submit **intent**, never dice values or proposed state.
- Game actions use `expectedRevision`. Redis Lua compares it with the stored room revision and commits only one concurrent write. Conflicts require the client to use a fresh snapshot.
- The room document is persisted before it is broadcast. Pub/Sub/broadcast errors do not roll back a committed move; clients resync via `GET /rooms/:roomId` or a WebSocket snapshot.
- Match completion stores a Redis outbox entry in the same Lua transaction as the finished room. Mongo upsert is idempotent by `roomId`; pending records are retried during history/stat reads.
- Redis active room TTL is 24 hours. Completed history is durable in Mongo. Redis persistence uses AOF in production; the accepted durability limit for active matches is the Redis persistence window.

## 7. API surface

Base path: `/api/v1`. JSON request/response envelopes include `success`; errors include a stable `code` and request ID where available.

### Auth

- `POST /auth/register`, `/auth/login`, `/auth/logout`, `/auth/logout-all`
- `POST /auth/verify-email`, `/auth/resend-verification`
- `POST /auth/refresh-token`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/change-password`
- `GET /auth/me`, `PATCH /auth/me`

### Rooms and match history

- `POST /rooms` — create a room; body supports `maxPlayers` 2–4 and `isPrivate`.
- `POST /rooms/join` — join by six-character room code.
- `GET /rooms/:roomId` — membership-protected snapshot.
- `POST /rooms/:roomId/start` — owner-only start.
- `POST /rooms/:roomId/roll` — body `{ expectedRevision }`; server rolls.
- `POST /rooms/:roomId/moves` — body `{ expectedRevision, tokenId }`.
- `POST /rooms/:roomId/timeout` — body `{ expectedRevision }`; valid only after expiry.
- `POST /rooms/:roomId/leave` — leave waiting room or forfeit during play.
- `GET /matches/history?page=&limit=` and `GET /matches/stats`.
- `POST /realtime/ticket` — authenticated one-time WebSocket ticket.

## 8. Realtime protocol

WebSocket path: `/realtime`. A short-lived random ticket is requested over authenticated REST, stored by hash, and consumed once during upgrade. JWTs never appear in the WebSocket URL.

Client messages:

- `{ "type": "room:subscribe", "roomId": "…" }`
- `{ "type": "room:unsubscribe", "roomId": "…" }`
- `{ "type": "ping" }` (about every 25–30 seconds)

Server messages:

- `room:subscribed`, `room:snapshot`, `room:updated`, `room:presence`, `room:unsubscribed`, `pong`, and structured `error`.

Every subscription rechecks room membership. A snapshot contains the full room and revision. The client ignores lower revisions. Game writes remain REST-only. Redis Pub/Sub fans updates across API instances; reconnect uses a new ticket and full snapshot. Current socket/room maps are process-local, while state and presence coordination are Redis-backed.

## 9. Data model and key layout

### MongoDB

- **User:** name, normalized unique email, password hash, role, verification/active flags, password-change time, last login and timestamps. Password is excluded from normal queries/JSON.
- **MatchHistory:** unique `roomId`, owner, player IDs/names/colors, winner ID, start/completion times and duration. Indexes support per-user history and winner stats.

### Redis (key families)

- `dicey:room:<roomId>` — authoritative active/finished room JSON; 24h TTL.
- `dicey:room-code:<code>` — room ID lookup; expires with room lifetime.
- `dicey:presence:<roomId>:<userId>` — set of connection IDs; heartbeat TTL 90s.
- `dicey:match-history:pending:<roomId>` plus `dicey:match-history:pending` — completed-match outbox, up to 30 days.
- `auth:*` — refresh sessions, rotation/reuse state, blacklist, user-status cache, verification/reset tokens and rate limits.
- `realtime:ticket:<sha256>` — one-time ticket-to-user mapping, 30-second TTL.
- `dicey:realtime` — Pub/Sub channel for room and presence events.

Treat Redis as required infrastructure: the API fails closed when auth/rate-limit/room coordination cannot safely run.

## 10. Frontend structure and responsibilities

`client/` is an independent React/Vite project with its own `package.json`, lockfile, TypeScript config and Vite proxy. Main UI areas:

- **Auth:** sign-in, registration, email verification, resend verification, forgot/reset password.
- **Lobby:** create/join invite room, current player stats, recent match history.
- **Room:** invite code/copy, player seats, owner controls, leave action.
- **Game:** 15×15 board, token states, die, current player, countdown and timeout action.
- **Account:** display name and password management.

The UI may highlight likely legal moves for usability, but the server remains authoritative. Stale/illegal responses should trigger a room resync and a visible message. Never store JWTs in browser storage; cookies are HttpOnly. Nginx proxies same-origin paths to API/WebSocket.

## 11. Security and privacy

- Access and refresh JWTs are delivered in HttpOnly cookies (Secure in production, SameSite Lax); frontend JavaScript does not read or persist tokens.
- Refresh tokens are rotated and single-use; reuse/revocation invalidates active refresh sessions.
- Passwords are bcrypt-hashed (cost 12). Verification/reset tokens are random, stored by hash, expire and are consumed once.
- State-changing browser requests check the Origin/Fetch-Metadata policy; CORS only allows configured exact origins and credentialed requests.
- Redis-backed per-IP rate limits cover auth, room and game actions. Nginx adds request and connection limits.
- WebSocket tickets are one-time, short-lived, hashed in Redis; room subscription rechecks membership. Frames are size/rate limited.
- Dice are generated server-side with `crypto.randomInt`; game transitions and winners are calculated server-side.
- Production MongoDB and Redis are private Compose services. Only Nginx exposes ports 80/443; dev Compose binds local ports to loopback.
- Logs include request IDs and route/status/duration, but must not include passwords, JWTs, reset links, or raw WebSocket tickets.

## 12. Reliability, scaling and operations

- **Concurrent actions:** revision CAS rejects stale writes without corrupting room state.
- **Disconnected client:** heartbeat expiry cleans up presence; reconnect uses a fresh ticket and snapshot.
- **Broadcast loss:** state already committed; REST fetch or reconnect snapshot repairs the client.
- **Mongo outage at finish:** Redis outbox retries idempotent match-history upserts. Monitor pending outbox size and age.
- **Redis outage:** active room writes, session checks and rate limits are unavailable; readiness should fail and commands should not pretend to commit.
- **Room expiry:** waiting/active rooms expire after 24h. This is a stated V1 limitation; persistent reconnect after expiry is not supported.
- **Multiple API instances:** Redis CAS/PubSub permits cross-instance state/broadcast. Presence/connection caps must be monitored; current five-connections-per-user cap is process-local and should become distributed if horizontal scale needs a strict global cap.
- **Observability:** `/health` is liveness, `/readyz` checks Mongo/Redis. Track API latency/error rate, CAS conflicts, WebSocket connections/reconnects, room count/expiry, outbox backlog, Mongo query latency, Redis memory and dependency health.
- **Initial performance objectives (to validate under load):** normal room actions p95 under 300 ms; committed room update visible to connected clients within 500 ms in-region. These are targets, not measured guarantees.

## 13. Local run and production rollout

### Local

1. Start the full game with `docker compose -f docker-compose.dev.yml up -d --build`.
2. Open `http://localhost:8080`; check readiness at `http://localhost:8080/readyz`.
3. Use two browser profiles/accounts to test join and live play.

### Production

1. Provision Oracle VM, DNS, TLS, root `.env`, Mongo/Redis persistent volumes and private network.
2. Build and publish the backend ARM64-capable image; deployment builds a matching frontend image from `client/` on the Oracle VM.
3. Apply the production Compose stack so Nginx serves the client and proxies API/WebSocket requests on the same origin.
4. Verify same-origin auth cookies, `/health`, `/readyz`, login/verification, room create/join, cross-client WebSocket updates, game completion, match history, backup and restore.
5. Keep frontend and backend versions aligned; perform rollback with the previous backend image and static asset release as one deployment unit.

## 14. Known implementation gaps and decisions to confirm

- Room display names currently derive from the email prefix at join/create time; use the user's profile name consistently in the room model.
- `isPrivate` is stored, but public room listing/discovery is not implemented; V1 should present all rooms as invite-code access.
- Timeout is currently triggered by a member after server-side expiry. A scheduled timeout worker may be added if turns should advance without any player request.
- Active games live in Redis only and expire after 24 hours. Decide whether reconnect after server/Redis loss must be supported before offering long-running or ranked matches.
- Confirm the exact rule profile (especially three sixes, capture bonus, safe-cell map and timeout auto-play) against the intended Ludo variant before broad release.
- Match-history stats currently record the winner and completed matches; richer placements, draws, cancellation reasons and ELO are future schema additions.
