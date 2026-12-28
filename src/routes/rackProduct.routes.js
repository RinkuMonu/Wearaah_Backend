import express from "express";
import upload from "../middlewares/upload.js";
import {
  createRackProduct,
  deleteRackProduct,
  getAdminRackProducts,
  getPublicRackProducts,
  updateRackProduct,
} from "../controllers/rackProduct.controller.js";
import { isSuperAdmin, protect } from "../middlewares/auth.middleware.js";

const router = express.Router();

const handleRackImageUpload = (req, res, next) => {
  upload.single("rackImage")(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        success: false,
        message: err.message || "Rack image upload failed",
      });
    }
    next();
  });
};

router.get("/", getPublicRackProducts);
router.get("/admin", protect, isSuperAdmin, getAdminRackProducts);
router.post("/", protect, isSuperAdmin, handleRackImageUpload, createRackProduct);
router.put("/:id", protect, isSuperAdmin, handleRackImageUpload, updateRackProduct);
router.delete("/:id", protect, isSuperAdmin, deleteRackProduct);

export default router;
