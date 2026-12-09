
import express from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { isSuperAdmin } from "../../middlewares/role.middleware.js";

import {
    createProductCombo,
    getAllProductCombos,
    getProductsForCombo,
    getProductComboById,
    updateProductCombo,
    deleteProductCombo,
} from "../../controllers/admin/admin.productcombo.controller.js";

const router = express.Router();

// All routes are Super Admin protected
router.use(protect, isSuperAdmin);

// Get existing products for combo selection
router.get("/products", getProductsForCombo);

// Combo CRUD APIs
router.post("/", createProductCombo);
router.get("/", getAllProductCombos);
router.get("/:id", getProductComboById);
router.put("/:id", updateProductCombo);
router.delete("/:id", deleteProductCombo);

export default router;
