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
} from "../src/modules/game/game.engine.js";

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
  // Own two-token stack on a non-safe cell must NOT block own trailing token
  const state = createGame(players, 'own-blockade-test');
  state.players[0].tokens[0].progress = 0;
  state.players[0].tokens[1].progress = 2; // non-safe cell 2
  state.players[0].tokens[2].progress = 2; // non-safe cell 2
  const rolled = rollDice(state, 'red-player', 3);
  const legal = getLegalTokenIds(rolled.state, 'red-player', 3);
  assert.deepEqual(
    legal,
    [state.players[0].tokens[0].id, state.players[0].tokens[1].id, state.players[0].tokens[2].id],
    'own two-token stack must not block own trailing token from passing through',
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
  // Quick mode (1 goti win): finishing a single token immediately wins in solo mode
  const twoPlayers = [
    { id: 'p-red', name: 'Red', color: 'red' as const },
    { id: 'p-yellow', name: 'Yellow', color: 'yellow' as const },
  ];
  const state = createGame(twoPlayers, 'quick-1-goti-test', undefined, { tokensToWin: 1 });
  assert.equal(state.tokensToWin, 1);
  state.players[0].tokens[0].progress = 54;

  const rolled = rollDice(state, 'p-red', 2);
  const moved = moveToken(rolled.state, 'p-red', state.players[0].tokens[0].id);
  assert.equal(moved.state.phase, 'finished', '1-goti mode finishes when 1 token reaches home');
  assert.equal(moved.state.winnerId, 'p-red');
  assert.equal(moved.state.players[0].finishRank, 1);
}

{
  // Team mode (2v2) validation, teammate protection, partner assist, and team win
  const fourPlayers = [
    { id: 'p-red', name: 'Red', color: 'red' as const },
    { id: 'p-green', name: 'Green', color: 'green' as const },
    { id: 'p-yellow', name: 'Yellow', color: 'yellow' as const },
    { id: 'p-blue', name: 'Blue', color: 'blue' as const },
  ];
  assert.throws(
    () => createGame(fourPlayers.slice(0, 2), 'invalid-team-test', undefined, { teamMode: true }),
    (err: unknown) => err instanceof GameRuleError && err.code === 'INVALID_TEAM_MODE',
  );

  const state = createGame(fourPlayers, 'team-2v2-test', undefined, {
    teamMode: true,
    tokensToWin: 1,
  });
  assert.equal(state.teamMode, true);
  assert.equal(state.players[0].teamId, 1); // Red
  assert.equal(state.players[1].teamId, 2); // Green
  assert.equal(state.players[2].teamId, 1); // Yellow
  assert.equal(state.players[3].teamId, 2); // Blue

  // Teammates cannot capture each other on a non-safe cell (cell 27: Red=27, Yellow=1)
  state.players[0].tokens[0].progress = 26;
  state.players[2].tokens[0].progress = 1;
  const rNoCap = rollDice(state, 'p-red', 1);
  const mNoCap = moveToken(rNoCap.state, 'p-red', state.players[0].tokens[0].id);
  assert.equal(mNoCap.state.players[2].tokens[0].progress, 1, 'teammate token must not be captured');
  assert.equal(mNoCap.state.currentPlayerIndex, 1, 'landing on teammate does not grant capture bonus roll');

  // Red finishes its 1 required token -> game continues because Yellow has not finished yet
  const assistState = createGame(fourPlayers, 'team-assist-test', undefined, {
    teamMode: true,
    tokensToWin: 1,
  });
  assistState.players[0].tokens[0].progress = 55; // Red 1 step from home
  assistState.players[2].tokens[0].progress = 54; // Yellow 2 steps from home

  const rRedFinish = rollDice(assistState, 'p-red', 1);
  const mRedFinish = moveToken(rRedFinish.state, 'p-red', assistState.players[0].tokens[0].id);
  assert.equal(mRedFinish.state.phase, 'awaiting_roll', 'game continues until both teammates finish');
  assert.equal(mRedFinish.state.players[0].finishRank, 1, 'Red is marked finished');
  assert.equal(mRedFinish.state.currentPlayerIndex, 0, 'Red gets bonus roll on finish and now assists Yellow');

  // Red rolls 2 on bonus turn -> legal moves are Yellow's tokens!
  const rAssist = rollDice(mRedFinish.state, 'p-red', 2);
  const assistLegal = getLegalTokenIds(rAssist.state, 'p-red', 2);
  assert.deepEqual(assistLegal, [assistState.players[2].tokens[0].id], 'finished player controls partner tokens');

  // Red moves Yellow's token to finish -> Team 1 wins!
  const mTeamWin = moveToken(rAssist.state, 'p-red', assistState.players[2].tokens[0].id);
  assert.equal(mTeamWin.state.phase, 'finished', 'team wins when both teammates finish');
  assert.equal(mTeamWin.state.winnerTeamId, 1);
  assert.equal(mTeamWin.state.winnerId, 'p-red');
  assert.equal(mTeamWin.state.players[2].finishRank, 1);

  // Team blockade: two opposing teammates (Green + Blue) each with 1 token on non-safe cell 14 block Red
  const teamBlockState = createGame(fourPlayers, 'team-blockade-test', undefined, { teamMode: true });
  teamBlockState.players[0].tokens[0].progress = 12; // Red at cell 12
  teamBlockState.players[1].tokens[0].progress = 1;  // Green (offset 13) -> cell 14
  teamBlockState.players[3].tokens[0].progress = 27; // Blue (offset 39) -> (39 + 27) % 52 = 14
  const rTeamBlocked = rollDice(teamBlockState, 'p-red', 3);
  assert.equal(rTeamBlocked.state.currentPlayerIndex, 1, 'combined opposing teammate stack blocks passing through');

  // 2v2 team forfeit: forfeiting one teammate immediately forfeits the team to the opposing team
  const teamForfeitState = createGame(fourPlayers, 'team-forfeit-test', undefined, { teamMode: true });
  const forfeitedTeam = forfeitPlayer(teamForfeitState, 'p-red');
  assert.equal(forfeitedTeam.state.phase, 'finished', 'forfeiting in 2v2 team mode finishes the match immediately');
  assert.equal(forfeitedTeam.state.winnerTeamId, 2, 'opposing team wins on teammate forfeit');
  assert.equal(forfeitedTeam.state.players[0].finishRank, 99);
}

