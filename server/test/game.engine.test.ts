import assert from "node:assert/strict";
import {
  createGame,
  GameRuleError,
  rollSecureDice,
  getLegalTokenIds,
  moveToken,
  rollDice,
  handleTurnTimeout,
  forfeitPlayer,
} from "../src/game/game.engine.js";

const players = [
  { id: "red-player", name: "Red", color: "red" as const },
  { id: "green-player", name: "Green", color: "green" as const },
];

{
  const initial = createGame(players, "entry-test");
  const rolled = rollDice(initial, "red-player", 6);
  assert.equal(rolled.state.phase, "awaiting_move");
  assert.equal(getLegalTokenIds(rolled.state, "red-player", 6).length, 4);

  const tokenId = rolled.state.players[0].tokens[0].id;
  const moved = moveToken(rolled.state, "red-player", tokenId);
  assert.equal(moved.state.players[0].tokens[0].progress, 0);
  assert.equal(moved.state.currentPlayerIndex, 0, "a six grants another roll");
  assert.equal(moved.state.phase, "awaiting_roll");
}

{
  let state = createGame(players, "turn-test");
  let result = rollDice(state, "red-player", 6);
  state = moveToken(result.state, "red-player", state.players[0].tokens[0].id).state;
  result = rollDice(state, "red-player", 6);
  state = moveToken(result.state, "red-player", state.players[0].tokens[0].id).state;
  result = rollDice(state, "red-player", 6);
  assert.equal(result.state.currentPlayerIndex, 1, "three consecutive sixes forfeit the turn");
  assert.equal(result.state.phase, "awaiting_roll");
}

{
  const state = createGame(players, "capture-test");
  state.players[0].tokens[0].progress = 13;
  state.players[1].tokens[0].progress = 1;
  const rolled = rollDice(state, "red-player", 1);
  const moved = moveToken(rolled.state, "red-player", state.players[0].tokens[0].id);
  assert.equal(moved.state.players[1].tokens[0].progress, -1);
  assert.ok(moved.events.some((event) => event.type === "token_captured"));
  assert.equal(moved.state.currentPlayerIndex, 0, "capture grants an extra turn");
}

{
  const state = createGame(players, "finish-bonus-test");
  state.players[0].tokens[0].progress = 55;
  const rolled = rollDice(state, "red-player", 1);
  const moved = moveToken(rolled.state, "red-player", state.players[0].tokens[0].id);
  assert.equal(moved.state.players[0].tokens[0].progress, 56);
  assert.ok(moved.events.some((event) => event.type === "token_finished"));
  assert.equal(moved.state.currentPlayerIndex, 0, "finishing a token grants an extra turn");
  assert.equal(moved.state.phase, "awaiting_roll");
}

{
  const state = createGame(players, "finish-test");
  const redTokens = state.players[0].tokens;
  redTokens[0].progress = 55;
  redTokens[1].progress = 56;
  redTokens[2].progress = 56;
  redTokens[3].progress = 56;
  const rolled = rollDice(state, "red-player", 1);
  const moved = moveToken(rolled.state, "red-player", redTokens[0].id);
  assert.equal(moved.state.winnerId, "red-player");
  assert.equal(moved.state.phase, "finished");
  assert.ok(moved.events.some((event) => event.type === "game_finished"));
}

{
  const state = createGame(players, "blocked-six-test");
  for (const token of state.players[0].tokens) token.progress = 55;

  const firstSix = rollDice(state, "red-player", 6);
  assert.equal(firstSix.state.phase, "awaiting_roll");
  assert.equal(firstSix.state.consecutiveSixes, 1);
  assert.equal(firstSix.state.currentPlayerIndex, 0);

  const secondSix = rollDice(firstSix.state, "red-player", 6);
  assert.equal(secondSix.state.consecutiveSixes, 2);
  const thirdSix = rollDice(secondSix.state, "red-player", 6);
  assert.equal(thirdSix.state.currentPlayerIndex, 1);
}

