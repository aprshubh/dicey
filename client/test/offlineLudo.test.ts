import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OFFLINE_FINISH_PROGRESS,
  OFFLINE_TRACK_LENGTH,
  chooseBotMove,
  createOfflineGame,
  getLegalTokenIdsForGame,
  getOfflineLegalTokenIds,
  globalCellFor,
  moveOfflineToken,
  rollOfflineDice,
} from '../src/engine/offlineLudo.ts';

test('BUG-12: vs-computer uses You and Bot N default names even if playerNames are populated', () => {
  const game = createOfflineGame({
    mode: 'vs-computer',
    playerCount: 4,
    humanColor: 'red',
    playerNames: ['Player 1', 'Player 2', 'Player 3', 'Player 4'],
  });
  assert.deepEqual(
    game.players.map((p) => p.name),
    ['You', 'Bot 1', 'Bot 2', 'Bot 3'],
  );
  assert.deepEqual(
    game.players.map((p) => p.isBot),
    [false, true, true, true],
  );
});

test('BUG-12: pass-and-play uses custom player names', () => {
  const game = createOfflineGame({
    mode: 'pass-and-play',
    playerCount: 2,
    humanColor: 'red',
    playerNames: ['Alice', 'Bob', 'Charlie', 'Dana'],
  });
  assert.deepEqual(
    game.players.map((p) => p.name),
    ['Alice', 'Bob'],
  );
});

test('BUG-01: opponent blockade prevents passing or landing on blocked cell (human & bot)', () => {
  const game = createOfflineGame({
    mode: 'vs-computer',
    playerCount: 2,
    humanColor: 'red',
    playerNames: ['Player 1', 'Player 2'],
  });
  // Red (offset 0) at progress 0; Yellow (offset 26) with 2 tokens at progress 28 -> cell (26 + 28) % 52 = 2
  game.players[0].tokens[0].progress = 0;
  game.players[1].tokens[0].progress = 28;
  game.players[1].tokens[1].progress = 28;
  assert.equal(globalCellFor('yellow', 28), 2);

  // Rolling 2 (landing on cell 2) or 4 (passing over cell 2) must be blocked
  const rolledPass = rollOfflineDice(game, 4);
  assert.equal(rolledPass.noLegalMoves, true);
  assert.equal(rolledPass.state.currentPlayerIndex, 1, 'blocked roll advances turn');

  // If another token can move, bot must not pick the blocked token
  game.players[0].tokens[1].progress = 10;
  const rolledChoice = rollOfflineDice(game, 4);
  assert.equal(rolledChoice.noLegalMoves, false);
  const legal = getOfflineLegalTokenIds(rolledChoice.state, 4);
  assert.deepEqual(legal, [game.players[0].tokens[1].id]);
  assert.equal(chooseBotMove(rolledChoice.state), game.players[0].tokens[1].id);
});

test('Self-blockade fix: own two-token stack on non-safe cell does not block own trailing tokens', () => {
  const game = createOfflineGame({
    mode: 'pass-and-play',
    playerCount: 2,
    humanColor: 'red',
    playerNames: ['Red', 'Yellow'],
  });
  game.players[0].tokens[0].progress = 0;
  game.players[0].tokens[1].progress = 2;
  game.players[0].tokens[2].progress = 2;

  const rolled = rollOfflineDice(game, 3);
  assert.equal(rolled.noLegalMoves, false);
  assert.deepEqual(getOfflineLegalTokenIds(rolled.state, 3), [
    game.players[0].tokens[0].id,
    game.players[0].tokens[1].id,
    game.players[0].tokens[2].id,
  ]);
});

