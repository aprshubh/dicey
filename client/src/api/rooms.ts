import { request } from './client.ts';
import type {
  GameType,
  PublicRoomSummary,
  RoomDocument,
  SnlEntryRule,
  TokensToWin,
  UserMatchStats,
} from '../types.ts';

interface RoomResponse {
  success: boolean;
  data: {
    room: RoomDocument;
    serverTime?: string;
  };
}

let serverClockOffsetMs = 0;

export const syncServerClock = (serverTime?: string): void => {
  if (!serverTime) return;
  const parsed = Date.parse(serverTime);
  if (Number.isFinite(parsed)) {
    serverClockOffsetMs = parsed - Date.now();
  }
};

export const getServerNowMs = (): number => Date.now() + serverClockOffsetMs;

export interface CreateRoomOptions {
  gameType?: GameType;
  maxPlayers?: number;
  isPrivate?: boolean;
  teamMode?: boolean;
  tokensToWin?: TokensToWin;
  snlEntryRule?: SnlEntryRule;
}

export interface VoiceIceResponse {
  iceServers: RTCIceServer[];
  relayConfigured: boolean;
}

export type RoomReportReason = 'harassment' | 'hate' | 'spam' | 'other';

export const roomsApi = {
  async reportPlayer(
    roomId: string,
    playerId: string,
    reason: RoomReportReason,
    messageId?: string,
  ): Promise<void> {
    await request(`/rooms/${roomId}/reports`, {
      method: 'POST',
      body: JSON.stringify({ playerId, reason, messageId }),
    });
  },

  async getIceServers(roomId: string): Promise<VoiceIceResponse> {
    const res = await request<{
      success: boolean;
      data: { iceServers?: RTCIceServer[]; relayConfigured?: boolean };
    }>(`/rooms/${roomId}/voice/ice`);
    const iceServers = Array.isArray(res.data?.iceServers) ? res.data.iceServers : [];
    const relayConfigured =
      typeof res.data?.relayConfigured === 'boolean'
        ? res.data.relayConfigured
        : iceServers.length > 0;
    return { iceServers, relayConfigured };
  },

  async createRoom(options: CreateRoomOptions = {}) {
    const res = await request<RoomResponse>('/rooms', {
      method: 'POST',
      body: JSON.stringify(options),
    });
    syncServerClock(res.data.serverTime);
    return res.data.room;
  },

  async joinRoom(code: string) {
    const res = await request<RoomResponse>('/rooms/join', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
    syncServerClock(res.data.serverTime);
    return res.data.room;
  },

  async listPublicRooms(): Promise<PublicRoomSummary[]> {
    const res = await request<{
      success: boolean;
      data: { rooms: PublicRoomSummary[]; serverTime?: string };
    }>('/rooms/public');
    syncServerClock(res.data.serverTime);
    return res.data.rooms;
  },

  async requestRematch(roomId: string) {
    const res = await request<RoomResponse>(`/rooms/${roomId}/rematch`, {
      method: 'POST',
    });
    syncServerClock(res.data.serverTime);
    return res.data.room;
  },

  async getRoom(roomId: string) {
    const res = await request<RoomResponse>(`/rooms/${roomId}`);
    syncServerClock(res.data.serverTime);
    return res.data.room;
  },

  async startRoom(roomId: string) {
    const res = await request<RoomResponse>(`/rooms/${roomId}/start`, {
      method: 'POST',
    });
    syncServerClock(res.data.serverTime);
    return res.data.room;
  },

  async rollDice(roomId: string, expectedRevision: number) {
    const res = await request<RoomResponse>(`/rooms/${roomId}/roll`, {
      method: 'POST',
      body: JSON.stringify({ expectedRevision }),
    });
    syncServerClock(res.data.serverTime);
    return res.data.room;
  },

  async moveToken(roomId: string, tokenId: string, expectedRevision: number) {
    const res = await request<RoomResponse>(`/rooms/${roomId}/moves`, {
      method: 'POST',
      body: JSON.stringify({ tokenId, expectedRevision }),
    });
    syncServerClock(res.data.serverTime);
    return res.data.room;
  },

  async leaveRoom(roomId: string) {
    const res = await request<{ success: boolean; data: RoomDocument | { message: string; dissolved: boolean } }>(
      `/rooms/${roomId}/leave`,
      { method: 'POST' }
    );
    return res.data;
  },

  async getUserStats(): Promise<UserMatchStats> {
    const res = await request<{ success: boolean; data: { stats: UserMatchStats } }>('/matches/stats');
    return res.data.stats;
  },
};