{
  const state = createGame(players, 'blockade-test');
  state.players[0].tokens[0].progress = 0;
  state.players[1].tokens[0].progress = 40;
  state.players[1].tokens[1].progress = 40;
  const result = rollDice(state, 'red-player', 1);
  assert.equal(result.state.currentPlayerIndex, 1, 'opponent blockade prevents passing through the blocked cell');
  assert.ok(result.events.some((event) => event.type === 'turn_changed'));
}

{
  // Own two-token blockade on a non-safe cell blocks own trailing token, while tokens in the blockade can still move
  const state = createGame(players, 'own-blockade-test');
  state.players[0].tokens[0].progress = 0;
  state.players[0].tokens[1].progress = 2; // non-safe cell 2
  state.players[0].tokens[2].progress = 2; // non-safe cell 2
  const rolled = rollDice(state, 'red-player', 3);
  const legal = getLegalTokenIds(rolled.state, 'red-player', 3);
  assert.deepEqual(
    legal,
    [state.players[0].tokens[1].id, state.players[0].tokens[2].id],
    'own blockade blocks trailing token from passing through, but blockade tokens themselves can move',
  );
}

{
  // Blockade on outer cell 50 must still block Red from entering home lane (progress 49 -> 52)
  const state = createGame(players, 'blockade-home-entry-test');
  state.players[0].tokens[0].progress = 49;
  // Green start offset is 13; progress 37 -> (13 + 37) % 52 = 50 (Red's home-entry outer cell)
  state.players[1].tokens[0].progress = 37;
  state.players[1].tokens[1].progress = 37;
  const result = rollDice(state, 'red-player', 3);
  assert.equal(result.state.currentPlayerIndex, 1, 'opponent blockade on outer track blocks entering home lane');
}

{
  // Safe cells (e.g. Green start cell 13) must NOT form impassable blockades
  const state = createGame(players, 'safe-cell-no-blockade-test');
  state.players[0].tokens[0].progress = 11;
  state.players[1].tokens[0].progress = 0; // cell 13 (safe)
  state.players[1].tokens[1].progress = 0; // cell 13 (safe)
  const result = rollDice(state, 'red-player', 4);
  assert.equal(result.state.phase, 'awaiting_move', 'safe cells must not block passing through');
  assert.deepEqual(getLegalTokenIds(result.state, 'red-player', 4), [state.players[0].tokens[0].id]);
}

{
  const state = createGame(players, 'invalid-state-test');
  assert.throws(() => rollDice({ ...state, currentPlayerIndex: 99 }, 'red-player', 1),
    (error: unknown) => error instanceof GameRuleError && error.code === 'INVALID_STATE');
}

{
  // Test handleTurnTimeout
  const state = createGame(players, 'timeout-test');
  assert.equal(state.currentPlayerIndex, 0);

  // premature timeout should throw
  assert.throws(
    () => handleTurnTimeout(state, undefined, new Date(Date.now() - 5000)),
    (err: unknown) => err instanceof GameRuleError && err.code === 'TURN_NOT_EXPIRED',
  );

  // valid timeout when awaiting_roll advances turn
  const timedOut = handleTurnTimeout(state, undefined, new Date(Date.now() + 60_000));
  assert.equal(timedOut.state.currentPlayerIndex, 1, 'timeout advances turn to next player');
  assert.equal(timedOut.state.phase, 'awaiting_roll');

  // timeout when awaiting_move auto-plays legal token
  const movePhase = rollDice(timedOut.state, 'green-player', 6);
  assert.equal(movePhase.state.phase, 'awaiting_move');
  const autoMoved = handleTurnTimeout(movePhase.state, undefined, new Date(Date.now() + 60_000));
  assert.equal(autoMoved.state.players[1].tokens[0].progress, 0, 'timeout auto-plays legal move');
}

