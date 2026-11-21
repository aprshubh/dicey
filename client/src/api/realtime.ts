import { request } from './client.js';
import type { RealtimeConnectionStatus, RoomDocument } from '../types.js';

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
  status?: 'online' | 'offline' | string;
  code?: string;
  message?: string;
  timestamp?: number;
  connectionStatus?: RealtimeConnectionStatus;
  latencyMs?: number | null;
};

export type RealtimeListener = (event: RealtimeEvent) => void;

class RealtimeClient {
  private socket: WebSocket | null = null;
  private pingTimer: number | null = null;
  private listeners: Set<RealtimeListener> = new Set();
  private currentRoomId: string | null = null;
  private reconnectTimer: number | null = null;
  private shouldReconnect = false;
  private lastPingSentAt: number | null = null;
  private connectionStatus: RealtimeConnectionStatus = 'disconnected';
  private latencyMs: number | null = null;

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
    this.setConnectionStatus('connecting');
    await this.openConnection();
  }

  private async openConnection(): Promise<void> {
    if (!this.shouldReconnect) return;
    const res = await request<TicketResponse>('/realtime/ticket', { method: 'POST' });
    if (!this.shouldReconnect) return;
    const ticket = res.data.ticket;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/realtime?ticket=${encodeURIComponent(ticket)}`;

    const socket = new WebSocket(wsUrl);
    this.socket = socket;

    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.setConnectionStatus('connected');
      this.startPing();
      if (this.currentRoomId) {
        this.subscribe(this.currentRoomId);
      }
    };

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as RealtimeEvent;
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
      if (this.shouldReconnect) {
        this.setConnectionStatus('reconnecting');
        this.scheduleReconnect();
      } else {
        this.setConnectionStatus('disconnected');
      }
    };

    socket.onerror = () => {
      this.stopPing();
    };
  }

  private scheduleReconnect() {
    if (this.reconnectTimer !== null || !this.shouldReconnect) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      void this.openConnection().catch(() => this.scheduleReconnect());
    }, 1800);
  }

  subscribe(roomId: string) {
    this.currentRoomId = roomId;
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ type: 'room:subscribe', roomId }));
    }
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
    this.shouldReconnect = false;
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
    this.setConnectionStatus('disconnected');
  }
}

export const realtimeClient = new RealtimeClient();
