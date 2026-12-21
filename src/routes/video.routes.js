import express from "express";
import { getPublicProductVideos } from "../controllers/admin/admin.productvideo.controller.js";

const router = express.Router();

router.get("/", getPublicProductVideos);

export default router;
