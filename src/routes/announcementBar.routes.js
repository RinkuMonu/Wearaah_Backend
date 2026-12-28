import express from "express";
import { protect } from "../middlewares/auth.middleware.js";
import { isSuperAdmin } from "../middlewares/role.middleware.js";
import {
  getAdminAnnouncementBar,
  upsertAnnouncementBar,
  updateAnnouncementBarStatus,
  getPublicAnnouncementBar,
} from "../controllers/admin/admin.announcementBar.controller.js";

export const publicAnnouncementBarRoutes = express.Router();
publicAnnouncementBarRoutes.get("/", getPublicAnnouncementBar);

export const adminAnnouncementBarRoutes = express.Router();
adminAnnouncementBarRoutes.use(protect, isSuperAdmin);

adminAnnouncementBarRoutes.get("/", getAdminAnnouncementBar);
adminAnnouncementBarRoutes.put("/", upsertAnnouncementBar);
adminAnnouncementBarRoutes.patch("/status", updateAnnouncementBarStatus);

export default publicAnnouncementBarRoutes;
