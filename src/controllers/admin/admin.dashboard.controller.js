
import userModal from "../../models/roleWiseModal/user.modal.js";
import productModal from "../../models/product.model.js";
import orderModal from "../../models/order.modal.js";

// ======================================
// ADMIN DASHBOARD
// ======================================
export const getAdminDashboard = async (req, res) => {
    try {
        // 1. USER STATISTICS
        const [
            totalUsers,
            totalCustomers,
            totalSellers,
            totalDeliveryPartners,
            activeUsers,
            inactiveUsers,
        ] = await Promise.all([
            userModal.countDocuments({
                role: { $in: ["customer", "seller", "delivery_partner"] },
            }),

            userModal.countDocuments({ role: "customer" }),

            userModal.countDocuments({ role: "seller" }),

            userModal.countDocuments({ role: "delivery_partner" }),

            userModal.countDocuments({
                role: { $in: ["customer", "seller", "delivery_partner"] },
                isActive: true,
            }),

            userModal.countDocuments({
                role: { $in: ["customer", "seller", "delivery_partner"] },
                isActive: false,
            }),
        ]);

        // 2. PRODUCT STATISTICS
        const [
            totalProducts,
            approvedProducts,
            pendingProducts,
            rejectedProducts,
            activeProducts,
        ] = await Promise.all([
            productModal.countDocuments(),

            productModal.countDocuments({ status: "approved" }),

            productModal.countDocuments({ status: "pending" }),

            productModal.countDocuments({ status: "rejected" }),

            productModal.countDocuments({ isActive: true }),
        ]);

        // 3. ORDER STATISTICS
        const [
            totalOrders,
            pendingOrders,
            placedOrders,
            deliveredOrders,
            cancelledOrders,
            returnedOrders,
        ] = await Promise.all([
            orderModal.countDocuments(),

            orderModal.countDocuments({ orderStatus: "pending" }),

            orderModal.countDocuments({ orderStatus: "placed" }),

            orderModal.countDocuments({ orderStatus: "delivered" }),

            orderModal.countDocuments({ orderStatus: "cancelled" }),

            orderModal.countDocuments({ orderStatus: "returned" }),
        ]);

        // 4. PAYMENT STATISTICS
        const [
            paidOrders,
            unpaidOrders,
            refundedOrders,
            revenueResult,
        ] = await Promise.all([
            orderModal.countDocuments({ paymentStatus: "paid" }),

            orderModal.countDocuments({ paymentStatus: "pending" }),

            orderModal.countDocuments({ paymentStatus: "refunded" }),

            orderModal.aggregate([
                {
                    $match: {
                        paymentStatus: "paid",
                        isPaid: true,
                    },
                },
                {
                    $group: {
                        _id: null,
                        totalRevenue: { $sum: "$gatewayAmount" },
                    },
                },
            ]),
        ]);

        const totalRevenue = revenueResult[0]?.totalRevenue || 0;

        // 5. RECENT ORDERS
        const recentOrders = await orderModal
            .find()
            .populate("customerId", "name email mobile")
            .populate("sellerId")
            .sort({ createdAt: -1 })
            .limit(5);

        // 6. RECENT USERS
        const recentUsers = await userModal
            .find({
                role: { $in: ["customer", "seller", "delivery_partner"] },
            })
            .select("-password")
            .sort({ createdAt: -1 })
            .limit(5);

        // 7. PRODUCT STATUS SUMMARY
        const productStatusSummary = {
            total: totalProducts,
            approved: approvedProducts,
            pending: pendingProducts,
            rejected: rejectedProducts,
            active: activeProducts,
        };

        // 8. ORDER STATUS SUMMARY
        const orderStatusSummary = {
            total: totalOrders,
            pending: pendingOrders,
            placed: placedOrders,
            delivered: deliveredOrders,
            cancelled: cancelledOrders,
            returned: returnedOrders,
        };

        // 9. USER SUMMARY
        const userSummary = {
            total: totalUsers,
            customers: totalCustomers,
            sellers: totalSellers,
            deliveryPartners: totalDeliveryPartners,
            active: activeUsers,
            inactive: inactiveUsers,
        };

        // 10. PAYMENT SUMMARY
        const paymentSummary = {
            paid: paidOrders,
            pending: unpaidOrders,
            refunded: refundedOrders,
            totalRevenue,
        };

        return res.status(200).json({
            success: true,
            message: "Admin dashboard data fetched successfully",

            dashboard: {
                users: userSummary,
                products: productStatusSummary,
                orders: orderStatusSummary,
                payments: paymentSummary,
                recentOrders,
                recentUsers,
            },
        });

    } catch (error) {
        console.log("Admin Dashboard Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch admin dashboard",
            error: error.message,
        });
    }
};
