import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame, moveToken, rollDice } from '../src/game/engine.js';
import { legalMoves } from '../src/game/rules.js';
import { chooseBotMove } from '../src/game/bot.js';

const players = [
  { id: 11, displayName: 'Red', color: 'red' as const },
  { id: 22, displayName: 'Green', color: 'green' as const },
];

test('creates 2–4 player games with four tokens each', () => {
  const game = createGame('test', players);
  assert.equal(game.players.length, 2);
  assert.equal(game.players[0].tokens.length, 4);
});

test('six allows a token to leave base and grants another roll', () => {
  let game = createGame('test', players);
  game = rollDice(game, 11, 6).state;
  assert.equal(game.phase, 'move');
  game = moveToken(game, 11, 0).state;
  assert.equal(game.players[0].tokens[0].status, 'track');
  assert.equal(game.phase, 'roll');
  assert.equal(game.currentPlayerIndex, 0);
});

test('third consecutive six forfeits the turn', () => {
  let game = createGame('test', players);
  game = rollDice(game, 11, 6).state;
  game = moveToken(game, 11, 0).state;
  game = rollDice(game, 11, 6).state;
  game = moveToken(game, 11, 1).state;
  game = rollDice(game, 11, 6).state;
  assert.equal(game.currentPlayerIndex, 1);
  assert.equal(game.consecutiveSixes, 0);
});

test('capture sends opponent token to base and grants extra turn', () => {
  let game = createGame('test', players);
  game.players[0].tokens[0] = { id: 0, status: 'track', trackPosition: 4, homeStep: 0 };
  game.players[1].tokens[0] = { id: 0, status: 'track', trackPosition: 7, homeStep: 0 };
  game = rollDice(game, 11, 3).state;
  game = moveToken(game, 11, 0).state;
  assert.equal(game.players[1].tokens[0].status, 'base');
  assert.equal(game.currentPlayerIndex, 0);
  assert.equal(game.phase, 'roll');
});

test('safe cells prevent capture', () => {
  let game = createGame('test', players);
  game.players[0].tokens[0] = { id: 0, status: 'track', trackPosition: 5, homeStep: 0 };
  game.players[1].tokens[0] = { id: 0, status: 'track', trackPosition: 8, homeStep: 0 };
  game = rollDice(game, 11, 3).state;
  game = moveToken(game, 11, 0).state;
  assert.equal(game.players[1].tokens[0].status, 'track');
});

test('illegal turn and token moves are rejected without mutation', () => {
  const game = createGame('test', players);
  const wrongTurn = rollDice(game, 22, 6);
  assert.equal(wrongTurn.error, 'NOT_YOUR_TURN');
  const rolled = rollDice(game, 11, 6).state;
  assert.equal(moveToken(rolled, 11, 99).error, 'ILLEGAL_MOVE');
});

test('legal move calculator returns no move for non-six while all tokens are in base', () => {
  const game = createGame('test', players);
  assert.deepEqual(legalMoves(game, game.players[0], 2), []);
});

test('bot chooses a legal move and does not alter dice randomness', () => {
  const botPlayers = [
    { id: 11, displayName: 'Bot', color: 'red' as const, isBot: true },
    { id: 22, displayName: 'Human', color: 'green' as const },
  ];
  let game = createGame('bot-test', botPlayers);
  game = rollDice(game, 11, 6).state;
  const decision = chooseBotMove(game);
  assert.ok(decision);
  assert.deepEqual(legalMoves(game, game.players[0], game.lastDice!).map((move) => move.tokenId).includes(decision!.tokenId), true);
});

test('a six with no legal token move grants another roll', () => {
  let game = createGame('six-no-move', players);
  game.players[0].tokens.forEach((token) => { token.status = 'home'; token.homeStep = 5; });
  game = rollDice(game, 11, 6).state;
  assert.equal(game.currentPlayerIndex, 0);
  assert.equal(game.phase, 'roll');
  assert.equal(game.lastDice, null);
});

test('bot prioritizes a legal capture over a quiet move', () => {
  const botPlayers = [
    { id: 11, displayName: 'Bot', color: 'red' as const, isBot: true },
    { id: 22, displayName: 'Human', color: 'green' as const },
  ];
  const game = createGame('bot-capture', botPlayers);
  game.players[0].tokens[0] = { id: 0, status: 'track', trackPosition: 4, homeStep: 0 };
  game.players[0].tokens[1] = { id: 1, status: 'track', trackPosition: 20, homeStep: 0 };
  game.players[1].tokens[0] = { id: 0, status: 'track', trackPosition: 7, homeStep: 0 };
  game.lastDice = 3;
  game.phase = 'move';
  const decision = chooseBotMove(game);
  assert.equal(decision?.tokenId, 0);
});
