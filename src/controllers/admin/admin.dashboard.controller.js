
import userModal from "../../models/roleWiseModal/user.modal.js";
import productModal from "../../models/product.model.js";
import orderModal from "../../models/order.modal.js";
import productVariantModal from "../../models/productVariant.model.js";

// ======================================
// DATE RANGE HELPER
// ======================================
const getDateRange = (period, query = {}) => {
    const endDate = query.endDate
        ? new Date(`${query.endDate}T23:59:59.999Z`)
        : new Date();

    let startDate;

    if (query.startDate) {
        startDate = new Date(`${query.startDate}T00:00:00.000Z`);
    } else {
        startDate = new Date(endDate);

        const days = {
            "7d": 7,
            "30d": 30,
            "90d": 90,
            "12m": 365,
        }[period] || 7;

        startDate.setUTCDate(startDate.getUTCDate() - (days - 1));
        startDate.setUTCHours(0, 0, 0, 0);
    }

    if (
        Number.isNaN(startDate.getTime()) ||
        Number.isNaN(endDate.getTime()) ||
        startDate > endDate
    ) {
        throw new Error("Invalid date range");
    }

    const days = Math.ceil(
        (endDate.getTime() - startDate.getTime()) / 86400000
    ) + 1;

    if (days > 366) {
        throw new Error("Date range cannot exceed 366 days");
    }

    return { startDate, endDate, days };
};

