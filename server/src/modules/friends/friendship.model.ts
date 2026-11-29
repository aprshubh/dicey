import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export type FriendshipStatus = 'pending' | 'accepted';

export interface IFriendshipDocument extends Document {
    _id: Types.ObjectId;
    requester: Types.ObjectId;
    recipient: Types.ObjectId;
    pairKey: string;
    status: FriendshipStatus;
    createdAt: Date;
    updatedAt: Date;
}

type IFriendshipModel = Model<IFriendshipDocument>;

const friendshipSchema = new Schema<IFriendshipDocument, IFriendshipModel>(
    {
        requester: {
            type: Schema.Types.ObjectId,
            ref: 'User',
            required: true,
            index: true,
        },
        recipient: {
            type: Schema.Types.ObjectId,
            ref: 'User',
            required: true,
            index: true,
        },
        pairKey: {
            type: String,
            required: true,
            unique: true,
        },
        status: {
            type: String,
            enum: ['pending', 'accepted'],
            default: 'pending',
            index: true,
        },
    },
    {
        timestamps: true,
    },
);

friendshipSchema.index({ requester: 1, status: 1 });
friendshipSchema.index({ recipient: 1, status: 1 });

export const makeFriendPairKey = (userA: string, userB: string): string =>
    userA < userB ? `${userA}:${userB}` : `${userB}:${userA}`;

export const Friendship = mongoose.model<IFriendshipDocument, IFriendshipModel>(
    'Friendship',
    friendshipSchema,
);

export default Friendship;