test('BUG-01: safe cells (start squares & stars) do not form impassable blockades', () => {
  const game = createOfflineGame({
    mode: 'pass-and-play',
    playerCount: 2,
    humanColor: 'red',
    playerNames: ['Red', 'Yellow'],
  });
  // Yellow (offset 26) at progress 0 -> cell 26 (Yellow's start safe cell)
  // Red at progress 24 -> rolling 4 passes cell 26 (safe cell) and lands on 28
  game.players[0].tokens[0].progress = 24;
  game.players[1].tokens[0].progress = 0;
  game.players[1].tokens[1].progress = 0;
  assert.equal(globalCellFor('yellow', 0), 26);

  const rolled = rollOfflineDice(game, 4);
  assert.equal(rolled.noLegalMoves, false, 'opponent tokens on safe start square must not block passing');
  assert.deepEqual(getOfflineLegalTokenIds(rolled.state, 4), [game.players[0].tokens[0].id]);
});

test('BUG-07: opponent blockade on outer track blocks entering home lane', () => {
  const game = createOfflineGame({
    mode: 'pass-and-play',
    playerCount: 2,
    humanColor: 'red',
    playerNames: ['Red', 'Yellow'],
  });
  // Red at progress 49; Yellow (offset 26) at progress 24 -> cell (26 + 24) % 52 = 50 (Red home entry cell)
  game.players[0].tokens[0].progress = 49;
  game.players[1].tokens[0].progress = 24;
  game.players[1].tokens[1].progress = 24;
  assert.equal(globalCellFor('yellow', 24), 50);

  // Rolling 3 would go 49 -> 50 (blocked!) -> 51 -> 52 (home lane)
  const rolled = rollOfflineDice(game, 3);
  assert.equal(rolled.noLegalMoves, true);
  assert.equal(rolled.state.currentPlayerIndex, 1);

  // Also verify getLegalTokenIdsForGame returns empty
  const awaitingMove = { ...game, phase: 'awaiting_move' as const, diceValue: 3 };
  assert.deepEqual(getLegalTokenIdsForGame(awaitingMove, game.players[0].id, 3), []);
});

test('BUG-05: offline six with no legal moves grants bonus roll until 3rd consecutive six forfeits', () => {
  const game = createOfflineGame({
    mode: 'pass-and-play',
    playerCount: 2,
    humanColor: 'red',
    playerNames: ['Red', 'Yellow'],
  });
  // All Red tokens 1 step away from finish (progress 55) so 6 overshoots
  for (const t of game.players[0].tokens) t.progress = OFFLINE_FINISH_PROGRESS - 1;

  const first = rollOfflineDice(game, 6);
  assert.equal(first.noLegalMoves, true);
  assert.equal(first.bonusRoll, true);
  assert.equal(first.state.currentPlayerIndex, 0);
  assert.equal(first.state.consecutiveSixes, 1);
  assert.equal(first.state.phase, 'awaiting_roll');

  const second = rollOfflineDice(first.state, 6);
  assert.equal(second.noLegalMoves, true);
  assert.equal(second.bonusRoll, true);
  assert.equal(second.state.currentPlayerIndex, 0);
  assert.equal(second.state.consecutiveSixes, 2);

  const third = rollOfflineDice(second.state, 6);
  assert.equal(third.threeSixesForfeit, true);
  assert.equal(third.bonusRoll, false);
  assert.equal(third.state.currentPlayerIndex, 1);
  assert.equal(third.state.consecutiveSixes, 0);
});

