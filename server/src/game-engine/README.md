# Dicey Ludo Game Engine

A framework-independent, server-authoritative Ludo rules engine. The engine is pure with respect to game state: every action returns a new state snapshot and an ordered list of domain events. It does not depend on Express, MongoDB, Redis, Socket.IO, or the frontend.

## Rules in the default ruleset

- 2–4 players, four tokens per player.
- A six is required to leave the yard; the token is placed on its colour's start square.
- A six grants another roll.
- Three consecutive sixes forfeit the turn.
- Exact roll is required to finish a token.
- Landing on one opponent token on a non-safe square captures it back to the yard.
- The four start squares and four star squares are safe.
- Two opponent tokens on one track cell form a blockade; a player cannot land on or pass through it.
- Capturing and finishing a token grant another roll.
- The first player to finish all four tokens wins.

Rules can be overridden at game creation with `Partial<LudoRules>`. This keeps house-rule variants explicit instead of scattering conditionals across API handlers.

## State model

Token progress is relative to its own colour:

- `-1`: yard
- `0..51`: shared 52-cell track
- `52..56`: the player's five-cell home lane
- `57`: finished

The frontend should render from this state; it must never calculate or submit authoritative positions.

## Engine API

```ts
import {
  createGame,
  getLegalMoves,
  rollDice,
  moveToken,
  passTurn,
} from './game-engine/index.js';

const state = createGame({
  id: 'match-id',
  players: [
    { id: 'user-1', color: 'red' },
    { id: 'user-2', color: 'green' },
  ],
});

const rolled = rollDice(state, 'user-1'); // server-side cryptographic dice
const legalTokenIds = getLegalMoves(rolled.state, 'user-1');

const moved = moveToken(rolled.state, 'user-1', legalTokenIds[0]!);
// Persist moved.state, then publish moved.events and the state snapshot.
```

For deterministic tests and simulations, inject a dice generator into `rollDice`. Never accept a dice value from a client request.

## Integration contract

The game/session service should:
1. Authenticate the player and resolve their membership in the match.
2. Load the latest state and compare the client's expected version with `state.version`.
3. Execute one engine action on the server.
4. Persist the new state atomically (Redis for active match state; durable match history separately).
5. Publish the resulting events and authoritative state only after persistence succeeds.
6. Make commands idempotent using a client action ID at the transport/service layer.

The engine deliberately does not own room lifecycle, sockets, persistence, timers, matchmaking, or player identity. Those belong in the game application/service layer.

## Tests

Run `npm run test:game` from `server/`. The suite covers game creation, yard entry, turn enforcement, illegal moves, bonus turns, three-six penalty, exact finish, capture, blockades, immutable snapshots, and a configurable finish variant.
