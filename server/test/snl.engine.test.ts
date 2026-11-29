import assert from 'node:assert/strict';
import {
  SNL_LADDERS,
  SNL_SNAKES,
  createSnlGame,
  forfeitSnlPlayer,
  handleSnlTurnTimeout,
  rollSnlDice,
} from '../src/modules/game/snakes-and-ladders/index.js';
import { GameRuleError } from '../src/modules/game/shared/index.js';

const players = [
  { id: 'p1', name: 'Red', color: 'red' as const },
  { id: 'p2', name: 'Green', color: 'green' as const },
];

// 1. Classic fast entry & ladder climb (0 + 4 = 4 -> ladder to 25)
{
  const initial = createSnlGame(players, 'snl-ladder-test');
  assert.equal(initial.gameType, 'snakes_and_ladders');
  assert.equal(initial.players[0].tokens.length, 1);
  assert.equal(initial.players[0].tokens[0].progress, 0);

  const rolled = rollSnlDice(initial, 'p1', 4);
  assert.equal(rolled.state.players[0].tokens[0].progress, SNL_LADDERS[4]);
  assert.equal(rolled.state.lastSnlMove?.from, 0);
  assert.equal(rolled.state.lastSnlMove?.steppedTo, 4);
  assert.equal(rolled.state.lastSnlMove?.finalTo, 25);
  assert.equal(rolled.state.lastSnlMove?.trigger, 'ladder');
  assert.equal(rolled.state.currentPlayerIndex, 1, 'turn passes after non-6 roll');
  assert.ok(rolled.events.some((e) => e.type === 'ladder_climbed'));
}

// 2. Snake bite (25 + 2 = 27 -> snake to 5)
{
  const state = createSnlGame(players, 'snl-snake-test');
  state.players[0].tokens[0].progress = 25;
  const rolled = rollSnlDice(state, 'p1', 2);
  assert.equal(rolled.state.players[0].tokens[0].progress, SNL_SNAKES[27]);
  assert.equal(rolled.state.lastSnlMove?.steppedTo, 27);
  assert.equal(rolled.state.lastSnlMove?.finalTo, 5);
  assert.equal(rolled.state.lastSnlMove?.trigger, 'snake');
  assert.ok(rolled.events.some((e) => e.type === 'snake_bitten'));
}

// 3. Extra turn on 6 and three consecutive sixes forfeit
{
  let state = createSnlGame(players, 'snl-sixes-test');
  state = rollSnlDice(state, 'p1', 6).state;
  assert.equal(state.players[0].tokens[0].progress, 6);
  assert.equal(state.currentPlayerIndex, 0, 'first 6 keeps turn');
  assert.equal(state.consecutiveSixes, 1);

  state = rollSnlDice(state, 'p1', 6).state;
  assert.equal(state.players[0].tokens[0].progress, 12);
  assert.equal(state.currentPlayerIndex, 0, 'second 6 keeps turn');
  assert.equal(state.consecutiveSixes, 2);

  state = rollSnlDice(state, 'p1', 6).state;
  assert.equal(state.players[0].tokens[0].progress, 12, 'third 6 does not move pawn');
  assert.equal(state.lastSnlMove?.trigger, 'forfeit');
  assert.equal(state.currentPlayerIndex, 1, 'third 6 passes turn');
  assert.equal(state.consecutiveSixes, 0);
}

// 4. Exact 100 to win & overshoot stays put (including overshoot on 6)
{
  const state = createSnlGame(players, 'snl-exact-win');
  state.players[0].tokens[0].progress = 97;

  const overshoot = rollSnlDice(state, 'p1', 5);
  assert.equal(overshoot.state.players[0].tokens[0].progress, 97, 'overshoot stays on 97');
  assert.equal(overshoot.state.lastSnlMove?.trigger, 'overshoot');
  assert.equal(overshoot.state.phase, 'awaiting_roll');
  assert.equal(overshoot.state.currentPlayerIndex, 1);

  const overshootSix = rollSnlDice(state, 'p1', 6);
  assert.equal(overshootSix.state.players[0].tokens[0].progress, 97, 'overshoot on 6 stays on 97');
  assert.equal(overshootSix.state.lastSnlMove?.trigger, 'overshoot');
  assert.equal(overshootSix.state.currentPlayerIndex, 1, 'overshoot on 6 does not grant bonus turn');
  assert.equal(overshootSix.state.consecutiveSixes, 0);

  const exactWin = rollSnlDice(state, 'p1', 3);
  assert.equal(exactWin.state.players[0].tokens[0].progress, 100);
  assert.equal(exactWin.state.phase, 'finished');
  assert.equal(exactWin.state.winnerId, 'p1');
  assert.equal(exactWin.state.players[0].finishRank, 1);
  assert.ok(exactWin.events.some((e) => e.type === 'game_finished'));
}

