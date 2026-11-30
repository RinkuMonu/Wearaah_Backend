
import express from "express";

import { protect } from "../../middlewares/auth.middleware.js";
import { isSuperAdmin } from "../../middlewares/role.middleware.js";

import {
    getAllUsers,
    getUserById,
    createUser,
    updateUser,
    updateUserStatus,
    deleteUser,
} from "../../controllers/admin/admin.user.controller.js";

const router = express.Router();

// Get All Users
router.get("/", protect, isSuperAdmin, getAllUsers);

// Get Single User
router.get("/:id", protect, isSuperAdmin, getUserById);

// Create New User
router.post("/", protect, isSuperAdmin, createUser);

// Update User
router.put("/:id", protect, isSuperAdmin, updateUser);

// Activate / Deactivate User
router.put("/:id/status", protect, isSuperAdmin, updateUserStatus);

// Delete User (Soft Delete)
router.delete("/:id", protect, isSuperAdmin, deleteUser);

export default router;
