
import express from "express";

import { protect } from "../../middlewares/auth.middleware.js";
import { isSuperAdmin } from "../../middlewares/role.middleware.js";

import {
    adminLogin,
    getAdminProfile,
} from "../../controllers/admin/admin.auth.controller.js";

const router = express.Router();

// Admin Email and Password Login
router.post("/login", adminLogin);

// Admin Profile
router.get("/profile", protect, isSuperAdmin, getAdminProfile);

export default router;
