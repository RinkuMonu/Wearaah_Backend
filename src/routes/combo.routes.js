import express from "express";
import { getPublicProductCombos } from "../controllers/admin/admin.productcombo.controller.js";

const router = express.Router();

router.get("/", getPublicProductCombos);

export default router;