{
  // Clockwise seat sorting: unsorted player inputs are normalized to red -> green -> yellow -> blue
  const unsorted = [
    { id: 'p-blue', name: 'Blue', color: 'blue' as const },
    { id: 'p-yellow', name: 'Yellow', color: 'yellow' as const },
    { id: 'p-green', name: 'Green', color: 'green' as const },
    { id: 'p-red', name: 'Red', color: 'red' as const },
  ];
  const state = createGame(unsorted, 'clockwise-sort-test', undefined, { teamMode: true });
  assert.deepEqual(
    state.players.map((p) => p.color),
    ['red', 'green', 'yellow', 'blue'],
    'players must be sorted in canonical clockwise color order',
  );
  assert.deepEqual(
    state.players.map((p) => p.teamId),
    [1, 2, 1, 2],
    '2v2 team turns must alternate after clockwise sorting',
  );
}

{
  // Fail-closed timeout check & maxConsecutiveTimeouts config validation
  const state = createGame(players, 'fail-closed-timeout-test');
  assert.throws(
    () => handleTurnTimeout({ ...state, turnExpiresAt: null }, undefined, new Date(Date.now() + 60_000)),
    (err: unknown) => err instanceof GameRuleError && err.code === 'TURN_NOT_EXPIRED',
    'missing turnExpiresAt must fail closed',
  );
  assert.throws(
    () => handleTurnTimeout({ ...state, turnExpiresAt: 'not-a-valid-date' }, undefined, new Date(Date.now() + 60_000)),
    (err: unknown) => err instanceof GameRuleError && err.code === 'TURN_NOT_EXPIRED',
    'unparseable turnExpiresAt must fail closed',
  );
  assert.throws(
    () => createGame(players, 'invalid-max-timeouts', {
      homeLaneLength: 5,
      safeCells: [0, 8, 13, 21, 26, 34, 39, 47],
      extraTurnOnSix: true,
      extraTurnOnCapture: true,
      extraTurnOnFinish: true,
      threeSixesForfeit: true,
      turnTimeoutSeconds: 30,
      maxConsecutiveTimeouts: 0,
    }),
    (err: unknown) => err instanceof GameRuleError && err.code === 'INVALID_CONFIG',
    'non-positive maxConsecutiveTimeouts must be rejected',
  );
}

{
  for (let index = 0; index < 100; index += 1) {
    const value = rollSecureDice();
    assert.ok(Number.isInteger(value) && value >= 1 && value <= 6);
  }
}
console.log('Game engine tests passed.');
