import mongoose from "mongoose";
import dns from "node:dns";

const connectDB = async () => {
  try {
    try {
      dns.setServers(["8.8.8.8", "8.8.4.4"]);
    } catch (_) {}

    const uri = process.env.MONGO_URI;
    if (!uri) {
      throw new Error("MONGO_URI is not defined in environment variables");
    }

    await mongoose.connect(uri, {
      maxPoolSize: 20,
      minPoolSize: 5,
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      family: 4,
    });
    console.log("✅ MongoDB connected successfully to Atlas Cluster");
  } catch (error) {
    console.error("❌ MongoDB error:", error.message);
    process.exit(1);
  }
};

export default connectDB;
