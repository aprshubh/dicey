import assert from 'node:assert/strict';
import test from 'node:test';
import {
    createGame,
    getLegalMoves,
    moveToken,
    passTurn,
    rollDice,
    type LudoGameState,
} from '../src/game-engine/index.js';

const newGame = (): LudoGameState => createGame({
    id: 'test-game',
    players: [
        { id: 'p1', color: 'red' },
        { id: 'p2', color: 'green' },
        { id: 'p3', color: 'yellow' },
        { id: 'p4', color: 'blue' },
    ],
});

const roll = (state: LudoGameState, playerId: string, value: number): LudoGameState =>
    rollDice(state, playerId, () => value).state;

test('creates a 2–4 player game with four tokens per player', () => {
    const state = newGame();
    assert.equal(state.status, 'active');
    assert.equal(state.players.length, 4);
    assert.equal(state.tokens.p1.length, 4);
    assert.ok(state.tokens.p1.every((token) => token.progress === -1));
});

test('requires a six to leave the yard and places a released token on start', () => {
    const state = newGame();
    const rolledFive = roll(state, 'p1', 5);
    assert.deepEqual(getLegalMoves(rolledFive, 'p1'), []);
    const passed = passTurn(rolledFive, 'p1').state;
    const rolledSix = roll(passed, 'p2', 6);
    assert.equal(getLegalMoves(rolledSix, 'p2').length, 4);
    const moved = moveToken(rolledSix, 'p2', rolledSix.tokens.p2[0]!.id).state;
    assert.equal(moved.tokens.p2[0]!.progress, 0);
    assert.equal(moved.currentPlayerIndex, 1);
});

test('rejects out-of-turn actions and illegal token moves', () => {
    const state = newGame();
    assert.throws(() => rollDice(state, 'p2', () => 6), /NOT_YOUR_TURN/);
    const rolled = roll(state, 'p1', 3);
    assert.throws(() => moveToken(rolled, 'p1', rolled.tokens.p1[0]!.id), /ILLEGAL_MOVE/);
});

test('awards another roll after a six and forfeits turn on the third consecutive six', () => {
    let state = newGame();
    state = roll(state, 'p1', 6);
    state = moveToken(state, 'p1', state.tokens.p1[0]!.id).state;
    assert.equal(state.currentPlayerIndex, 0);
    state = roll(state, 'p1', 6);
    state = moveToken(state, 'p1', state.tokens.p1[1]!.id).state;
    assert.equal(state.consecutiveSixes, 2);
    const thirdSix = rollDice(state, 'p1', () => 6);
    assert.equal(thirdSix.state.currentPlayerIndex, 1);
    assert.equal(thirdSix.state.diceValue, null);
    assert.equal(thirdSix.events[0]!.type, 'THREE_SIXES');
});

test('requires an exact roll to finish a token', () => {
    const state = newGame();
    const player = state.players[0]!;
    const tokens = { ...state.tokens, p1: state.tokens.p1.map((token, index) => ({
        ...token,
        progress: index === 0 ? 56 : -1,
    })) };
    const nearFinish = { ...state, tokens, diceValue: 2 };
    assert.deepEqual(getLegalMoves(nearFinish, player.id), []);
    assert.throws(() => moveToken(nearFinish, player.id, tokens.p1[0]!.id), /ILLEGAL_MOVE/);
});

test('does not allow a client-supplied or invalid random dice result', () => {
    const state = newGame();
    assert.throws(() => rollDice(state, 'p1', () => 0), /INVALID_DICE_GENERATOR_RESULT/);
    assert.throws(() => rollDice(state, 'p1', () => 7), /INVALID_DICE_GENERATOR_RESULT/);
});

test('returns new immutable state snapshots', () => {
    const state = newGame();
    const next = roll(state, 'p1', 6);
    assert.equal(state.diceValue, null);
    assert.equal(next.diceValue, 6);
    assert.equal(state.version, 0);
    assert.equal(next.version, 1);
});

test('captures a single opponent token on a non-safe square', () => {
    const base = newGame();
    const state: LudoGameState = {
        ...base,
        diceValue: 1,
        tokens: {
            ...base.tokens,
            p1: base.tokens.p1.map((token, index) => ({ ...token, progress: index === 0 ? 4 : -1 })),
            p2: base.tokens.p2.map((token, index) => ({ ...token, progress: index === 0 ? 44 : -1 })),
        },
    };
    const result = moveToken(state, 'p1', state.tokens.p1[0]!.id);
    assert.equal(result.state.tokens.p2[0]!.progress, -1);
    assert.ok(result.events.some((event) => event.type === 'TOKEN_CAPTURED'));
    assert.equal(result.state.currentPlayerIndex, 0);
});

test('does not allow landing on an opponent blockade', () => {
    const base = newGame();
    const state: LudoGameState = {
        ...base,
        diceValue: 1,
        tokens: {
            ...base.tokens,
            p1: base.tokens.p1.map((token, index) => ({ ...token, progress: index === 0 ? 4 : -1 })),
            p2: base.tokens.p2.map((token, index) => ({ ...token, progress: index < 2 ? 44 : -1 })),
        },
    };
    assert.deepEqual(getLegalMoves(state, 'p1'), []);
    assert.throws(() => moveToken(state, 'p1', state.tokens.p1[0]!.id), /ILLEGAL_MOVE/);
});

test('supports a configurable no-exact-finish ruleset', () => {
    const base = createGame({
        id: 'overshoot-game',
        players: [{ id: 'p1', color: 'red' }, { id: 'p2', color: 'green' }],
        rules: { exactFinishRequired: false },
    });
    const state: LudoGameState = {
        ...base,
        diceValue: 3,
        tokens: {
            ...base.tokens,
            p1: base.tokens.p1.map((token, index) => ({ ...token, progress: index === 0 ? 55 : -1 })),
        },
    };
    const result = moveToken(state, 'p1', state.tokens.p1[0]!.id);
    assert.equal(result.state.tokens.p1[0]!.progress, 57);
    assert.equal(result.state.status, 'active');
});

test('safe squares protect opponent tokens from capture', () => {
    const base = newGame();
    const state: LudoGameState = {
        ...base,
        diceValue: 1,
        tokens: {
            ...base.tokens,
            p1: base.tokens.p1.map((token, index) => ({ ...token, progress: index === 0 ? 7 : -1 })),
            p2: base.tokens.p2.map((token, index) => ({ ...token, progress: index === 0 ? 47 : -1 })),
        },
    };
    const result = moveToken(state, 'p1', state.tokens.p1[0]!.id);
    assert.equal(result.state.tokens.p2[0]!.progress, 47);
    assert.ok(!result.events.some((event) => event.type === 'TOKEN_CAPTURED'));
});

test('finishes the game when the final token reaches the home square', () => {
    const base = newGame();
    const state: LudoGameState = {
        ...base,
        diceValue: 1,
        tokens: {
            ...base.tokens,
            p1: base.tokens.p1.map((token, index) => ({
                ...token,
                progress: index === 0 ? 56 : 57,
            })),
        },
    };
    const result = moveToken(state, 'p1', state.tokens.p1[0]!.id);
    assert.equal(result.state.status, 'completed');
    assert.equal(result.state.winnerId, 'p1');
    assert.ok(result.events.some((event) => event.type === 'GAME_WON'));
});
