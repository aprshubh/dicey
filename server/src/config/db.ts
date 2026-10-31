import mongoose from "mongoose";


const connectDB = async (uri: string) => { 
    try {   
        const conn = await mongoose.connect(uri);
        console.log(`MongoDB Connected: ${conn.connection.host}`);
    } catch (error) {
        console.error(`Error: ${(error as Error).message}`);
        process.exit(1);
    }   
};
export default connectDB;