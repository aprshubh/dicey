import { randomUUID } from 'node:crypto';
import type { Socket } from 'node:net';

export const REALTIME_PATH = '/realtime';
export const MAX_FRAME_BYTES = 64 * 1024;
export const MAX_FRAGMENTS = 16;
export const MAX_CONNECTIONS_PER_USER = 1;
export const MAX_MESSAGES_PER_SECOND = 100;
export const SESSION_REPLACED_CLOSE_CODE = 4001;

export type JsonMessage = Record<string, unknown>;

export type Peer = {
    userId: string;
    authVersion: number | null;
    socket: Socket;
    rooms: Set<string>;
    connectionId: string;
    send: (message: JsonMessage) => void;
    close: (code?: number, reason?: string) => void;
};

export class WebSocketPeer implements Peer {
    public readonly rooms = new Set<string>();
    private buffer = Buffer.alloc(0);
    private fragmentChunks: Buffer[] | null = null;
    private fragmentBytes = 0;
    private closed = false;
    private closing = false;
    private messageWindowStartedAt = Date.now();
    private messagesInWindow = 0;
    public readonly connectionId = randomUUID();
    public onHeartbeat?: () => void;
    public onText?: (text: string) => void;
    public onClose?: () => void;

    public get isClosed(): boolean {
        return this.closed || this.closing || this.socket.destroyed;
    }

    constructor(
        public readonly userId: string,
        public readonly socket: Socket,
        public readonly authVersion: number | null = null,
    ) {
        socket.on('data', (chunk: Buffer) => this.consume(chunk));
        socket.on('close', () => this.finish());
        socket.on('error', () => this.finish());
        socket.setTimeout(75_000, () => this.close(1001, 'Idle connection'));
    }

    public send(message: JsonMessage): void {
        if (this.closed || this.closing || this.socket.destroyed) return;
        const payload = Buffer.from(JSON.stringify(message));
        if (payload.length > MAX_FRAME_BYTES) return;
        this.writeFrame(0x1, payload);
    }

    public close(code = 1000, reason = 'Connection closed'): void {
        if (this.closed || this.closing) return;
        this.closing = true;
        if (!this.socket.destroyed && this.socket.writableLength <= 512 * 1024) {
            const reasonBytes = Buffer.from(reason).subarray(0, 120);
            const payload = Buffer.alloc(2 + reasonBytes.length);
            payload.writeUInt16BE(code, 0);
            reasonBytes.copy(payload, 2);
            this.writeFrame(0x8, payload);
            this.socket.end();
        } else if (!this.socket.destroyed) {
            this.socket.destroy();
        }
        this.finish();
    }

    public consume(chunk: Buffer): void {
        if (this.closed || this.closing) return;
        this.buffer = Buffer.concat([this.buffer, chunk]);
        while (this.buffer.length >= 2) {
            const first = this.buffer[0];
            const second = this.buffer[1];
            const fin = (first & 0x80) !== 0;
            const reservedBits = first & 0x70;
            const opcode = first & 0x0f;
            const masked = (second & 0x80) !== 0;
            let length = second & 0x7f;
            let offset = 2;

            if (!masked || reservedBits !== 0) {
                this.close(1002, 'Invalid frame');
                return;
            }
            if (length === 126) {
                if (this.buffer.length < 4) return;
                length = this.buffer.readUInt16BE(2);
                offset = 4;
            } else if (length === 127) {
                if (this.buffer.length < 10) return;
                const extendedLength = this.buffer.readBigUInt64BE(2);
                if (extendedLength > BigInt(MAX_FRAME_BYTES)) {
                    this.close(1009, 'Message too large');
                    return;
                }
                length = Number(extendedLength);
                offset = 10;
            }
            if (length > MAX_FRAME_BYTES) {
                this.close(1009, 'Message too large');
                return;
            }
            const controlFrame = opcode >= 0x8;
            if (controlFrame && (!fin || length > 125)) {
                this.close(1002, 'Invalid control frame');
                return;
            }
            if (this.buffer.length < offset + 4 + length) return;

            const mask = this.buffer.subarray(offset, offset + 4);
            offset += 4;
            const payload = Buffer.from(this.buffer.subarray(offset, offset + length));
            for (let index = 0; index < payload.length; index += 1) {
                payload[index] ^= mask[index % 4];
            }
            this.buffer = this.buffer.subarray(offset + length);

            if (opcode === 0x8) {
                this.close();
                return;
            }
            if (opcode === 0x9) {
                this.onHeartbeat?.();
                this.writeFrame(0xA, payload);
                continue;
            }
            if (opcode === 0xA) continue;

            if (!this.allowMessage()) {
                this.close(1008, 'Message rate limit exceeded');
                return;
            }

            // Handle fragmented text frames (RFC 6455 section 5.4)
            let completePayload: Buffer | null = null;
            if (opcode === 0x1) {
                if (this.fragmentChunks !== null) {
                    this.close(1002, 'Unexpected new frame during fragmentation');
                    return;
                }
                if (fin) {
                    completePayload = payload;
                } else {
                    this.fragmentChunks = [payload];
                    this.fragmentBytes = payload.length;
                    continue;
                }
            } else if (opcode === 0x0) {
                if (this.fragmentChunks === null) {
                    this.close(1002, 'Unexpected continuation frame');
                    return;
                }
                if (this.fragmentChunks.length >= MAX_FRAGMENTS) {
                    this.close(1009, 'Too many message fragments');
                    return;
                }
                this.fragmentBytes += payload.length;
                if (this.fragmentBytes > MAX_FRAME_BYTES) {
                    this.close(1009, 'Message too large');
                    return;
                }
                this.fragmentChunks.push(payload);
                if (!fin) continue;
                completePayload = Buffer.concat(this.fragmentChunks, this.fragmentBytes);
                this.fragmentChunks = null;
                this.fragmentBytes = 0;
            } else {
                this.close(1003, 'Only text messages are supported');
                return;
            }

            this.onText?.(completePayload.toString('utf8'));
        }
    }

    private allowMessage(): boolean {
        const now = Date.now();
        if (now - this.messageWindowStartedAt >= 1_000) {
            this.messageWindowStartedAt = now;
            this.messagesInWindow = 0;
        }
        this.messagesInWindow += 1;
        return this.messagesInWindow <= MAX_MESSAGES_PER_SECOND;
    }

    private writeFrame(opcode: number, payload: Buffer): void {
        if (this.socket.destroyed) return;
        let header: Buffer;
        if (payload.length < 126) {
            header = Buffer.from([0x80 | opcode, payload.length]);
        } else if (payload.length <= 0xffff) {
            header = Buffer.alloc(4);
            header[0] = 0x80 | opcode;
            header[1] = 126;
            header.writeUInt16BE(payload.length, 2);
        } else {
            header = Buffer.alloc(10);
            header[0] = 0x80 | opcode;
            header[1] = 127;
            header.writeBigUInt64BE(BigInt(payload.length), 2);
        }
        const isControlFrame = opcode >= 0x8;
        if (!isControlFrame && this.socket.writableLength > 512 * 1024) {
            this.closing = true;
            this.finish();
            this.socket.destroy();
            return;
        }
        this.socket.write(Buffer.concat([header, payload]));
    }

    private finish(): void {
        if (this.closed) return;
        this.closed = true;
        this.closing = true;
        this.onClose?.();
    }
}