test('BUG-04 & BUG-06: track length is 51, finish is 56, capture and finish grant extra turn', () => {
  assert.equal(OFFLINE_TRACK_LENGTH, 51);
  assert.equal(OFFLINE_FINISH_PROGRESS, 56);

  const game = createOfflineGame({
    mode: 'pass-and-play',
    playerCount: 2,
    humanColor: 'red',
    playerNames: ['Red', 'Yellow'],
  });
  // Red at progress 26 (cell 26, Yellow start - safe), move to 27 (cell 27, not safe)
  // Yellow at progress 1 (cell 27)
  game.players[0].tokens[0].progress = 26;
  game.players[1].tokens[0].progress = 1;

  const rolled = rollOfflineDice(game, 1);
  const moved = moveOfflineToken(rolled.state, game.players[0].tokens[0].id);
  assert.equal(moved.captured, true);
  assert.equal(moved.extraTurn, true);
  assert.equal(moved.state.currentPlayerIndex, 0);
  assert.equal(moved.state.players[1].tokens[0].progress, -1);

  // Finishing a token grants extra turn
  moved.state.players[0].tokens[0].progress = 55;
  const rolledFinish = rollOfflineDice(moved.state, 1);
  const finished = moveOfflineToken(rolledFinish.state, game.players[0].tokens[0].id);
  assert.equal(finished.finishedToken, true);
  assert.equal(finished.extraTurn, true);
  assert.equal(finished.state.currentPlayerIndex, 0);
});

test('Finding 5: rollOfflineDice ignores invalid phase, finished games, and out-of-range rolls', () => {
  const game = createOfflineGame({
    mode: 'pass-and-play',
    playerCount: 2,
    humanColor: 'red',
    playerNames: ['Red', 'Yellow'],
  });
  // Out-of-range forced roll is rejected without mutating state
  const invalidRoll = rollOfflineDice(game, 7);
  assert.equal(invalidRoll.rolledValue, 0);
  assert.equal(invalidRoll.state.revision, game.revision);

  // Rolling during awaiting_move is rejected
  const rolled = rollOfflineDice(game, 6);
  assert.equal(rolled.state.phase, 'awaiting_move');
  const duplicateRoll = rollOfflineDice(rolled.state, 4);
  assert.equal(duplicateRoll.rolledValue, 0);
  assert.equal(duplicateRoll.state.revision, rolled.state.revision);
});

test('Quick mode (1 goti win) finishes immediately on first token home', () => {
  const game = createOfflineGame({
    mode: 'pass-and-play',
    playerCount: 2,
    humanColor: 'red',
    playerNames: ['Red', 'Yellow'],
    tokensToWin: 1,
  });
  assert.equal(game.tokensToWin, 1);
  game.players[0].tokens[0].progress = OFFLINE_FINISH_PROGRESS - 2;

  const rolled = rollOfflineDice(game, 2);
  const moved = moveOfflineToken(rolled.state, game.players[0].tokens[0].id);
  assert.equal(moved.state.phase, 'finished');
  assert.equal(moved.state.winnerId, game.players[0].id);
  assert.equal(moved.winner?.id, game.players[0].id);
});

