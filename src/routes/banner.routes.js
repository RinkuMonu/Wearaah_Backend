import express from "express";
import upload from "../middlewares/upload.js";

import {
  createBanner,
  getBanners,
  getBannerById,
  updateBanner,
  deleteBanner,
  updateBannerStatus,
  getAdminBanners,
  getActiveBanners,
} from "../controllers/banner.controller.js";

import {
  protect,
  isSuperAdmin,
} from "../middlewares/auth.middleware.js";

const router = express.Router();

// Public routes
router.get("/", getBanners);
router.get("/active", getActiveBanners);

router.get("/admin/test", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Banner admin route working",
  });
});

// Admin routes
router.get("/admin/all", protect, isSuperAdmin, getAdminBanners);

router.post(
  "/",
  protect,
  isSuperAdmin,
  upload.single("image"),
  createBanner
);

router.put(
  "/:id",
  protect,
  isSuperAdmin,
  upload.single("image"),
  updateBanner
);

router.patch(
  "/:id/status",
  protect,
  isSuperAdmin,
  updateBannerStatus
);

router.delete("/:id", protect, isSuperAdmin, deleteBanner);

// Keep this dynamic route after the named routes
router.get("/:id", getBannerById);

export default router;