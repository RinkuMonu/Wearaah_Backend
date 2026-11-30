
import mongoose from "mongoose";
import orderModal from "../../models/order.modal.js";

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

        const totalOrders = await orderModal.countDocuments(filter);

        const orders = await orderModal
            .find(filter)
            .populate("customerId", "name email mobile")
            .populate("sellerId")
            .populate("riderId")
            .sort({ createdAt: -1 })
            .skip((pageNumber - 1) * limitNumber)
            .limit(limitNumber);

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
    try {
        const { id } = req.params;
        const { orderStatus, cancelReason } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid order ID",
            });
        }

        if (!orderStatus) {
            return res.status(400).json({
                success: false,
                message: "Order status is required",
            });
        }

        if (!validOrderStatuses.includes(orderStatus)) {
            return res.status(400).json({
                success: false,
                message: "Invalid order status",
                validStatuses: validOrderStatuses,
            });
        }

        const order = await orderModal.findById(id);

        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Order not found",
            });
        }

        // Prevent changing an already delivered or cancelled order
        if (
            ["delivered", "cancelled", "returned"].includes(order.orderStatus)
        ) {
            return res.status(400).json({
                success: false,
                message: `Cannot update an order with status: ${order.orderStatus}`,
            });
        }

        order.orderStatus = orderStatus;

        if (orderStatus === "cancelled") {
            order.cancelReason = cancelReason || "Cancelled by admin";
        }

        if (orderStatus === "delivered") {
            order.deliveredAt = new Date();
        }

        if (orderStatus === "picked") {
            order.pickedAt = new Date();
        }

        if (orderStatus === "out_for_delivery") {
            order.outForDeliveryAt = new Date();
        }

        if (orderStatus === "accepted_by_seller") {
            order.acceptedAtbySeller = new Date();
        }

        if (orderStatus === "assigned_to_rider") {
            order.riderAssignedAt = new Date();
        }

        await order.save();

        return res.status(200).json({
            success: true,
            message: "Order status updated successfully",
            order,
        });
    } catch (error) {
        console.log("Update Order Status Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to update order status",
            error: error.message,
        });
    }
};