test('2v2 Team mode protects teammates, supports partner assist, and awards team victory', () => {
  const game = createOfflineGame({
    mode: 'pass-and-play',
    playerCount: 4,
    humanColor: 'red',
    playerNames: ['Red', 'Green', 'Yellow', 'Blue'],
    teamMode: true,
    tokensToWin: 1,
  });
  assert.equal(game.teamMode, true);
  assert.equal(game.players.length, 4);
  assert.equal(game.players[0].teamId, 1); // Red
  assert.equal(game.players[1].teamId, 2); // Green
  assert.equal(game.players[2].teamId, 1); // Yellow
  assert.equal(game.players[3].teamId, 2); // Blue

  // Red lands on Yellow at non-safe cell 27 (Red=27, Yellow=1) -> no capture
  game.players[0].tokens[0].progress = 26;
  game.players[2].tokens[0].progress = 1;
  const r1 = rollOfflineDice(game, 1);
  const m1 = moveOfflineToken(r1.state, game.players[0].tokens[0].id);
  assert.equal(m1.captured, false);
  assert.equal(m1.state.players[2].tokens[0].progress, 1);

  // Red finishes its 1 token -> partner assist kicks in on Red's bonus roll
  const assistGame = createOfflineGame({
    mode: 'pass-and-play',
    playerCount: 4,
    humanColor: 'red',
    playerNames: ['Red', 'Green', 'Yellow', 'Blue'],
    teamMode: true,
    tokensToWin: 1,
  });
  assistGame.players[0].tokens[0].progress = OFFLINE_FINISH_PROGRESS - 1;
  assistGame.players[2].tokens[0].progress = OFFLINE_FINISH_PROGRESS - 2;

  const rFinish = rollOfflineDice(assistGame, 1);
  const mFinish = moveOfflineToken(rFinish.state, assistGame.players[0].tokens[0].id);
  assert.equal(mFinish.state.phase, 'awaiting_roll');
  assert.equal(mFinish.state.players[0].finishRank, 1);
  assert.equal(mFinish.state.currentPlayerIndex, 0);

  const rAssist = rollOfflineDice(mFinish.state, 2);
  const legalAssist = getOfflineLegalTokenIds(rAssist.state, 2);
  assert.deepEqual(legalAssist, [assistGame.players[2].tokens[0].id]);

  const mWin = moveOfflineToken(rAssist.state, assistGame.players[2].tokens[0].id);
  assert.equal(mWin.state.phase, 'finished');
  assert.equal(mWin.state.winnerTeamId, 1);
  assert.equal(mWin.state.players[2].finishRank, 1);

  // Combined opposing teammate stack on non-safe cell forms a team blockade
  const teamBlockGame = createOfflineGame({
    mode: 'pass-and-play',
    playerCount: 4,
    humanColor: 'red',
    playerNames: ['Red', 'Green', 'Yellow', 'Blue'],
    teamMode: true,
  });
  teamBlockGame.players[0].tokens[0].progress = 12; // Red at cell 12
  teamBlockGame.players[1].tokens[0].progress = 1;  // Green -> cell 14
  teamBlockGame.players[3].tokens[0].progress = 27; // Blue -> cell 14
  const rBlocked = rollOfflineDice(teamBlockGame, 3);
  assert.equal(rBlocked.noLegalMoves, true, 'combined opposing teammate stack blocks passing through');
  assert.equal(rBlocked.state.currentPlayerIndex, 1);
});

test('Offline Ludo sets gameType and populates lastRoll on dice roll', () => {
  const game = createOfflineGame({
    mode: 'vs-computer',
    playerCount: 2,
    humanColor: 'red',
    playerNames: ['Red', 'Yellow'],
  });
  assert.equal(game.gameType, 'ludo');
  const rolled = rollOfflineDice(game, 6);
  assert.deepEqual(rolled.state.lastRoll, {
    playerId: game.players[0].id,
    color: 'red',
    value: 6,
    rollId: rolled.state.revision,
  });
});

test('Bot AI prioritizes entering home stretch over yard deploy and prioritizes lead token in 1-goti mode', () => {
  // Home stretch entry vs yard deploy on a 6
  const classicGame = createOfflineGame({
    mode: 'vs-computer',
    playerCount: 2,
    humanColor: 'red',
    playerNames: ['Red', 'Yellow'],
  });
  classicGame.players[0].tokens[0].progress = 48; // rolling 6 -> progress 54 (inside home stretch)
  // tokens[1..3] are in yard (-1)
  const rolledClassic = rollOfflineDice(classicGame, 6);
  assert.equal(
    chooseBotMove(rolledClassic.state),
    classicGame.players[0].tokens[0].id,
    'bot must prefer entering home stretch over deploying a new yard pawn on a 6',
  );

  // 1-goti quick mode: advancing lead token beats deploying a second yard pawn
  const quickGame = createOfflineGame({
    mode: 'vs-computer',
    playerCount: 2,
    humanColor: 'red',
    playerNames: ['Red', 'Yellow'],
    tokensToWin: 1,
  });
  quickGame.players[0].tokens[0].progress = 20;
  const rolledQuick = rollOfflineDice(quickGame, 6);
  assert.equal(
    chooseBotMove(rolledQuick.state),
    quickGame.players[0].tokens[0].id,
    'bot in 1-goti mode must advance lead token over deploying extra yard pawn',
  );
});
