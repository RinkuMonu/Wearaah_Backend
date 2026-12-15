import express from "express";

import {
    createFranchiseEnquiry,
    getAllFranchiseEnquiries,
    getFranchiseEnquiryById,
    updateFranchiseEnquiry,
    deleteFranchiseEnquiry,
} from "../../controllers/franchise/franchiseLead.controller.js";

import { protect } from "../../middlewares/auth.middleware.js";

const router = express.Router();

// Public franchise enquiry submission
router.post("/", createFranchiseEnquiry);

// Protected admin APIs
router.get("/admin", protect, getAllFranchiseEnquiries);
router.get("/admin/:id", protect, getFranchiseEnquiryById);
router.patch("/admin/:id", protect, updateFranchiseEnquiry);
router.delete("/admin/:id", protect, deleteFranchiseEnquiry);

export default router;