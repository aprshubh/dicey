import { randomInt } from 'node:crypto';
import {
    DEFAULT_LUDO_RULES,
    FINISH_PROGRESS,
    SAFE_TRACK_CELLS,
    START_OFFSETS,
    TOKENS_PER_PLAYER,
    TRACK_LENGTH,
} from './constants.js';
import type {
    CreateGameInput,
    DiceGenerator,
    EngineResult,
    GameEvent,
    GamePlayer,
    GameToken,
    LudoGameState,
    LudoRules,
    PlayerColor,
} from './types.js';

const cloneState = (state: LudoGameState): LudoGameState => ({
    ...state,
    players: state.players.map((player) => ({ ...player })),
    tokens: Object.fromEntries(
        Object.entries(state.tokens).map(([playerId, tokens]) => [
            playerId,
            tokens.map((token) => ({ ...token })),
        ]),
    ),
    rules: { ...state.rules },
});

const getPlayer = (state: LudoGameState, playerId: string): GamePlayer => {
    const player = state.players.find((candidate) => candidate.id === playerId);
    if (!player) throw new Error('PLAYER_NOT_IN_GAME');
    return player;
};

const getCurrentPlayer = (state: LudoGameState): GamePlayer => state.players[state.currentPlayerIndex]!;

const getToken = (state: LudoGameState, playerId: string, tokenId: string): GameToken => {
    const token = state.tokens[playerId]?.find((candidate) => candidate.id === tokenId);
    if (!token) throw new Error('TOKEN_NOT_FOUND');
    return token;
};

const absoluteTrackCell = (color: PlayerColor, progress: number): number =>
    (START_OFFSETS[color] + progress) % TRACK_LENGTH;

const tokensOnCell = (
    state: LudoGameState,
    cell: number,
    excludingTokenId?: string,
): GameToken[] => Object.values(state.tokens).flat().filter((token) =>
    token.id !== excludingTokenId &&
    token.progress >= 0 &&
    token.progress < TRACK_LENGTH &&
    absoluteTrackCell(token.color, token.progress) === cell,
);

const isBlockedByOpponent = (
    state: LudoGameState,
    movingPlayerId: string,
    cell: number,
): boolean => {
    if (!state.rules.blockadesEnabled) return false;
    const occupants = tokensOnCell(state, cell).filter((token) => token.playerId !== movingPlayerId);
    const countsByPlayer = new Map<string, number>();
    for (const token of occupants) {
        countsByPlayer.set(token.playerId, (countsByPlayer.get(token.playerId) ?? 0) + 1);
    }
    // A blockade is formed by two or more tokens belonging to the same player.
    return [...countsByPlayer.values()].some((count) => count >= 2);
};

const canMoveToken = (
    state: LudoGameState,
    playerId: string,
    token: GameToken,
    diceValue: number,
): boolean => {
    if (token.progress === FINISH_PROGRESS) return false;

    if (token.progress === -1) return diceValue === 6;

    const destination = token.progress + diceValue;
    if (destination > FINISH_PROGRESS && state.rules.exactFinishRequired) return false;

    if (state.rules.blockadesEnabled && state.rules.blockadesBlockPath && token.progress < TRACK_LENGTH) {
        const lastTrackProgress = Math.min(destination, TRACK_LENGTH - 1);
        for (let progress = token.progress + 1; progress <= lastTrackProgress; progress += 1) {
            const cell = absoluteTrackCell(token.color, progress);
            if (isBlockedByOpponent(state, playerId, cell)) return false;
        }
    }

    if (destination < TRACK_LENGTH && isBlockedByOpponent(
        state,
        playerId,
        absoluteTrackCell(token.color, destination),
    )) return false;

    return true;
};

export const createGame = (input: CreateGameInput): LudoGameState => {
    if (!input.id.trim()) throw new Error('GAME_ID_REQUIRED');
    if (input.players.length < 2 || input.players.length > 4) throw new Error('INVALID_PLAYER_COUNT');

    const ids = new Set<string>();
    const colors = new Set<PlayerColor>();
    for (const player of input.players) {
        if (!player.id.trim() || ids.has(player.id)) throw new Error('INVALID_OR_DUPLICATE_PLAYER');
        if (colors.has(player.color) || !Object.hasOwn(START_OFFSETS, player.color)) {
            throw new Error('INVALID_OR_DUPLICATE_PLAYER_COLOR');
        }
        ids.add(player.id);
        colors.add(player.color);
    }

    const rules: LudoRules = { ...DEFAULT_LUDO_RULES, ...input.rules };
    const tokens: Record<string, GameToken[]> = {};
    for (const player of input.players) {
        tokens[player.id] = Array.from({ length: TOKENS_PER_PLAYER }, (_, index) => ({
            id: `${player.id}:token:${index + 1}`,
            playerId: player.id,
            color: player.color,
            progress: -1,
        }));
    }

    return {
        id: input.id,
        status: 'active',
        players: input.players.map((player) => ({ ...player })),
        tokens,
        currentPlayerIndex: 0,
        diceValue: null,
        consecutiveSixes: 0,
        turnNumber: 1,
        winnerId: null,
        version: 0,
        rules,
    };
};

export const getLegalMoves = (
    state: LudoGameState,
    playerId: string,
    diceValue = state.diceValue,
): string[] => {
    if (state.status !== 'active' || diceValue === null || !Number.isInteger(diceValue) || diceValue < 1 || diceValue > 6) return [];
    getPlayer(state, playerId);
    return (state.tokens[playerId] ?? [])
        .filter((token) => canMoveToken(state, playerId, token, diceValue))
        .map((token) => token.id);
};

