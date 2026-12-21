import express from "express";
import { protect } from "../middlewares/auth.middleware.js";
import { isBothRole, isSeller, isSuperAdmin } from "../middlewares/role.middleware.js";

import { upload } from "../config/multer.js";

import {
    createProduct,
    updateProduct,
    deleteProduct,
    getProducts,
    getFilters,
    getProductById,
    adminUpdateProduct,
    getQcProducts,
    getProductsForWeb,
    getFeaturedProducts,
    getRelatedProducts
} from "../controllers/admin.product.controller.js";
import { getPublicProductVideos } from "../controllers/admin/admin.productvideo.controller.js";

const router = express.Router();
// router.post("/products", protect, isSeller, upload.single("productImage"), createProduct);
router.post("/products", protect, isBothRole, upload.any(), createProduct);



router.get("/", protect, isBothRole, getProducts);
router.get("/web", getProductsForWeb);
router.get("/web/videos", getPublicProductVideos);
router.get("/getfilter", getFilters);
router.get("/qc-products", protect, isBothRole, getQcProducts);
router.get("/featured", getFeaturedProducts);
router.get("/related/:id", getRelatedProducts);
router.get("/:id", getProductById);
router.put("/products/:id", protect, isBothRole, upload.any(), updateProduct);
router.delete("/products/:id", protect, isBothRole, deleteProduct);
router.put("/admin/products/:id", protect, isSuperAdmin, adminUpdateProduct)



// >>>>>>>>>>>>> QC Control By Super admin >>>>>>>>>>>>>>>


// >>>>>>>>>>>>> QC Control By Super admin >>>>>>>>>>>>>>>



export default router;
