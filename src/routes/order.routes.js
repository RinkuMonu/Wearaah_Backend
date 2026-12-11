
import express from "express";

import {
  createOrder,
  getOrderById,
  deleteOrder,
  OfflinePurchaseInvoiceGen,
  getOrders,
  acceptOrderBySeller,
  getUnseenOrders,
  markOrdersSeen,
  getAllOrders,
  cancelOrder,
  paymentCallback,
  getMyTransactions,
  checkSellerDebug,
  updateOrderStatus,
  repairProductSeller
} from "../controllers/order.controller.js";

import { protect } from "../middlewares/auth.middleware.js";

import {
  isBothRole,
  isSuperAdmin
} from "../middlewares/role.middleware.js";

const router = express.Router();

router.get("/debug-seller", protect, isSuperAdmin, checkSellerDebug);

router.patch(
  "/repair-product-seller",
  protect,
  isSuperAdmin,
  repairProductSeller
);

router.post("/", protect, createOrder);
router.post("/paymentCallback", paymentCallback);
router.get("/paymentCallback", paymentCallback);
router.post("/cancelorder/:id", protect, cancelOrder);
router.get("/my", protect, getOrders); // for web app customer
router.get("/my-transactions", protect, getMyTransactions); // customer payment transactions & purchase summary
router.get("/myAll", protect, isBothRole, getAllOrders); // admin and seller
// seller get unseen order//
router.get("/unseen", protect, isBothRole, getUnseenOrders);
router.put("/mark-seen", protect, markOrdersSeen);
router.put("/offlinePurchase", protect, OfflinePurchaseInvoiceGen);
router.patch("/seller/accept/:orderId", protect, acceptOrderBySeller);
router.patch("/:orderId/status", protect, updateOrderStatus);

router.get("/:id", protect, getOrderById);
router.delete("/:id", protect, isSuperAdmin, deleteOrder);

export default router;
