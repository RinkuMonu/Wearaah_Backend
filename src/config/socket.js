import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import User from "../models/roleWiseModal/user.modal.js";

let io;
let adminNamespace;

export const initSocket = (server) => {
    io = new Server(server, {
        cors: {
            origin: true,
            methods: ["GET", "POST", "PATCH"],
            credentials: true
        },
    });

    adminNamespace = io.of("/admin");
    adminNamespace.use(async (socket, next) => {
        try {
            const token = socket.handshake.auth?.token;
            if (!token) throw new Error("Authentication required");

            const decoded = jwt.verify(token, process.env.JWT_SECRET);
            const admin = await User.findById(decoded.id)
                .select("_id role isActive forceLogout")
                .lean();

            if (
                !admin ||
                admin.role !== "superadmin" ||
                admin.isActive === false ||
                admin.forceLogout
            ) {
                throw new Error("Super Admin access required");
            }

            socket.data.adminId = admin._id.toString();
            return next();
        } catch {
            return next(new Error("Unauthorized"));
        }
    });

    adminNamespace.on("connection", (socket) => {
        socket.join(`admin:${socket.data.adminId}`);
    });

    io.on("connection", (socket) => {
        console.log("User connected:", socket.id);

        socket.on("join", (userId) => {
            if (!userId) return;

            socket.rooms.forEach((room) => {
                if (room !== socket.id) {
                    socket.leave(room);
                }
            });

            socket.join(userId);
            console.log(`User ${socket.id} joined room ${userId}`);
        });

        socket.on("disconnect", () => {
            console.log("User disconnected:", socket.id);
        });
    });
};

export const getIO = () => {
    if (!io) throw new Error("Socket not initialized");
    return io;
};

export const getAdminIO = () => {
    if (!adminNamespace) throw new Error("Admin Socket.IO namespace not initialized");
    return adminNamespace;
};