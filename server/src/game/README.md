# Real-time Ludo backend

The game gateway is Socket.IO on the same HTTP server as the REST API:

- Socket path: `/socket.io`
- Transports: WebSocket preferred, HTTP long-polling fallback
- Authentication: existing short-lived access JWT in `handshake.auth.token`, an Authorization bearer header, or the existing `accessToken` cookie
- Cross-origin connections: exact origins from `CLIENT_URL`; native clients without an Origin header are allowed but still require a valid JWT
- Multi-instance fan-out: Socket.IO Redis adapter using dedicated Redis pub/sub connections

## State ownership

- MongoDB stores room configuration and the current room roster while a room is waiting, active, or briefly completed.
- Redis stores the live Ludo engine snapshot with a six-hour expiry.
- Every state-changing action includes `expectedVersion`. A Redis Lua compare-and-set verifies the current version and writes the next snapshot atomically, preventing two concurrent socket actions from both winning.
- Dice values are generated on the server by the game engine. Clients never submit dice results or token positions.
- The game engine is the only source of legal moves, turn changes, captures, and win detection.
- No match history, move archive, replay log, or completed-match collection is written. Waiting rooms expire after 24 hours, active rooms after six hours, and completed live state plus room configuration expire after ten minutes.

## Client event contract

All client events accept an optional Socket.IO acknowledgement callback. A successful acknowledgement has shape `{ ok: true, data }`; a failure has shape `{ ok: false, error: { code, message } }`.

| Client event | Payload | Purpose |
| --- | --- | --- |
| `game:room:create` | `{ visibility: "public" \| "private", maxPlayers: 2 \| 3 \| 4, rules? }` | Create a waiting room; creator joins as red |
| `game:room:join` | `{ code }` | Join a waiting room by its 12-character code |
| `game:room:list` | none | List up to 30 public waiting rooms |
| `game:room:start` | `{ roomId }` | Owner starts a room with at least two players |
| `game:room:leave` | `{ roomId }` | Leave a waiting room (owner must close it) |
| `game:room:close` | `{ roomId }` | Owner closes and deletes the room and live state |
| `game:state:get` | `{ roomId }` | Fetch current room and live state |
| `game:roll` | `{ roomId, expectedVersion }` | Roll server-side dice |
| `game:move` | `{ roomId, expectedVersion, tokenId }` | Move one legal token |
| `game:pass` | `{ roomId, expectedVersion }` | Pass only when the engine reports no legal move |

## Server events

- `game:room:resumed`: room and live state restored after reconnect.
- `game:room:updated`: roster or room settings changed.
- `game:room:closed`: owner closed the room.
- `game:started`: game started with the initial engine state.
- `game:state`: authoritative next state and engine events.
- `game:finished`: final state after a winner is detected.
- `game:lobby:updated`: public lobby should refresh.
- `game:player:presence`: online/offline status of room members.
- `game:error`: an unacknowledged event failed.

## Reconnection

On every authenticated socket connection the server restores the user's waiting, active, and recently completed rooms and emits `game:room:resumed`. The client should treat the returned state as authoritative and discard any locally cached state with an older `version`. A disconnected player remains in the room; reconnecting does not create a new player identity.

## Example client connection

```ts
import { io } from 'socket.io-client';

const socket = io(API_URL, {
  path: '/socket.io',
  transports: ['websocket', 'polling'],
  auth: { token: accessToken },
  withCredentials: true,
});

socket.on('game:room:resumed', ({ room, state }) => {
  // Replace local state with the server snapshot.
});

socket.emit('game:roll', {
  roomId,
  expectedVersion: currentState.version,
}, (response) => {
  if (!response.ok) {
    // Handle response.error.code; request game:state:get on STALE_GAME_STATE.
  }
});
```

## Operational notes

- Keep Redis reachable only on the private Compose network; do not publish its port.
- The Socket.IO Redis adapter requires both pub/sub connections to be available before the HTTP listener starts.
- Nginx must forward Upgrade/Connection headers and allow a read timeout longer than the Socket.IO ping interval.
- The API readiness endpoint continues to check MongoDB and Redis. Socket.IO shares the same listener and process lifecycle.
