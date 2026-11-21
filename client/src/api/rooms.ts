import { request } from './client.js';
import type { RoomDocument, UserMatchStats } from '../types.js';

interface RoomResponse {
  success: boolean;
  data: {
    room: RoomDocument;
  };
}

export const roomsApi = {
  async createRoom(options: { maxPlayers?: number; isPrivate?: boolean } = {}) {
    const res = await request<RoomResponse>('/rooms', {
      method: 'POST',
      body: JSON.stringify(options),
    });
    return res.data.room;
  },

  async joinRoom(code: string) {
    const res = await request<RoomResponse>('/rooms/join', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
    return res.data.room;
  },

  async getRoom(roomId: string) {
    const res = await request<RoomResponse>(`/rooms/${roomId}`);
    return res.data.room;
  },

  async startRoom(roomId: string) {
    const res = await request<RoomResponse>(`/rooms/${roomId}/start`, {
      method: 'POST',
    });
    return res.data.room;
  },

  async rollDice(roomId: string, expectedRevision: number) {
    const res = await request<RoomResponse>(`/rooms/${roomId}/roll`, {
      method: 'POST',
      body: JSON.stringify({ expectedRevision }),
    });
    return res.data.room;
  },

  async moveToken(roomId: string, tokenId: string, expectedRevision: number) {
    const res = await request<RoomResponse>(`/rooms/${roomId}/moves`, {
      method: 'POST',
      body: JSON.stringify({ tokenId, expectedRevision }),
    });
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
