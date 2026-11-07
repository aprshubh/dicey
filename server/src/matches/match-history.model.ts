import mongoose, { Schema } from 'mongoose';

const matchHistorySchema = new Schema({
    roomId: { type: String, required: true, unique: true, index: true },
    ownerId: { type: String, required: true, index: true },
    players: [{
        userId: { type: String, required: true },
        name: { type: String, required: true },
        color: { type: String, required: true },
    }],
    winnerId: { type: String, required: true, index: true },
    startedAt: { type: Date, required: true },
    completedAt: { type: Date, required: true, index: true },
    durationMs: { type: Number, required: true, min: 0 },
}, {
    timestamps: true,
    versionKey: false,
});

matchHistorySchema.index({ 'players.userId': 1, completedAt: -1 });
matchHistorySchema.index({ winnerId: 1, completedAt: -1 });

export const MatchHistory = mongoose.models.MatchHistory ||
    mongoose.model('MatchHistory', matchHistorySchema);

export default MatchHistory;