// ======================================
// ADMIN DASHBOARD
// ======================================
export const getAdminDashboard = async (req, res) => {
    try {
        const period = req.query.period || "7d";

        const { startDate, endDate, days } = getDateRange(
            period,
            req.query
        );

        const dateFilter = {
            createdAt: {
                $gte: startDate,
                $lte: endDate,
            },
        };

        const paidOrderFilter = {
            ...dateFilter,
            paymentStatus: "paid",
            isPaid: true,
        };

        // ======================================
        // 1. USER STATISTICS
        // ======================================
        const [
            totalUsers,
            totalCustomers,
            totalSellers,
            totalDeliveryPartners,
            activeUsers,
            inactiveUsers,
            newCustomers,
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

            userModal.countDocuments({
                role: "customer",
                ...dateFilter,
            }),
        ]);

        // ======================================
        // 2. PRODUCT STATISTICS
        // ======================================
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

            productModal.countDocuments({
                status: "approved",
                isActive: true,
            }),
        ]);

        // ======================================
        // 3. ORDER STATISTICS
        // ======================================
        const [
            totalOrders,
            pendingOrders,
            placedOrders,
            processingOrders,
            shippedOrders,
            deliveredOrders,
            cancelledOrders,
            returnedOrders,
        ] = await Promise.all([
            orderModal.countDocuments(dateFilter),

            orderModal.countDocuments({
                ...dateFilter,
                orderStatus: "pending",
            }),

            orderModal.countDocuments({
                ...dateFilter,
                orderStatus: "placed",
            }),

            orderModal.countDocuments({
                ...dateFilter,
                orderStatus: {
                    $in: [
                        "accepted_by_seller",
                        "packed",
                        "ready_for_pickup",
                        "assigned_to_rider",
                        "picked",
                    ],
                },
            }),

            orderModal.countDocuments({
                ...dateFilter,
                orderStatus: {
                    $in: ["shipped", "out_for_delivery"],
                },
            }),

            orderModal.countDocuments({
                ...dateFilter,
                orderStatus: "delivered",
            }),

            orderModal.countDocuments({
                ...dateFilter,
                orderStatus: "cancelled",
            }),

            orderModal.countDocuments({
                ...dateFilter,
                orderStatus: "returned",
            }),
        ]);

        // ======================================
        // 4. PAYMENT & REVENUE STATISTICS
        // ======================================
        const [
            paidOrders,
            unpaidOrders,
            failedOrders,
            refundedOrders,
            revenueResult,
        ] = await Promise.all([
            orderModal.countDocuments({
                ...dateFilter,
                paymentStatus: "paid",
                isPaid: true,
            }),

            orderModal.countDocuments({
                ...dateFilter,
                paymentStatus: "pending",
            }),

            orderModal.countDocuments({
                ...dateFilter,
                paymentStatus: "failed",
            }),

            orderModal.countDocuments({
                ...dateFilter,
                paymentStatus: "refunded",
            }),

            orderModal.aggregate([
                { $match: paidOrderFilter },
                {
                    $group: {
                        _id: null,

                        totalRevenue: {
                            $sum: {
                                $add: [
                                    { $ifNull: ["$gatewayAmount", 0] },
                                    { $ifNull: ["$walletUsed", 0] },
                                ],
                            },
                        },

                        platformCommission: {
                            $sum: {
                                $ifNull: ["$platformCommission", 0],
                            },
                        },

                        totalGatewayCollection: {
                            $sum: {
                                $ifNull: ["$gatewayAmount", 0],
                            },
                        },

                        totalWalletCollection: {
                            $sum: {
                                $ifNull: ["$walletUsed", 0],
                            },
                        },
                    },
                },
            ]),
        ]);

        const revenueData = revenueResult[0] || {};

        const totalRevenue = revenueData.totalRevenue || 0;
        const platformCommission = revenueData.platformCommission || 0;

        // ======================================
        // 5. REVENUE CHART
        // ======================================
        const chartResult = await orderModal.aggregate([
            { $match: paidOrderFilter },

            {
                $group: {
                    _id: {
                        $dateToString: {
                            format: "%Y-%m-%d",
                            date: "$createdAt",
                            timezone: "UTC",
                        },
                    },

                    revenue: {
                        $sum: {
                            $add: [
                                { $ifNull: ["$gatewayAmount", 0] },
                                { $ifNull: ["$walletUsed", 0] },
                            ],
                        },
                    },

                    platformCommission: {
                        $sum: {
                            $ifNull: ["$platformCommission", 0],
                        },
                    },

                    orders: { $sum: 1 },
                },
            },

            { $sort: { _id: 1 } },
        ]);

        const chartMap = new Map(
            chartResult.map((item) => [item._id, item])
        );

        const revenueChart = [];

        for (let i = 0; i < days; i++) {
            const date = new Date(startDate);
            date.setUTCDate(date.getUTCDate() + i);

            const dateKey = date.toISOString().slice(0, 10);
            const data = chartMap.get(dateKey);

            revenueChart.push({
                date: dateKey,
                revenue: data?.revenue || 0,
                platformCommission: data?.platformCommission || 0,
                orders: data?.orders || 0,
            });
        }

        // ======================================
        // 6. RECENT ORDERS
        // ======================================
        const recentOrders = await orderModal
            .find()
            .populate("customerId", "name email mobile")
            .populate("sellerId", "shopName")
            .sort({ createdAt: -1 })
            .limit(5)
            .lean();

        // ======================================
        // 7. RECENT USERS
        // ======================================
        const recentUsers = await userModal
            .find({
                role: { $in: ["customer", "seller", "delivery_partner"] },
            })
            .select("-password -sessionId")
            .sort({ createdAt: -1 })
            .limit(5)
            .lean();

        // ======================================
        // 8. TOP PRODUCTS
        // ======================================
        const topProducts = await orderModal.aggregate([
            { $match: paidOrderFilter },
            { $unwind: "$items" },

            {
                $group: {
                    _id: "$items.productId",
                    productName: { $first: "$items.productName" },
                    totalSold: { $sum: "$items.quantity" },
                    totalRevenue: {
                        $sum: "$items.totalAmountofqty",
                    },
                },
            },

            { $sort: { totalSold: -1 } },
            { $limit: 5 },

            {
                $lookup: {
                    from: "products",
                    localField: "_id",
                    foreignField: "_id",
                    as: "product",
                },
            },

            {
                $unwind: {
                    path: "$product",
                    preserveNullAndEmptyArrays: true,
                },
            },

            {
                $project: {
                    _id: 1,
                    productName: 1,
                    totalSold: 1,
                    totalRevenue: 1,
                    productImage: "$product.productImage",
                },
            },
        ]);

        // ======================================
        // 9. TOP SELLERS
        // ======================================
        const topSellers = await orderModal.aggregate([
            { $match: paidOrderFilter },

            {
                $group: {
                    _id: "$sellerId",
                    totalOrders: { $sum: 1 },
                    totalRevenue: {
                        $sum: {
                            $add: [
                                { $ifNull: ["$gatewayAmount", 0] },
                                { $ifNull: ["$walletUsed", 0] },
                            ],
                        },
                    },
                },
            },

            { $sort: { totalRevenue: -1 } },
            { $limit: 5 },

            {
                $lookup: {
                    from: "sellers",
                    localField: "_id",
                    foreignField: "_id",
                    as: "seller",
                },
            },

            {
                $unwind: {
                    path: "$seller",
                    preserveNullAndEmptyArrays: true,
                },
            },

            {
                $project: {
                    sellerId: "$_id",
                    shopName: "$seller.shopName",
                    totalOrders: 1,
                    totalRevenue: 1,
                },
            },
        ]);

        // ======================================
        // 10. LOW STOCK ALERTS
        // ======================================
        const lowStockAlerts = await productVariantModal.aggregate([
            {
                $match: {
                    isActive: true,
                    status: "approved",
                },
            },

            {
                $group: {
                    _id: "$productId",
                    totalStock: { $sum: "$stock" },
                    variantCount: { $sum: 1 },
                },
            },

            {
                $lookup: {
                    from: "products",
                    localField: "_id",
                    foreignField: "_id",
                    as: "product",
                },
            },

            { $unwind: "$product" },

            {
                $match: {
                    "product.isActive": true,
                    "product.status": "approved",
                },
            },

            {
                $match: {
                    $expr: {
                        $lte: [
                            "$totalStock",
                            "$product.lowStockThreshold",
                        ],
                    },
                },
            },

            {
                $project: {
                    productId: "$_id",
                    productName: "$product.name",
                    productImage: "$product.productImage",
                    totalStock: 1,
                    lowStockThreshold: "$product.lowStockThreshold",
                    variantCount: 1,
                },
            },

            { $sort: { totalStock: 1 } },
            { $limit: 10 },
        ]);

        // ======================================
        // 11. DASHBOARD RESPONSE
        // ======================================
        return res.status(200).json({
            success: true,
            message: "Admin dashboard data fetched successfully",

            filters: {
                period,
                startDate,
                endDate,
            },

            dashboard: {
                performance: {
                    totalRevenue,
                    totalOrders,
                    totalCustomers,
                    activeProducts,
                    newCustomers,
                },

                users: {
                    total: totalUsers,
                    customers: totalCustomers,
                    sellers: totalSellers,
                    deliveryPartners: totalDeliveryPartners,
                    active: activeUsers,
                    inactive: inactiveUsers,
                },

                products: {
                    total: totalProducts,
                    approved: approvedProducts,
                    pending: pendingProducts,
                    rejected: rejectedProducts,
                    active: activeProducts,
                },

                orders: {
                    total: totalOrders,
                    pending: pendingOrders,
                    placed: placedOrders,
                    processing: processingOrders,
                    shipped: shippedOrders,
                    delivered: deliveredOrders,
                    cancelled: cancelledOrders,
                    returned: returnedOrders,
                },

                payments: {
                    paid: paidOrders,
                    pending: unpaidOrders,
                    failed: failedOrders,
                    refunded: refundedOrders,
                    totalRevenue,
                    platformCommission,
                    gatewayCollection: revenueData.totalGatewayCollection || 0,
                    walletCollection: revenueData.totalWalletCollection || 0,
                },

                revenueChart,
                recentOrders,
                recentUsers,
                topProducts,
                topSellers,
                lowStockAlerts,
            },
        });

    } catch (error) {
        console.error("Admin Dashboard Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch admin dashboard",
            error: error.message,
        });
    }
};



