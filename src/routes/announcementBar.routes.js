import express from "express";
import {
  getAdminAnnouncements,
  getPublicAnnouncements,
  upsertAnnouncements,
} from "../controllers/announcementBar.controller.js";
import { isSuperAdmin, protect } from "../middlewares/auth.middleware.js";

const router = express.Router();

router.get("/", getPublicAnnouncements);
router.get("/admin", protect, isSuperAdmin, getAdminAnnouncements);
router.put("/", protect, isSuperAdmin, upsertAnnouncements);
router.post("/", protect, isSuperAdmin, upsertAnnouncements);

export default router;