{
  // H4: Abandoned game auto-forfeits after 3 consecutive timeouts
  let state = createGame(players, 'zombie-game-test');
  const future = () => new Date(Date.now() + 60_000);
  // Red misses 1, Green misses 1, Red misses 2, Green misses 2, Red misses 3 -> Red auto-forfeits -> Green wins!
  state = handleTurnTimeout(state, undefined, future()).state; // Red: 1
  state = handleTurnTimeout(state, undefined, future()).state; // Green: 1
  state = handleTurnTimeout(state, undefined, future()).state; // Red: 2
  state = handleTurnTimeout(state, undefined, future()).state; // Green: 2
  const finalResult = handleTurnTimeout(state, undefined, future()); // Red: 3 -> forfeit
  assert.equal(finalResult.state.phase, 'finished', '3 consecutive timeouts must auto-forfeit abandoned game');
  assert.equal(finalResult.state.winnerId, 'green-player');
  assert.equal(finalResult.state.players[0].finishRank, 99);
}

{
  // Test forfeitPlayer
  const state = createGame(players, 'forfeit-test');
  assert.equal(state.phase, 'awaiting_roll');

  // Red forfeits in a 2-player game -> Green wins immediately
  const forfeited = forfeitPlayer(state, 'red-player');
  assert.equal(forfeited.state.phase, 'finished');
  assert.equal(forfeited.state.winnerId, 'green-player');
  assert.equal(forfeited.state.players[0].finishRank, 99);
}

{
  // Edge case: Forfeiting a player in a 3-player game while another player has an outstanding dice roll (awaiting_move)
  const threePlayers = [
    { id: 'p-red', name: 'Red', color: 'red' as const },
    { id: 'p-green', name: 'Green', color: 'green' as const },
    { id: 'p-yellow', name: 'Yellow', color: 'yellow' as const },
  ];
  const state = createGame(threePlayers, 'forfeit-during-roll-test');
  const rolled = rollDice(state, 'p-red', 6).state;
  assert.equal(rolled.phase, 'awaiting_move');
  assert.equal(rolled.currentPlayerIndex, 0);

  // Non-turn player (Green) forfeits while Red is awaiting_move -> Red keeps awaiting_move and diceValue
  const afterGreenForfeit = forfeitPlayer(rolled, 'p-green').state;
  assert.equal(afterGreenForfeit.phase, 'awaiting_move');
  assert.equal(afterGreenForfeit.currentPlayerIndex, 0);
  assert.equal(afterGreenForfeit.diceValue, 6);
  assert.equal(afterGreenForfeit.players[1].finishRank, 99);

  // Active turn player (Red) forfeits during awaiting_move in a 3-player game with 3 active -> advances turn cleanly
  const afterRedForfeitIn3P = forfeitPlayer(rolled, 'p-red').state;
  assert.equal(afterRedForfeitIn3P.phase, 'awaiting_roll');
  assert.equal(afterRedForfeitIn3P.diceValue, null);
  assert.equal(afterRedForfeitIn3P.currentPlayerIndex, 1);
}

{
  // Edge case: Two different opponents each have 1 token on the same non-safe target cell
  const threePlayers = [
    { id: 'p-red', name: 'Red', color: 'red' as const },
    { id: 'p-green', name: 'Green', color: 'green' as const },
    { id: 'p-yellow', name: 'Yellow', color: 'yellow' as const },
  ];
  const state = createGame(threePlayers, 'multi-opponent-cell-test');
  // Target cell 14 (non-safe):
  // Red (offset 0) at progress 12 -> rolls 2 -> lands on 14
  // Green (offset 13) at progress 1 -> cell 14
  // Yellow (offset 26) at progress 40 -> (26 + 40) % 52 = 14
  state.players[0].tokens[0].progress = 12;
  state.players[1].tokens[0].progress = 1;
  state.players[2].tokens[0].progress = 40;

  const rolled = rollDice(state, 'p-red', 2);
  const moved = moveToken(rolled.state, 'p-red', state.players[0].tokens[0].id);
  assert.equal(moved.state.players[1].tokens[0].progress, -1, 'first single opponent token on cell is captured');
  assert.equal(moved.state.players[2].tokens[0].progress, -1, 'second single opponent token on cell is captured');
  assert.equal(moved.state.currentPlayerIndex, 0, 'capture grants bonus roll');
}

{
  for (let index = 0; index < 100; index += 1) {
    const value = rollSecureDice();
    assert.ok(Number.isInteger(value) && value >= 1 && value <= 6);
  }
}
console.log('Game engine tests passed.');
