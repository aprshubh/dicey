import mongoose, { Schema } from 'mongoose';

const roomReportSchema = new Schema({
    roomId: { type: String, required: true },
    reporterId: { type: String, required: true },
    playerId: { type: String, required: true },
    messageId: String,
    messageText: String,
    reason: { type: String, required: true },
    status: { type: String, enum: ['open', 'reviewed'], default: 'open' },
    reviewedBy: String,
}, { timestamps: true });

roomReportSchema.index({ status: 1, createdAt: 1 });
roomReportSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

export const RoomReport = mongoose.model('RoomReport', roomReportSchema);
