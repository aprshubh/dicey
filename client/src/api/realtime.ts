import { request } from './client.ts';
import { syncServerClock } from './rooms.ts';
import type { RoomInviteEntry } from './friends.ts';
import type { ChatMessage, RealtimeConnectionStatus, RoomDocument } from '../types.ts';

interface TicketResponse {
  success: boolean;
  data: {
    ticket: string;
    expiresIn: number;
    websocketPath: string;
  };
}

export type RealtimeEvent = {
  type: string;
  roomId?: string;
  room?: RoomDocument;
  userId?: string;
  fromUserId?: string;
  targetUserId?: string;
  micOn?: boolean;
  joined?: boolean;
  payload?: Record<string, unknown>;
  status?: 'online' | 'offline' | string;
  code?: string;
  message?: string;
  timestamp?: number;
  serverTime?: string;
  connectionStatus?: RealtimeConnectionStatus;
  latencyMs?: number | null;
  chatMessage?: ChatMessage;
  messages?: ChatMessage[];
  invite?: RoomInviteEntry;
};

export type RealtimeListener = (event: RealtimeEvent) => void;

class RealtimeClient {
  private static readonly MAX_CACHED_CHAT_ROOMS = 10;
  private socket: WebSocket | null = null;
  private pingTimer: number | null = null;
  private listeners: Set<RealtimeListener> = new Set();
  private currentRoomId: string | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempt = 0;
  private connectionGeneration = 0;
  private shouldReconnect = false;
  private lastPingSentAt: number | null = null;
  private connectionStatus: RealtimeConnectionStatus = 'disconnected';
  private latencyMs: number | null = null;
  private chatHistoryByRoom = new Map<string, ChatMessage[]>();

  getConnectionStatus(): RealtimeConnectionStatus {
    return this.connectionStatus;
  }

  getCachedChatHistory(roomId: string): ChatMessage[] | null {
    return this.chatHistoryByRoom.get(roomId) ?? null;
  }

  private setCachedChatHistory(roomId: string, messages: ChatMessage[]) {
    if (this.chatHistoryByRoom.has(roomId)) {
      this.chatHistoryByRoom.delete(roomId);
    }
    this.chatHistoryByRoom.set(roomId, messages.slice(-50));
    while (this.chatHistoryByRoom.size > RealtimeClient.MAX_CACHED_CHAT_ROOMS) {
      const oldestKey = this.chatHistoryByRoom.keys().next().value;
      if (oldestKey === undefined) break;
      this.chatHistoryByRoom.delete(oldestKey);
    }
  }

