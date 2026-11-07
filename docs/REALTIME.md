# Realtime protocol

The realtime gateway uses the WebSocket protocol at `/realtime`. It is transport-only: room membership is checked by the server, room changes are published through Redis, and all game commands remain authenticated REST operations.

## Authentication

Call `POST /api/v1/realtime/ticket` with a valid access token. The response contains a random ticket that:

- expires after 30 seconds;
- is stored in Redis as a SHA-256 hash;
- can be consumed once only;
- is bound to the authenticated user.

Connect to `wss://<api-host>/realtime?ticket=<ticket>`. Browser origins must match `CLIENT_URL`. Native clients without an Origin header are accepted only when they possess a valid one-time ticket. A user may hold at most five simultaneous WebSocket connections.

Do not put access or refresh JWTs in the WebSocket URL.

## Client messages

All application messages are JSON text frames.

### Subscribe

```json
{ "type": "room:subscribe", "roomId": "room-uuid" }
```

The user must already be a member of the room. The server responds with `room:subscribed` followed by a complete `room:snapshot`.

### Unsubscribe

```json
{ "type": "room:unsubscribe", "roomId": "room-uuid" }
```

### Heartbeat

```json
{ "type": "ping" }
```

The server replies with `pong` and refreshes the user's Redis presence TTL. Send a heartbeat approximately every 30 seconds. WebSocket control-frame pings are also answered with control-frame pongs.

No game command is accepted over WebSocket. Use the REST endpoints for start, roll and move; this prevents a second unvalidated mutation path.

## Server messages

- `room:subscribed`: subscription accepted.
- `room:snapshot`: full room state for initial sync or reconnect.
- `room:updated`: new room document after a committed room/game revision.
- `room:presence`: user online/offline state for the room.
- `room:unsubscribed`: subscription removed.
- `pong`: application heartbeat response.
- `error`: structured `code` and `message`.

Example room update:

```json
{
  "type": "room:updated",
  "roomId": "room-uuid",
  "revision": 8,
  "room": {
    "id": "room-uuid",
    "status": "playing",
    "revision": 8
  }
}
```

The abbreviated room above is illustrative; the actual event contains the full room document. Clients should use the room's monotonically increasing `revision` to ignore out-of-order updates.

## Recovery and scaling

- Redis is the source of truth for active room documents.
- Every room mutation uses a Redis Lua compare-and-set script against the room revision.
- A Redis Pub/Sub channel fans room updates and presence events out to every API instance.
- Reconnecting clients authenticate with a fresh ticket and subscribe again to receive the latest snapshot.
- Presence is stored per room, user and connection; heartbeat TTL is 90 seconds. A disconnected device is marked offline after its final connection is removed or its presence key expires.
- The current implementation does not persist in-progress games to MongoDB; active rooms expire after 24 hours. Completed results are stored in MongoDB.

## Limits

The gateway accepts masked client text frames up to 64 KiB, does not negotiate compression, rejects fragmented frames and binary application messages, and closes idle sockets after 75 seconds. Clients should send small JSON messages and reconnect with backoff after a close.