export const rollDice = (
    currentState: LudoGameState,
    playerId: string,
    generateDice: DiceGenerator = () => randomInt(1, 7),
): EngineResult => {
    if (currentState.status !== 'active') throw new Error('GAME_NOT_ACTIVE');
    const player = getPlayer(currentState, playerId);
    if (getCurrentPlayer(currentState).id !== playerId) throw new Error('NOT_YOUR_TURN');
    if (currentState.diceValue !== null) throw new Error('DICE_ALREADY_ROLLED');

    const value = generateDice();
    if (!Number.isInteger(value) || value < 1 || value > 6) throw new Error('INVALID_DICE_GENERATOR_RESULT');

    const state = cloneState(currentState);
    const events: GameEvent[] = [];

    if (value === 6 && state.rules.threeSixesLoseTurn && state.consecutiveSixes === 2) {
        state.consecutiveSixes = 0;
        state.turnNumber += 1;
        state.currentPlayerIndex = (state.currentPlayerIndex + 1) % state.players.length;
        state.version += 1;
        events.push({ type: 'THREE_SIXES', playerId });
        events.push({ type: 'TURN_CHANGED', playerId: getCurrentPlayer(state).id });
        return { state, events };
    }

    state.diceValue = value;
    state.consecutiveSixes = value === 6 ? state.consecutiveSixes + 1 : 0;
    state.version += 1;
    events.push({ type: 'DICE_ROLLED', playerId: player.id, value });
    return { state, events };
};

export const moveToken = (
    currentState: LudoGameState,
    playerId: string,
    tokenId: string,
): EngineResult => {
    if (currentState.status !== 'active') throw new Error('GAME_NOT_ACTIVE');
    getPlayer(currentState, playerId);
    if (getCurrentPlayer(currentState).id !== playerId) throw new Error('NOT_YOUR_TURN');
    if (currentState.diceValue === null) throw new Error('DICE_NOT_ROLLED');

    const diceValue = currentState.diceValue;
    const state = cloneState(currentState);
    const token = getToken(state, playerId, tokenId);
    if (!canMoveToken(state, playerId, token, diceValue)) throw new Error('ILLEGAL_MOVE');

    const previousProgress = token.progress;
    token.progress = previousProgress === -1
        ? 0
        : state.rules.exactFinishRequired
            ? previousProgress + diceValue
            : Math.min(previousProgress + diceValue, FINISH_PROGRESS);
    const events: GameEvent[] = [
        { type: 'TOKEN_MOVED', playerId, tokenId, from: previousProgress, to: token.progress },
    ];

    let captured = false;
    let finished = false;

    if (token.progress < TRACK_LENGTH && state.rules.captureEnabled) {
        const destinationCell = absoluteTrackCell(token.color, token.progress);
        if (!SAFE_TRACK_CELLS.has(destinationCell)) {
            const opponents = tokensOnCell(state, destinationCell, token.id)
                .filter((candidate) => candidate.playerId !== playerId);
            // A two-token opponent blockade is rejected by canMoveToken; a single token is captured.
            if (opponents.length === 1) {
                const victim = opponents[0]!;
                victim.progress = -1;
                captured = true;
                events.push({
                    type: 'TOKEN_CAPTURED',
                    playerId,
                    tokenId,
                    capturedPlayerId: victim.playerId,
                    capturedTokenId: victim.id,
                });
            }
        }
    }

    if (token.progress === FINISH_PROGRESS) {
        finished = true;
        events.push({ type: 'TOKEN_FINISHED', playerId, tokenId });
    }

    if (state.tokens[playerId]!.every((candidate) => candidate.progress === FINISH_PROGRESS)) {
        state.status = 'completed';
        state.winnerId = playerId;
        state.diceValue = null;
        state.version += 1;
        events.push({ type: 'GAME_WON', playerId });
        return { state, events };
    }

    const bonusTurn =
        (diceValue === 6 && state.rules.extraTurnOnSix) ||
        (captured && state.rules.extraTurnOnCapture) ||
        (finished && state.rules.extraTurnOnFinish);

    state.diceValue = null;
    if (!bonusTurn) {
        state.currentPlayerIndex = (state.currentPlayerIndex + 1) % state.players.length;
        state.consecutiveSixes = 0;
        state.turnNumber += 1;
        events.push({ type: 'TURN_CHANGED', playerId: getCurrentPlayer(state).id });
    }
    state.version += 1;
    return { state, events };
};

export const passTurn = (currentState: LudoGameState, playerId: string): EngineResult => {
    if (currentState.status !== 'active') throw new Error('GAME_NOT_ACTIVE');
    getPlayer(currentState, playerId);
    if (getCurrentPlayer(currentState).id !== playerId) throw new Error('NOT_YOUR_TURN');
    if (currentState.diceValue === null) throw new Error('DICE_NOT_ROLLED');
    if (getLegalMoves(currentState, playerId).length > 0) throw new Error('LEGAL_MOVES_AVAILABLE');

    const state = cloneState(currentState);
    const keepTurn = state.diceValue === 6 && state.rules.extraTurnOnSix;
    state.diceValue = null;
    const events: GameEvent[] = [];

    if (!keepTurn) {
        state.currentPlayerIndex = (state.currentPlayerIndex + 1) % state.players.length;
        state.consecutiveSixes = 0;
        state.turnNumber += 1;
        events.push({ type: 'TURN_CHANGED', playerId: getCurrentPlayer(state).id });
    }
    state.version += 1;
    return { state, events };
};

export const getCurrentTurnPlayer = (state: LudoGameState): GamePlayer => getCurrentPlayer(state);
