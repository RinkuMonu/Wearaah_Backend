
import express from "express";

import {
    createContactUsLead,
    getAllContactUsLeads,
    getContactUsLeadById,
    updateContactUsLeadStatus,
    deleteContactUsLead
} from "../../controllers/leadControl/contactUsLead.controller.js";

import { protect } from "../../middlewares/auth.middleware.js";
import { isSuperAdmin } from "../../middlewares/role.middleware.js";

const router = express.Router();

router.post("/", createContactUsLead);

router.get("/admin", protect, isSuperAdmin, getAllContactUsLeads);

router.get("/admin/:id", protect, isSuperAdmin, getContactUsLeadById);

router.patch(
    "/admin/:id/status",
    protect,
    isSuperAdmin,
    updateContactUsLeadStatus
);

router.delete(
    "/admin/:id",
    protect,
    isSuperAdmin,
    deleteContactUsLead
);

export default router;
