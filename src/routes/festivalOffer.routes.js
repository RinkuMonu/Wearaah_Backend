import express from "express";
import { upload } from "../config/multer.js";
import {
  getAdminFestivalOffer,
  getPublicFestivalOffer,
  upsertFestivalOffer,
} from "../controllers/festivalOffer.controller.js";
import { isSuperAdmin, protect } from "../middlewares/auth.middleware.js";

const router = express.Router();

router.get("/", getPublicFestivalOffer);
router.get("/admin", protect, isSuperAdmin, getAdminFestivalOffer);
router.put(
  "/",
  protect,
  isSuperAdmin,
  upload.single("backgroundImage"),
  upsertFestivalOffer
);
router.post(
  "/",
  protect,
  isSuperAdmin,
  upload.single("backgroundImage"),
  upsertFestivalOffer
);

export default router;
