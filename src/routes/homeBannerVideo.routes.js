import express from "express";
import { upload } from "../config/multer.js";
import { protect } from "../middlewares/auth.middleware.js";
import { isSuperAdmin } from "../middlewares/role.middleware.js";
import categoryBannerVideoRoutes from "./categoryBannerVideo.routes.js";
import {
  uploadHomeBannerVideo,
  getAllHomeBannerVideos,
  getHomeBannerVideoById,
  updateHomeBannerVideo,
  replaceHomeBannerVideoFile,
  updateHomeBannerVideoStatus,
  deleteHomeBannerVideo,
  getActiveHomeBannerVideos,
} from "../controllers/admin/admin.homeBannerVideo.controller.js";

const router = express.Router();

const handleVideoUpload = (req, res, next) => {
  upload.single("video")(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        success: false,
        message: err.message || "Video upload failed",
      });
    }
    next();
  });
};

const handleOptionalVideoUpload = (req, res, next) => {
  const contentType = req.headers["content-type"] || "";
  if (!contentType.includes("multipart/form-data")) {
    return next();
  }
  return handleVideoUpload(req, res, next);
};

// Public storefront endpoints
router.get("/", getActiveHomeBannerVideos);
router.get("/active", getActiveHomeBannerVideos);

// Category banner video routes (mounted before /:id)
router.use("/category", categoryBannerVideoRoutes);

// Admin endpoints (protected)
router.get("/admin/all", protect, isSuperAdmin, getAllHomeBannerVideos);
router.post("/", protect, isSuperAdmin, handleVideoUpload, uploadHomeBannerVideo);
router.get("/:id", protect, isSuperAdmin, getHomeBannerVideoById);
router.put("/:id", protect, isSuperAdmin, handleOptionalVideoUpload, updateHomeBannerVideo);
router.patch("/:id", protect, isSuperAdmin, handleOptionalVideoUpload, updateHomeBannerVideo);
router.put("/:id/video", protect, isSuperAdmin, handleVideoUpload, replaceHomeBannerVideoFile);
router.patch("/:id/status", protect, isSuperAdmin, updateHomeBannerVideoStatus);
router.delete("/:id", protect, isSuperAdmin, deleteHomeBannerVideo);

export default router;
