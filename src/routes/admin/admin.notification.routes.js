import express from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { isSuperAdmin } from "../../middlewares/role.middleware.js";
import {
  clearNotifications,
  deleteNotification,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../../controllers/admin/admin.notification.controller.js";

const router = express.Router();

router.use(protect, isSuperAdmin);
router.get("/", listNotifications);
router.patch("/read-all", markAllNotificationsRead);
router.delete("/", clearNotifications);
router.patch("/:id/read", markNotificationRead);
router.delete("/:id", deleteNotification);

export default router;
