import express from "express";
import {
  createCollection,
  deleteCollection,
  getCollections,
  updateCollection,
} from "../controllers/collection.controller.js";
import { protect } from "../middlewares/auth.middleware.js";
import { isSuperAdmin } from "../middlewares/role.middleware.js";
import { upload } from "../config/multer.js";

const router = express.Router();

/* PUBLIC */
router.get("/", getCollections);

/* ADMIN */
router.post("/", protect, isSuperAdmin, upload.single("image"), createCollection);
router.put("/:id", protect, isSuperAdmin, upload.single("image"), updateCollection);
router.delete("/:id", protect, isSuperAdmin, deleteCollection);

export default router;
