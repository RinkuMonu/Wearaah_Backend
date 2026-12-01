
import express from "express";

import { protect } from "../../middlewares/auth.middleware.js";
import { isSuperAdmin } from "../../middlewares/role.middleware.js";

import {
    getAllOrders,
    getOrderById,
    updateOrderStatus,
} from "../../controllers/admin/admin.order.controller.js";

const router = express.Router();

// Get All Orders
router.get("/", protect, isSuperAdmin, getAllOrders);

// Get Single Order
router.get("/:id", protect, isSuperAdmin, getOrderById);

// Update Order Status
router.put("/:id/status", protect, isSuperAdmin, updateOrderStatus);

export default router;
