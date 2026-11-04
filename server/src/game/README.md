# Dicey online game engine API

All routes require a valid Dicey access token in the Authorization header.

Base path: `/api/v1/game/rooms`

## Create a private room

`POST /`

Request:
```json
{ "capacity": 2 }
```

Capacity must be 2, 3, or 4. The authenticated creator becomes the host and first seat. The response contains a six-digit room code.

## Join a room

`POST /:code/join`

The authenticated user joins a waiting room. A room cannot be joined after the host starts the game.

## Start a room

`POST /:code/start`

Request:
```json
{ "useBots": false }
```

Only the host can start. At least two total players are required. When `useBots` is true, bots fill all remaining seats up to the selected capacity. When false, the game starts with the human seats currently present.

## Read room/game state

`GET /:code`

Only room members can read the room snapshot.

## Roll the dice

`POST /:code/roll`

The server generates the dice value using Node's cryptographic random integer generator. The client cannot submit or choose a dice result.

## Move a token

`POST /:code/move`

Request:
```json
{ "tokenId": 0 }
```

The backend validates turn ownership, phase, dice result, and legal token movement before changing state. The client never sends a destination cell or replacement game snapshot.

## Close a room

`DELETE /:code`

Only the host can close a room.

## State and persistence

- Active room/game state is stored in Redis with a six-hour inactivity TTL.
- A short Redis lock serializes mutations for each room.
- No match result, leaderboard, profile statistics, or match history is written to MongoDB.
- A finished game room is deleted after the final action response is prepared.
- The game rules engine and bot move selector are pure TypeScript modules under `src/game`.

## Realtime transport status

These initial endpoints execute game rules authoritatively on the backend. A WebSocket push channel and Unity online session adapter are still required for production-grade instant state delivery; until those are implemented, clients must not assume that REST responses alone provide realtime synchronization.