// 5. Strict entry rule (open_on_six): 2..5 stay locked at 0; 1 or 6 enters Square 1
{
  const state = createSnlGame(players, 'snl-strict-entry', undefined, {
    snlEntryRule: 'open_on_six',
  });
  const locked = rollSnlDice(state, 'p1', 4);
  assert.equal(locked.state.players[0].tokens[0].progress, 0);
  assert.equal(locked.state.lastSnlMove?.trigger, 'locked');
  assert.equal(locked.state.currentPlayerIndex, 1);

  const opened = rollSnlDice(state, 'p1', 6);
  assert.equal(opened.state.players[0].tokens[0].progress, 1);
  assert.equal(opened.state.currentPlayerIndex, 0, 'opening on 6 grants bonus roll');
}

// 6. Timeout & forfeit (including fail-closed deadline check)
{
  let state = createSnlGame(players, 'snl-timeout-test');
  assert.throws(
    () => handleSnlTurnTimeout(state),
    (err: unknown) => err instanceof GameRuleError && err.code === 'TURN_NOT_EXPIRED',
    'timeout before turnExpiresAt must throw TURN_NOT_EXPIRED',
  );
  assert.throws(
    () => handleSnlTurnTimeout({ ...state, turnExpiresAt: null }),
    (err: unknown) => err instanceof GameRuleError && err.code === 'TURN_NOT_EXPIRED',
    'timeout with null turnExpiresAt must fail closed with TURN_NOT_EXPIRED',
  );

  const expiredNow = () => new Date(Date.now() + 60_000);
  state = handleSnlTurnTimeout(state, expiredNow()).state;
  assert.equal(state.currentPlayerIndex, 1);
  state = handleSnlTurnTimeout(state, expiredNow()).state;
  assert.equal(state.currentPlayerIndex, 0);
  state = handleSnlTurnTimeout(state, expiredNow()).state;
  state = handleSnlTurnTimeout(state, expiredNow()).state;
  // p1's 3rd timeout forfeits p1 -> p2 wins
  const forfeited = handleSnlTurnTimeout(state, expiredNow());
  assert.equal(forfeited.state.phase, 'finished');
  assert.equal(forfeited.state.winnerId, 'p2');
  assert.equal(forfeited.state.players[0].finishRank, 99);
  assert.equal(forfeited.state.consecutiveSixes, 0);
}

// 7. Direct forfeit, out-of-turn error & state integrity checks
{
  const state = createSnlGame(players, 'snl-forfeit-test');
  assert.throws(
    () => rollSnlDice(state, 'p2', 3),
    (err: unknown) => err instanceof GameRuleError && err.code === 'NOT_YOUR_TURN',
  );
  // Consecutive sixes reset when forfeit finishes the game
  const afterSix = rollSnlDice(state, 'p1', 6).state;
  assert.equal(afterSix.consecutiveSixes, 1);
  const res = forfeitSnlPlayer(afterSix, 'p1');
  assert.equal(res.state.phase, 'finished');
  assert.equal(res.state.winnerId, 'p2');
  assert.equal(res.state.consecutiveSixes, 0);

  // assertSnlState rejects wrong gameType and finished currentPlayer
  assert.throws(
    () => rollSnlDice({ ...state, gameType: 'ludo' }, 'p1', 3),
    (err: unknown) => err instanceof GameRuleError && err.code === 'INVALID_STATE',
  );
  const badCurrent = createSnlGame(players, 'snl-bad-current');
  badCurrent.players[0].finishRank = 99;
  assert.throws(
    () => rollSnlDice(badCurrent, 'p1', 3),
    (err: unknown) => err instanceof GameRuleError && err.code === 'INVALID_STATE',
  );
}

// 8. Non-overlapping snakes & ladders integrity check
{
  const allPoints = [
    ...Object.keys(SNL_LADDERS).map(Number),
    ...Object.values(SNL_LADDERS),
    ...Object.keys(SNL_SNAKES).map(Number),
    ...Object.values(SNL_SNAKES),
  ];
  assert.equal(new Set(allPoints).size, allPoints.length, 'all snake/ladder endpoints must be unique');
  for (const [start, end] of Object.entries(SNL_LADDERS)) {
    assert.ok(Number(start) < end && Number(start) > 1 && end < 100);
  }
  for (const [head, tail] of Object.entries(SNL_SNAKES)) {
    assert.ok(Number(head) > tail && Number(head) < 100 && tail >= 1);
  }
}

console.log('All Snakes & Ladders engine tests passed!');
