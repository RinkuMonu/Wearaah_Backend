
import express from "express";

import { protect } from "../../middlewares/auth.middleware.js";
import { isSuperAdmin } from "../../middlewares/role.middleware.js";

import {
    adminLogin,
    adminGoogleLogin,
    getAdminProfile,
} from "../../controllers/admin/admin.auth.controller.js";

const router = express.Router();

// Email and Password Login
router.post("/login", adminLogin);

// Google Login
router.post("/google", adminGoogleLogin);

// Admin Profile
router.get("/profile", protect, isSuperAdmin, getAdminProfile);

export default router;
