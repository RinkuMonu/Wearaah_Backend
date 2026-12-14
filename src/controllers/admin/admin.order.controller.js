
import mongoose from "mongoose";
import orderModal from "../../models/order.modal.js";
import {
    emitAdminNotifications,
    notifyPaymentSucceeded,
    notifyRefundProcessed,
    notifyOrderStatusChanged,
    publishAdminNotificationSafely,
} from "../../service/adminNotification.service.js";
import { restoreOrderInventory } from "../../service/inventoryNotification.service.js";

// All valid order statuses
const validOrderStatuses = [
    "pending",
    "placed",
    "accepted_by_seller",
    "packed",
    "ready_for_pickup",
    "assigned_to_rider",
    "picked",
    "out_for_delivery",
    "delivered",
    "shipped",
    "cancelled",
    "returned",
];

// ======================================
// GET ALL ORDERS
// ======================================
export const getAllOrders = async (req, res) => {
    try {
        const {
            page = 1,
            limit = 10,
            orderStatus,
            paymentStatus,
            search,
        } = req.query;

        const pageNumber = Math.max(1, Number(page) || 1);
        const limitNumber = Math.min(100, Math.max(1, Number(limit) || 10));

        const filter = {};

        // Filter by order status
        if (orderStatus) {
            if (!validOrderStatuses.includes(orderStatus)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid order status",
                });
            }

            filter.orderStatus = orderStatus;
        }

        // Filter by payment status
        if (paymentStatus) {
            const validPaymentStatuses = [
                "pending",
                "paid",
                "refunded",
                "failed",
            ];

            if (!validPaymentStatuses.includes(paymentStatus)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid payment status",
                });
            }

            filter.paymentStatus = paymentStatus;
        }

        // Search by order number
        if (search) {
            filter.orderNumber = {
                $regex: search.trim(),
                $options: "i",
            };
        }

        const [totalOrders, orders] = await Promise.all([
            orderModal.countDocuments(filter),
            orderModal
                .find(filter)
                .populate("customerId", "name email mobile")
                .populate("sellerId", "sellerName shopName")
                .populate("riderId", "name phone")
                .sort({ createdAt: -1 })
                .skip((pageNumber - 1) * limitNumber)
                .limit(limitNumber)
                .lean(),
        ]);

        return res.status(200).json({
            success: true,
            message: "Orders fetched successfully",
            totalOrders,
            currentPage: pageNumber,
            totalPages: Math.ceil(totalOrders / limitNumber),
            orders,
        });
    } catch (error) {
        console.log("Get All Orders Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch orders",
            error: error.message,
        });
    }
};

// ======================================
// GET SINGLE ORDER
// ======================================
export const getOrderById = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid order ID",
            });
        }

        const order = await orderModal
            .findById(id)
            .populate("customerId", "name email mobile")
            .populate("sellerId")
            .populate("sellerUserId", "name email mobile")
            .populate("riderId")
            .populate("riderUserId", "name email mobile")
            .populate("items.productId")
            .populate("items.variantId");

        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Order not found",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Order details fetched successfully",
            order,
        });
    } catch (error) {
        console.log("Get Order By ID Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch order details",
            error: error.message,
        });
    }
};

