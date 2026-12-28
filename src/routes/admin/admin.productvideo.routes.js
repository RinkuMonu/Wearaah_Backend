import express from "express";

import {
    getAllProductVideos,
    getPublicProductVideos,
    uploadProductVideo,
    getProductVideo,
    deleteProductVideo,
    updateProductVideo,
} from "../../controllers/admin/admin.productvideo.controller.js";

import {
    protect,
} from "../../middlewares/auth.middleware.js";

import {
    isSuperAdmin,
} from "../../middlewares/role.middleware.js";

import {
    upload,
} from "../../config/multer.js";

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

// Public: Get all active approved products with videos (Shop the Look)
router.get("/public", getPublicProductVideos);

// Get all products with videos
router.get(
    "/",
    protect,
    isSuperAdmin,
    getAllProductVideos
);

// Upload product video
router.post(
    "/products/:id/video",
    protect,
    isSuperAdmin,
    handleVideoUpload,
    uploadProductVideo
);

// Get product video
router.get(
    "/products/:id/video",
    protect,
    isSuperAdmin,
    getProductVideo
);

// Update / Replace Product Video
router.put(
    "/products/:id/video",
    protect,
    isSuperAdmin,
    handleVideoUpload,
    updateProductVideo
);

// Delete product video
router.delete(
    "/products/:id/video",
    protect,
    isSuperAdmin,
    deleteProductVideo
);

export default router;
