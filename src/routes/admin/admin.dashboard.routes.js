
import express from "express";

import { protect } from "../../middlewares/auth.middleware.js";
import { isSuperAdmin } from "../../middlewares/role.middleware.js";

import {
    getAdminDashboard,
    getAdminReports,
} from "../../controllers/admin/admin.dashboard.controller.js";

const router = express.Router();

// Admin Dashboard
router.get("/", protect, isSuperAdmin, getAdminDashboard);

// Admin Reports & Analytics
router.get("/reports", protect, isSuperAdmin, getAdminReports);

export default router;