export const getAdminReports = async (req, res) => {
    try {
        const period = req.query.period || "7d";

        // Existing date-range helper reuse hoga
        const { startDate, endDate } = getDateRange(period, req.query);

        const dateFilter = {
            createdAt: {
                $gte: startDate,
                $lte: endDate
            }
        };

        const paidOrderFilter = {
            ...dateFilter,
            paymentStatus: "paid",
            isPaid: true
        };

        // All reports database se parallel fetch honge
        const [
            orderSummary,
            paymentSummary,
            revenueData,
            statusData,
            topProducts
        ] = await Promise.all([

            // Order summary
            orderModal.aggregate([
                { $match: dateFilter },
                {
                    $group: {
                        _id: null,
                        totalOrders: { $sum: 1 },
                        paidOrders: {
                            $sum: {
                                $cond: [
                                    {
                                        $and: [
                                            { $eq: ["$paymentStatus", "paid"] },
                                            { $eq: ["$isPaid", true] }
                                        ]
                                    },
                                    1,
                                    0
                                ]
                            }
                        }
                    }
                }
            ]),

            // Payment summary
            orderModal.aggregate([
                { $match: paidOrderFilter },
                {
                    $group: {
                        _id: null,
                        totalRevenue: {
                            $sum: {
                                $add: [
                                    { $ifNull: ["$gatewayAmount", 0] },
                                    { $ifNull: ["$walletUsed", 0] }
                                ]
                            }
                        },
                        gatewayCollection: {
                            $sum: { $ifNull: ["$gatewayAmount", 0] }
                        },
                        walletCollection: {
                            $sum: { $ifNull: ["$walletUsed", 0] }
                        },
                        platformCommission: {
                            $sum: { $ifNull: ["$platformCommission", 0] }
                        }
                    }
                }
            ]),

            // Revenue chart
            orderModal.aggregate([
                { $match: paidOrderFilter },
                {
                    $group: {
                        _id: {
                            $dateToString: {
                                format: "%Y-%m-%d",
                                date: "$createdAt",
                                timezone: "UTC"
                            }
                        },
                        revenue: {
                            $sum: {
                                $add: [
                                    { $ifNull: ["$gatewayAmount", 0] },
                                    { $ifNull: ["$walletUsed", 0] }
                                ]
                            }
                        },
                        platformCommission: {
                            $sum: { $ifNull: ["$platformCommission", 0] }
                        },
                        orders: { $sum: 1 }
                    }
                },
                { $sort: { _id: 1 } }
            ]),

            // Order status breakdown
            orderModal.aggregate([
                { $match: dateFilter },
                {
                    $group: {
                        _id: "$status",
                        count: { $sum: 1 }
                    }
                },
                { $sort: { count: -1 } }
            ]),

            // Top selling products
            orderModal.aggregate([
                { $match: paidOrderFilter },
                { $unwind: "$items" },
                {
                    $group: {
                        _id: "$items.productId",
                        productName: {
                            $first: "$items.productName"
                        },
                        totalSold: {
                            $sum: "$items.quantity"
                        },
                        totalRevenue: {
                            $sum: "$items.totalAmountofqty"
                        }
                    }
                },
                { $sort: { totalSold: -1 } },
                { $limit: 10 },
                {
                    $lookup: {
                        from: "products",
                        localField: "_id",
                        foreignField: "_id",
                        as: "product"
                    }
                },
                {
                    $unwind: {
                        path: "$product",
                        preserveNullAndEmptyArrays: true
                    }
                },
                {
                    $project: {
                        _id: 1,
                        productName: 1,
                        totalSold: 1,
                        totalRevenue: 1,
                        productImage: "$product.productImage"
                    }
                }
            ])
        ]);

        // Revenue chart mein missing dates ko zero se fill karna
        const revenueMap = new Map(
            revenueData.map(item => [item._id, item])
        );

        const revenueChart = [];

        const currentDate = new Date(startDate);

        while (currentDate <= endDate) {
            const dateKey = currentDate.toISOString().slice(0, 10);
            const existing = revenueMap.get(dateKey);

            revenueChart.push({
                date: dateKey,
                revenue: existing?.revenue || 0,
                platformCommission: existing?.platformCommission || 0,
                orders: existing?.orders || 0
            });

            currentDate.setUTCDate(currentDate.getUTCDate() + 1);
        }

        const orders = orderSummary[0] || {
            totalOrders: 0,
            paidOrders: 0
        };

        const payments = paymentSummary[0] || {
            totalRevenue: 0,
            gatewayCollection: 0,
            walletCollection: 0,
            platformCommission: 0
        };

        return res.status(200).json({
            success: true,
            message: "Admin reports fetched successfully",

            filters: {
                period,
                startDate,
                endDate
            },

            summary: {
                totalOrders: orders.totalOrders,
                paidOrders: orders.paidOrders,
                totalRevenue: payments.totalRevenue,
                gatewayCollection: payments.gatewayCollection,
                walletCollection: payments.walletCollection,
                platformCommission: payments.platformCommission
            },

            revenueChart,

            orderStatus: statusData.map(item => ({
                status: item._id || "Unknown",
                count: item.count
            })),

            topProducts
        });

    } catch (error) {
        console.error("Admin Reports Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch admin reports",
            error: error.message
        });
    }
};
