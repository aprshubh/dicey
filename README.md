# Dicey Backend

Production-oriented backend for Dicey, a multiplayer Ludo game.

## Stack

- Node.js 22, TypeScript (strict), Express 5
- MongoDB 8 for users and completed match history
- Redis 8 for active rooms, presence, rate limits, sessions and short-lived tokens
- Native WebSocket gateway for room snapshots and live room updates
- Docker Compose, Nginx and GitHub Actions CI/CD

## Project structure

```text
server/
  src/
    app/             Express application and middleware
    auth/            Authentication, validation and session security
    config/          Environment, MongoDB and Redis connections
    game/            Pure, server-authoritative Ludo rules engine
    matches/         Match history persistence and player statistics
    notifications/   Transactional email delivery
    realtime/        One-time WebSocket tickets and gateway
    rooms/           Redis-backed room lifecycle and game commands
    server.ts        HTTP server lifecycle and graceful shutdown
  test/              Auth integration and game-engine tests
  Dockerfile
  package.json
  package-lock.json
mongo/               MongoDB initialization
nginx/               Reverse proxy configuration
scripts/             Backup and certificate operations
.github/workflows/   CI/CD pipeline
docker-compose.yml
.env.example
DEPLOYMENT.md
```

## Local development

1. Install Node.js 22 and Docker Engine/Desktop.
2. Copy the local environment template:

   ```bash
   cp server/.env.example server/.env
   ```

3. Start local MongoDB and Redis (without authentication; development only):

   ```bash
   docker run -d --name dicey-mongo -p 27017:27017 mongo:8
   docker run -d --name dicey-redis -p 6379:6379 redis:8-alpine
   ```

4. Install and run the API:

   ```bash
   cd server
   npm ci
   npm run dev
   ```

The API defaults to port 10000. The development server and tests load `server/.env`. For Docker Compose deployment, use the root `.env.example` as the template for the root `.env`.

## Authentication

- `POST /api/v1/auth/register`
- `POST /api/v1/auth/verify-email`
- `POST /api/v1/auth/resend-verification`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/refresh-token`
- `POST /api/v1/auth/logout`
- `POST /api/v1/auth/forgot-password`
- `POST /api/v1/auth/reset-password`
- `GET /api/v1/auth/me`

New accounts must verify their email before login and protected API access. Development responses include a verification token for local testing; production sends a time-limited link through Resend.

## Multiplayer API

All room and match endpoints require a verified access token.

- `POST /api/v1/rooms` — create a room; accepts `maxPlayers` (2–4) and `isPrivate`.
- `POST /api/v1/rooms/join` — join with a six-character room `code`.
- `GET /api/v1/rooms/:roomId` — fetch a room snapshot.
- `POST /api/v1/rooms/:roomId/start` — owner starts the game.
- `POST /api/v1/rooms/:roomId/roll` — body: `{ "expectedRevision": number }`; dice are generated on the server.
- `POST /api/v1/rooms/:roomId/moves` — body: `{ "expectedRevision": number, "tokenId": string }`.
- `GET /api/v1/matches/history?page=1&limit=20` — completed matches for the current player.
- `GET /api/v1/matches/stats` — games, wins, losses and win rate.

Game commands use optimistic revision checks. A stale command returns a conflict; fetch or receive the latest room snapshot before retrying. Never trust a dice value supplied by the client.

## WebSocket

1. Request `POST /api/v1/realtime/ticket` with the authenticated access token.
2. Connect to `/realtime?ticket=<one-time-ticket>` within 30 seconds.
3. Send `{"type":"room:subscribe","roomId":"<room-id>"}` after connecting.
4. Send `{"type":"ping"}` periodically (about every 30 seconds) to refresh presence.
5. Listen for `room:snapshot`, `room:updated`, `room:presence`, `room:subscribed`, `room:unsubscribed` and `error`.

WebSocket tickets are single-use. Room membership is checked on every subscription. Game actions remain REST commands and are validated by the server-authoritative engine; WebSocket messages cannot directly mutate game state.

See [docs/REALTIME.md](docs/REALTIME.md) for the message contract.

## Tests and build

```bash
cd server
npm ci
npm run typecheck
npm run build
npm test
```

The integration tests require Redis and a development `.env`; the auth suite also requires MongoDB. The game-engine tests are isolated and do not require external services.

A dependency-free HTTP smoke/load runner is available for staging checks:

```bash
BASE_URL=https://api.example.com REQUESTS=1000 CONCURRENCY=50 node scripts/load-test.mjs
```

Set `LOAD_PATH=/readyz` or `LOAD_AUTH_TOKEN` when exercising another GET endpoint. Run load tests against staging, not production, unless an explicit load window has been approved.

## Deployment

See [DEPLOYMENT.md](DEPLOYMENT.md) for Oracle Cloud VM, Docker Compose, Nginx TLS, GitHub Actions secrets, backups and operational checks.

Do not deploy until the GitHub Actions checks pass and a manual smoke test has been completed on the target Oracle ARM64 VM.