// ======================================
// UPDATE ORDER STATUS
// ======================================
export const updateOrderStatus = async (req, res) => {
    let session;
    try {
        const { id } = req.params;
        const {
            orderStatus,
            paymentStatus,
            carrier,
            trackingNumber,
            cancelReason,
            refundAmount,
        } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid order ID",
            });
        }

        if (!orderStatus && !paymentStatus && carrier === undefined && trackingNumber === undefined) {
            return res.status(400).json({
                success: false,
                message: "Order status or payment status is required",
            });
        }

        if (orderStatus && !validOrderStatuses.includes(orderStatus)) {
            return res.status(400).json({
                success: false,
                message: "Invalid order status",
                validStatuses: validOrderStatuses,
            });
        }

        const validPaymentStatuses = ["pending", "paid", "refunded", "failed"];
        if (paymentStatus && !validPaymentStatuses.includes(paymentStatus)) {
            return res.status(400).json({
                success: false,
                message: "Invalid payment status",
                validPaymentStatuses,
            });
        }

        session = await mongoose.startSession();
        session.startTransaction();
        const order = await orderModal.findById(id).session(session);

        if (!order) {
            await session.abortTransaction();
            await session.endSession();
            session = null;
            return res.status(404).json({
                success: false,
                message: "Order not found",
            });
        }

        const previousOrderStatus = order.orderStatus;
        const previousPaymentStatus = order.paymentStatus;

        if (orderStatus) {
            order.orderStatus = orderStatus;

            if (orderStatus === "cancelled") {
                order.cancelReason = cancelReason || order.cancelReason || "Cancelled by admin";
            }

            if (orderStatus === "delivered") {
                order.deliveredAt = order.deliveredAt || new Date();
                if (order.paymentMethod === "COD" && order.paymentStatus === "pending") {
                    order.paymentStatus = "paid";
                    order.isPaid = true;
                    order.paidAt = order.paidAt || new Date();
                }
            }

            if (orderStatus === "picked") {
                order.pickedAt = order.pickedAt || new Date();
            }

            if (orderStatus === "out_for_delivery") {
                order.outForDeliveryAt = order.outForDeliveryAt || new Date();
            }

            if (orderStatus === "accepted_by_seller") {
                order.acceptedAtbySeller = order.acceptedAtbySeller || new Date();
            }

            if (orderStatus === "assigned_to_rider") {
                order.riderAssignedAt = order.riderAssignedAt || new Date();
            }
        }

        if (paymentStatus) {
            order.paymentStatus = paymentStatus;
            if (paymentStatus === "paid") {
                order.isPaid = true;
                order.paidAt = order.paidAt || new Date();
            } else if (paymentStatus === "refunded") {
                order.refundStatus = "completed";
                order.refundedAt = order.refundedAt || new Date();
                order.settlementStatus = "refunded";
                if (refundAmount !== undefined) {
                    order.refundAmount = Number(refundAmount) || 0;
                }
                if (cancelReason) {
                    order.cancelReason = cancelReason;
                }
            } else if (paymentStatus === "pending" || paymentStatus === "failed") {
                order.isPaid = false;
            }
        }

        if (carrier !== undefined) {
            order.carrier = String(carrier).trim();
        }

        if (trackingNumber !== undefined) {
            order.trackingNumber = String(trackingNumber).trim();
        }

        await order.save({ session });

        let stockNotificationDocs = [];
        if (
            orderStatus &&
            ["cancelled", "returned"].includes(orderStatus) &&
            previousOrderStatus !== orderStatus
        ) {
            stockNotificationDocs = await restoreOrderInventory(order, session);
        }

        await session.commitTransaction();
        await session.endSession();
        session = null;

        if (stockNotificationDocs.length > 0) {
            await publishAdminNotificationSafely(
                `inventory after ${orderStatus} order ${order.orderNumber}`,
                () => emitAdminNotifications(stockNotificationDocs)
            );
        }

        await publishAdminNotificationSafely(
            `admin order status ${order.orderNumber}`,
            () => notifyOrderStatusChanged(order, previousOrderStatus, order.orderStatus)
        );

        if (
            previousPaymentStatus !== "paid" &&
            order.paymentStatus === "paid"
        ) {
            await publishAdminNotificationSafely(
                `payment ${order.orderNumber}`,
                () => notifyPaymentSucceeded(order)
            );
        }

        if (
            previousPaymentStatus !== "refunded" &&
            order.paymentStatus === "refunded"
        ) {
            await publishAdminNotificationSafely(
                `refund ${order.orderNumber}`,
                () => notifyRefundProcessed(order)
            );
        }

        return res.status(200).json({
            success: true,
            message: "Order updated successfully",
            order,
        });
    } catch (error) {
        if (session?.inTransaction()) {
            await session.abortTransaction();
        }
        if (session) {
            await session.endSession();
        }
        console.log("Update Order Status Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to update order status",
            error: error.message,
        });
    }
};
