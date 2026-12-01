
import express from "express";

import { protect } from "../../middlewares/auth.middleware.js";
import { isSuperAdmin } from "../../middlewares/role.middleware.js";

import {
    getAdminDashboard,
} from "../../controllers/admin/admin.dashboard.controller.js";

const router = express.Router();

// Get Admin Dashboard Data
router.get("/", protect, isSuperAdmin, getAdminDashboard);

export default router;
