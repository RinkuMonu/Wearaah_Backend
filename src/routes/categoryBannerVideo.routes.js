import express from "express";
import { upload } from "../config/multer.js";
import { protect } from "../middlewares/auth.middleware.js";
import { isSuperAdmin } from "../middlewares/role.middleware.js";
import {
  createCategoryBannerVideo,
  getAllCategoryBannerVideos,
  getCategoryBannerVideoById,
  updateCategoryBannerVideo,
  replaceCategoryBannerVideoFile,
  updateCategoryBannerVideoStatus,
  deleteCategoryBannerVideo,
  getPublicCategoryBannerVideos,
} from "../controllers/admin/admin.categoryBannerVideo.controller.js";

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
router.get("/", getPublicCategoryBannerVideos);
router.get("/active", getPublicCategoryBannerVideos);

// Admin endpoints (protected)
router.get("/admin/all", protect, isSuperAdmin, getAllCategoryBannerVideos);
router.post("/", protect, isSuperAdmin, handleVideoUpload, createCategoryBannerVideo);
router.get("/:id", protect, isSuperAdmin, getCategoryBannerVideoById);
router.put("/:id", protect, isSuperAdmin, handleOptionalVideoUpload, updateCategoryBannerVideo);
router.patch("/:id", protect, isSuperAdmin, handleOptionalVideoUpload, updateCategoryBannerVideo);
router.put("/:id/video", protect, isSuperAdmin, handleVideoUpload, replaceCategoryBannerVideoFile);
router.patch("/:id/status", protect, isSuperAdmin, updateCategoryBannerVideoStatus);
router.delete("/:id", protect, isSuperAdmin, deleteCategoryBannerVideo);

export default router;
