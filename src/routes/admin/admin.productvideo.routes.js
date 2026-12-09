
import express from "express";

import {
    uploadProductVideo,
    getProductVideo,
    getAllProductVideos,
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

// Upload product video
router.post(
    "/products/:id/video",
    protect,
    isSuperAdmin,
    upload.single("video"),
    uploadProductVideo
);

// Get product video
router.get(
    "/products/:id/video",
    protect,
    isSuperAdmin,
    getProductVideo
);
//Get All Videos
router.get("/", protect, isSuperAdmin, getAllProductVideos);

// Update / Replace Product Video
router.put(
    "/products/:id/video",
    protect,
    isSuperAdmin,
    upload.single("video"),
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
