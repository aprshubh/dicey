export type GameType = 'ludo' | 'snakes_and_ladders';
export type SnlEntryRule = 'classic' | 'open_on_six';
export type PlayerColor = 'red' | 'green' | 'yellow' | 'blue';

export type OfflineMode = 'vs-computer' | 'pass-and-play';

export type TeamId = 1 | 2;
export type TokensToWin = 1 | 4;

export interface IUser {
  id: string;
  name: string;
  username?: string;
  email: string;
  role: 'user' | 'admin' | 'moderator' | string;
  isActive?: boolean;
  isVerified?: boolean;
  lastLogin?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface GameToken {
  id: string;
  progress: number;
}

export interface GamePlayer {
  id: string;
  name: string;
  color: PlayerColor;
  teamId?: TeamId;
  tokens: GameToken[];
  finishRank: number | null;
  isBot?: boolean;
}

export interface LastDiceRoll {
  playerId: string;
  color: PlayerColor;
  value: number;
  rollId: number;
}

export interface SnlMoveTransition {
  playerId: string;
  tokenId: string;
  from: number;
  steppedTo: number;
  finalTo: number;
  trigger: 'none' | 'ladder' | 'snake' | 'overshoot' | 'locked' | 'forfeit';
  rollId: number;
}

export interface GameState {
  id: string;
  gameType?: GameType;
  players: GamePlayer[];
  currentPlayerIndex: number;
  phase: 'awaiting_roll' | 'awaiting_move' | 'finished';
  diceValue: number | null;
  lastRoll?: LastDiceRoll | null;
  lastSnlMove?: SnlMoveTransition | null;
  consecutiveSixes: number;
  winnerId: string | null;
  winnerTeamId?: TeamId | null;
  teamMode?: boolean;
  tokensToWin?: TokensToWin;
  snlEntryRule?: SnlEntryRule;
  revision: number;
  turnExpiresAt?: string | null;
}

export interface RoomPlayer {
  id: string;
  name: string;
  color: PlayerColor;
  joinedAt: string;
}

export interface RoomDocument {
  id: string;
  code: string;
  ownerId: string;
  gameType?: GameType;
  status: 'waiting' | 'playing' | 'finished';
  maxPlayers: number;
  isPrivate: boolean;
  teamMode?: boolean;
  tokensToWin?: TokensToWin;
  snlEntryRule?: SnlEntryRule;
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
  gameType?: GameType;
  ownerName: string;
  playerCount: number;
  maxPlayers: number;
  teamMode: boolean;
  tokensToWin: TokensToWin;
  snlEntryRule?: SnlEntryRule;
  createdAt: string;
}

export interface UserMatchStats {
  gamesPlayed: number;
  wins: number;
  losses: number;
  winRate: number;
}

export type RealtimeConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export interface ChatMessage {
  id: string;
  clientMessageId?: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderColor: PlayerColor;
  text: string;
  createdAt: string;
}

export interface ChatNotificationBubble {
  id: string;
  text: string;
}
