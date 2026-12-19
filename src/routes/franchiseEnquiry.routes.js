import express from "express";
import { protect } from "../middlewares/auth.middleware.js";
import { isSuperAdmin } from "../middlewares/role.middleware.js";
import {
  createFranchiseEnquiry,
  deleteFranchiseEnquiry,
  listFranchiseEnquiries,
  updateFranchiseEnquiry,
} from "../controllers/franchiseEnquiry.controller.js";

const router = express.Router();

router.post("/", createFranchiseEnquiry);
router.get("/admin", protect, isSuperAdmin, listFranchiseEnquiries);
router.put("/admin/:id", protect, isSuperAdmin, updateFranchiseEnquiry);
router.delete("/admin/:id", protect, isSuperAdmin, deleteFranchiseEnquiry);

export default router;
