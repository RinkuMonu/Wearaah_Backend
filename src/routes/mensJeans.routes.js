import express from "express";
import { getMensJeansProducts } from "../controllers/mensJeans.controller.js";
import { getProductsForWeb } from "../controllers/admin.product.controller.js";

const router = express.Router();

router.get("/", getProductsForWeb);
router.get("/mens-jeans", getMensJeansProducts);

export default router;
