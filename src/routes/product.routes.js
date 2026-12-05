import express from "express";
import { getProductById } from "../controllers/admin.product.controller.js";

const router = express.Router();
router.get("/:id", getProductById);
export default router;
