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
  getMyTransactions
} from "../controllers/order.controller.js";
import { protect } from "../middlewares/auth.middleware.js";
import { isBothRole, isSeller, isSuperAdmin } from "../middlewares/role.middleware.js";
import {
  updateOrderStatus
} from "../controllers/order.controller.js";

const router = express.Router();

// User
router.post("/", protect, createOrder);
router.post("/paymentCallback", paymentCallback);
router.get("/paymentCallback", paymentCallback);
router.post("/cancelorder/:id", protect, cancelOrder);
router.get("/my", protect, getOrders); // for web app customer
router.get("/my-transactions", protect, getMyTransactions); // customer payment transactions & purchase summary
router.get("/myAll", protect, isBothRole, getAllOrders); // admin and seller
// seller get unseen order//
router.get("/unseen", protect, isBothRole, getUnseenOrders);
// get order by id?
// seller route
router.put("/mark-seen", protect, markOrdersSeen);
router.put("/offlinePurchase", protect, OfflinePurchaseInvoiceGen);
router.patch("/seller/accept/:orderId", protect, acceptOrderBySeller)
router.patch(
  "/:orderId/status",
  protect,
  updateOrderStatus
);

// admin route
router.get("/:id", protect, getOrderById);
router.delete("/:id", protect, isSuperAdmin, deleteOrder);

export default router;
