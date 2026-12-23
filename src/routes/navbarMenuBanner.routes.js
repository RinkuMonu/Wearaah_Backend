import express from "express";
import multer from "multer";
import { storage } from "../config/multer.js";
import { protect } from "../middlewares/auth.middleware.js";
import { isSuperAdmin } from "../middlewares/role.middleware.js";
import {
  getAllNavbarMenuBanners,
  getNavbarMenuBannerById,
  createNavbarMenuBanner,
  updateNavbarMenuBanner,
  replaceNavbarMenuBannerMedia,
  updateNavbarMenuBannerStatus,
  deleteNavbarMenuBanner,
  getPublicNavbarMenuBanners,
  detectNavbarMediaType,
} from "../controllers/admin/admin.navbarMenuBanner.controller.js";

const navbarMediaUpload = multer({
  storage,
  fileFilter: (_req, file, cb) => {
    if (file.fieldname !== "media") {
      return cb(new Error("Upload field must be named 'media'"), false);
    }
    if (!detectNavbarMediaType(file)) {
      return cb(
        new Error(
          "Unsupported file format. Allowed images: JPG, JPEG, PNG, WEBP. Allowed videos: MP4, MOV, WEBM, M4V"
        ),
        false
      );
    }
    cb(null, true);
  },
  limits: {
    fileSize: 100 * 1024 * 1024, // 100 MB (images further capped at 10 MB in controller)
  },
});

const handleMediaUpload = (req, res, next) => {
  navbarMediaUpload.single("media")(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        success: false,
        message: err.message || "Media upload failed",
      });
    }
    next();
  });
};

export const publicNavbarMenuBannerRoutes = express.Router();
publicNavbarMenuBannerRoutes.get("/", getPublicNavbarMenuBanners);

export const adminNavbarMenuBannerRoutes = express.Router();
adminNavbarMenuBannerRoutes.use(protect, isSuperAdmin);

adminNavbarMenuBannerRoutes.get("/", getAllNavbarMenuBanners);
adminNavbarMenuBannerRoutes.get("/:id", getNavbarMenuBannerById);
adminNavbarMenuBannerRoutes.post("/", handleMediaUpload, createNavbarMenuBanner);
adminNavbarMenuBannerRoutes.put("/:id", updateNavbarMenuBanner);
adminNavbarMenuBannerRoutes.put("/:id/media", handleMediaUpload, replaceNavbarMenuBannerMedia);
adminNavbarMenuBannerRoutes.patch("/:id/status", updateNavbarMenuBannerStatus);
adminNavbarMenuBannerRoutes.delete("/:id", deleteNavbarMenuBanner);
