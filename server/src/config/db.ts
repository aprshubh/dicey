import mongoose from 'mongoose';

const connectDB = async (uri: string): Promise<void> => {
    try {
        await mongoose.connect(uri, {
            serverSelectionTimeoutMS: 10_000,
            connectTimeoutMS: 10_000,
            maxPoolSize: 10,
            minPoolSize: 0,
        });
        console.log(`MongoDB connected: ${mongoose.connection.name}`);
    } catch (error) {
        throw new Error('MongoDB connection failed', { cause: error });
    }
};

export default connectDB;
