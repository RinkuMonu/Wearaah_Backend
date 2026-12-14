import mongoose from "mongoose";
import AdminNotification from "../../models/adminNotification.model.js";

const getAdminId = (req) => req.user.id;

export const listNotifications = async (req, res) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const filter = { adminId: getAdminId(req) };
    const validTypes = [
      "order",
      "payment",
      "payments",
      "coupon",
      "review",
      "rating",
      "low_stock",
      "out_of_stock",
      "stock",
      "processing",
      "shipped",
      "delivered",
    ];

    if (req.query.type && req.query.type !== "all") {
      if (!validTypes.includes(req.query.type)) {
        return res.status(400).json({ success: false, message: "Invalid notification type" });
      }
      if (req.query.type === "stock") {
        filter.type = { $in: ["low_stock", "out_of_stock"] };
      } else if (req.query.type === "processing") {
        filter.type = "order";
        filter.orderStatus = {
          $in: [
            "processing",
            "accepted_by_seller",
            "packed",
            "ready_for_pickup",
            "assigned_to_rider",
          ],
        };
      } else if (req.query.type === "shipped") {
        filter.type = "order";
        filter.orderStatus = {
          $in: ["shipped", "picked", "out_for_delivery"],
        };
      } else if (req.query.type === "delivered") {
        filter.type = "order";
        filter.orderStatus = "delivered";
      } else {
        filter.type =
          req.query.type === "payments"
            ? "payment"
            : req.query.type === "orders"
              ? "order"
              : req.query.type;
      }
    }

    const [notifications, total, unreadCount, unreadStockAlertCount] = await Promise.all([
      AdminNotification.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AdminNotification.countDocuments(filter),
      AdminNotification.countDocuments({ adminId: getAdminId(req), isRead: false }),
      AdminNotification.countDocuments({
        adminId: getAdminId(req),
        isRead: false,
        type: { $in: ["low_stock", "out_of_stock"] },
      }),
    ]);

    return res.json({
      success: true,
      notifications,
      total,
      unreadCount,
      unreadStockAlertCount,
      page,
      limit,
    });
  } catch (error) {
    console.error("List admin notifications error:", error);
    return res.status(500).json({ success: false, message: "Unable to load notifications" });
  }
};

export const markNotificationRead = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid notification ID" });
    }

    const notification = await AdminNotification.findOneAndUpdate(
      { _id: req.params.id, adminId: getAdminId(req) },
      { $set: { isRead: true, readAt: new Date() } },
      { new: true }
    ).lean();

    if (!notification) {
      return res.status(404).json({ success: false, message: "Notification not found" });
    }

    return res.json({ success: true, notification });
  } catch (error) {
    console.error("Mark admin notification read error:", error);
    return res.status(500).json({ success: false, message: "Unable to update notification" });
  }
};

export const markAllNotificationsRead = async (req, res) => {
  try {
    await AdminNotification.updateMany(
      { adminId: getAdminId(req), isRead: false },
      { $set: { isRead: true, readAt: new Date() } }
    );
    return res.json({ success: true, message: "All notifications marked as read" });
  } catch (error) {
    console.error("Mark all admin notifications read error:", error);
    return res.status(500).json({ success: false, message: "Unable to update notifications" });
  }
};

export const deleteNotification = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid notification ID" });
    }

    const result = await AdminNotification.deleteOne({
      _id: req.params.id,
      adminId: getAdminId(req),
    });
    if (result.deletedCount === 0) {
      return res.status(404).json({ success: false, message: "Notification not found" });
    }

    return res.json({ success: true, message: "Notification deleted" });
  } catch (error) {
    console.error("Delete admin notification error:", error);
    return res.status(500).json({ success: false, message: "Unable to delete notification" });
  }
};

export const clearNotifications = async (req, res) => {
  try {
    await AdminNotification.deleteMany({ adminId: getAdminId(req) });
    return res.json({ success: true, message: "All notifications cleared" });
  } catch (error) {
    console.error("Clear admin notifications error:", error);
    return res.status(500).json({ success: false, message: "Unable to clear notifications" });
  }
};