  private emit(event: RealtimeEvent) {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  private setConnectionStatus(status: RealtimeConnectionStatus) {
    this.connectionStatus = status;
    this.emit({
      type: 'connection:status',
      connectionStatus: status,
      latencyMs: this.latencyMs,
    });
  }

  async connect(roomId?: string): Promise<void> {
    this.disconnect();
    if (roomId) this.currentRoomId = roomId;
    this.shouldReconnect = true;
    this.reconnectAttempt = 0;
    const generation = this.connectionGeneration;
    this.setConnectionStatus('connecting');
    try {
      await this.openConnection(generation);
    } catch {
      if (this.shouldReconnect && this.connectionGeneration === generation) {
        this.setConnectionStatus('reconnecting');
        this.scheduleReconnect(generation);
      }
    }
  }

  reconnectNow(): void {
    if (!this.shouldReconnect || !this.currentRoomId) return;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.connectionGeneration += 1;
    this.stopPing();
    if (this.socket) {
      const prev = this.socket;
      this.socket = null;
      prev.close();
    }
    this.reconnectAttempt = 0;
    const generation = this.connectionGeneration;
    this.setConnectionStatus('connecting');
    void this.openConnection(generation).catch(() => {
      if (this.shouldReconnect && this.connectionGeneration === generation) {
        this.setConnectionStatus('reconnecting');
        this.scheduleReconnect(generation);
      }
    });
  }

  private async openConnection(generation: number): Promise<void> {
    if (!this.shouldReconnect || this.connectionGeneration !== generation) return;
    const res = await request<TicketResponse>('/realtime/ticket', { method: 'POST' });
    if (!this.shouldReconnect || this.connectionGeneration !== generation) return;
    const ticket = res.data.ticket;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/realtime?ticket=${encodeURIComponent(ticket)}`;

    const socket = new WebSocket(wsUrl);
    this.socket = socket;

    socket.onopen = () => {
      if (this.socket !== socket || this.connectionGeneration !== generation) return;
      this.reconnectAttempt = 0;
      this.setConnectionStatus('connected');
      this.startPing();
      if (this.currentRoomId) {
        this.subscribe(this.currentRoomId);
      }
    };

    socket.onmessage = (event) => {
      if (this.socket !== socket) return;
      try {
        const data = JSON.parse(event.data) as RealtimeEvent;
        if (data.serverTime) {
          syncServerClock(data.serverTime);
        }
        if (data.type === 'room:chat-history' && data.roomId && Array.isArray(data.messages)) {
          this.setCachedChatHistory(data.roomId, data.messages);
        } else if (data.type === 'room:chat' && data.roomId && data.chatMessage) {
          const prev = this.chatHistoryByRoom.get(data.roomId) ?? [];
          if (!prev.some((m) => m.id === data.chatMessage!.id)) {
            this.setCachedChatHistory(data.roomId, [...prev, data.chatMessage]);
          }
        }
        if (data.type === 'pong' && this.lastPingSentAt !== null) {
          this.latencyMs = Math.max(1, Math.round(performance.now() - this.lastPingSentAt));
          this.lastPingSentAt = null;
          this.emit({
            type: 'connection:status',
            connectionStatus: this.connectionStatus,
            latencyMs: this.latencyMs,
          });
        }
        this.emit(data);
      } catch {
        // ignore non-json
      }
    };

    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.stopPing();
      if (this.shouldReconnect && this.connectionGeneration === generation) {
        this.setConnectionStatus('reconnecting');
        this.scheduleReconnect(generation);
      } else {
        this.setConnectionStatus('disconnected');
      }
    };

    socket.onerror = () => {
      this.stopPing();
    };
  }

  private scheduleReconnect(generation: number) {
    if (this.reconnectTimer !== null || !this.shouldReconnect || this.connectionGeneration !== generation) {
      return;
    }
    const delayMs = Math.min(15000, Math.round(1500 * Math.pow(1.5, this.reconnectAttempt)));
    this.reconnectAttempt += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.shouldReconnect || this.connectionGeneration !== generation) return;
      void this.openConnection(generation).catch(() => {
        if (this.shouldReconnect && this.connectionGeneration === generation) {
          this.setConnectionStatus('reconnecting');
          this.scheduleReconnect(generation);
        }
      });
    }, delayMs);
  }

  subscribe(roomId: string) {
    this.currentRoomId = roomId;
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ type: 'room:subscribe', roomId }));
    }
  }

  sendChatMessage(roomId: string, text: string): boolean {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ type: 'room:chat', roomId, text }));
      return true;
    }
    return false;
  }

  sendVoiceState(roomId: string, micOn: boolean, joined = true): boolean {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ type: 'voice:state', roomId, micOn, joined }));
      return true;
    }
    return false;
  }

  sendVoiceSyncRequest(roomId: string): boolean {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ type: 'voice:sync-request', roomId }));
      return true;
    }
    return false;
  }

  sendVoiceSignal(
    type: 'voice:offer' | 'voice:answer' | 'voice:ice',
    roomId: string,
    targetUserId: string,
    payload: Record<string, unknown>,
  ): boolean {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ type, roomId, targetUserId, payload }));
      return true;
    }
    return false;
  }

  addListener(listener: RealtimeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  sendPingNow() {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.lastPingSentAt = performance.now();
      this.socket.send(JSON.stringify({ type: 'ping' }));
    }
  }

  private startPing() {
    this.stopPing();
    this.sendPingNow();
    this.pingTimer = window.setInterval(() => {
      this.sendPingNow();
    }, 20000);
  }

  private stopPing() {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.lastPingSentAt = null;
  }

  disconnect() {
    this.connectionGeneration += 1;
    this.shouldReconnect = false;
    this.reconnectAttempt = 0;
    this.stopPing();
    this.latencyMs = null;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
    this.currentRoomId = null;
    this.chatHistoryByRoom.clear();
    this.setConnectionStatus('disconnected');
  }
}

export const realtimeClient = new RealtimeClient();
