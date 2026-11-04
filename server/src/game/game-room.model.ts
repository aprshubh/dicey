import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import { PLAYER_COLORS, type LudoRules, type PlayerColor } from '../game-engine/index.js';

export type RoomVisibility = 'public' | 'private';
export type RoomStatus = 'waiting' | 'active' | 'completed' | 'closed';

export interface IGameRoomPlayer {
    userId: Types.ObjectId;
    color: PlayerColor;
    joinedAt: Date;
}

export interface IGameRoom {
    code: string;
    ownerId: Types.ObjectId;
    visibility: RoomVisibility;
    maxPlayers: 2 | 3 | 4;
    status: RoomStatus;
    rules: LudoRules;
    players: IGameRoomPlayer[];
    createdAt: Date;
    updatedAt: Date;
    expiresAt: Date;
}

const playerSchema = new Schema<IGameRoomPlayer>({
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    color: { type: String, enum: PLAYER_COLORS, required: true },
    joinedAt: { type: Date, default: Date.now },
}, { _id: false });

const roomSchema = new Schema<IGameRoom>({
    code: { type: String, required: true, unique: true, uppercase: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    visibility: { type: String, enum: ['public', 'private'], required: true, default: 'private' },
    maxPlayers: { type: Number, enum: [2, 3, 4], required: true, default: 4 },
    status: { type: String, enum: ['waiting', 'active', 'completed', 'closed'], required: true, default: 'waiting', index: true },
    rules: { type: Schema.Types.Mixed, required: true },
    players: { type: [playerSchema], default: [] },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
}, {
    timestamps: true,
    optimisticConcurrency: true,
    versionKey: '__v',
});

roomSchema.index({ visibility: 1, status: 1, createdAt: -1 });
roomSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type GameRoomDocument = HydratedDocument<IGameRoom>;
const GameRoom: Model<IGameRoom> = mongoose.models.GameRoom
    || mongoose.model<IGameRoom>('GameRoom', roomSchema);

export default GameRoom;
