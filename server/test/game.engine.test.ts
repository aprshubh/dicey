import assert from "node:assert/strict";
import {
  createGame,
  GameRuleError,
  rollSecureDice,
  getLegalTokenIds,
  moveToken,
  rollDice,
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
}

{
  const state = createGame(players, "finish-test");
  const redTokens = state.players[0].tokens;
  redTokens[0].progress = 56;
  redTokens[1].progress = 57;
  redTokens[2].progress = 57;
  redTokens[3].progress = 57;
  const rolled = rollDice(state, "red-player", 1);
  const moved = moveToken(rolled.state, "red-player", redTokens[0].id);
  assert.equal(moved.state.winnerId, "red-player");
  assert.equal(moved.state.phase, "finished");
  assert.ok(moved.events.some((event) => event.type === "game_finished"));
}

{
  const state = createGame(players, "blocked-six-test");
  for (const token of state.players[0].tokens) token.progress = 56;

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
  const state = createGame(players, 'invalid-state-test');
  assert.throws(() => rollDice({ ...state, currentPlayerIndex: 99 }, 'red-player', 1),
    (error: unknown) => error instanceof GameRuleError && error.code === 'INVALID_STATE');
}

{
  for (let index = 0; index < 100; index += 1) {
    const value = rollSecureDice();
    assert.ok(Number.isInteger(value) && value >= 1 && value <= 6);
  }
}
console.log('Game engine tests passed.');
