import type { GameState, PlayerInput, TokensToWin } from '../game/game.types.js';

export interface RoomPlayer extends PlayerInput {
    joinedAt: string;
}

export interface RoomDocument {
    id: string;
    code: string;
    ownerId: string;
    status: 'waiting' | 'playing' | 'finished';
    maxPlayers: number;
    isPrivate: boolean;
    teamMode?: boolean;
    tokensToWin?: TokensToWin;
    players: RoomPlayer[];
    game: GameState | null;
    startedAt?: string;
    round?: number;
    rematchVotes?: string[];
    revision: number;
    createdAt: string;
    updatedAt: string;
}

export interface PublicRoomSummary {
    id: string;
    code: string;
    ownerName: string;
    playerCount: number;
    maxPlayers: number;
    teamMode: boolean;
    tokensToWin: TokensToWin;
    createdAt: string;
}
