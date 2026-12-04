import express from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { isSuperAdmin } from "../../middlewares/role.middleware.js";
import {
  adjustInventoryStock,
  getAdminPayments,
  getInventoryLogs,
  getRoleDefinitions,
  getStaffMembers,
  getStoreSettings,
  inviteStaffMember,
  toggleRolePermission,
  updateInventoryThreshold,
  updateStaffMemberRole,
  updateStoreSettings,
} from "../../controllers/admin/admin.operations.controller.js";

const router = express.Router();

router.use(protect, isSuperAdmin);

/* Inventory */
router.get("/inventory/logs", getInventoryLogs);
router.post("/inventory/adjust", adjustInventoryStock);
router.put("/inventory/threshold/:productId", updateInventoryThreshold);

/* Payments */
router.get("/payments", getAdminPayments);

/* Staff & Roles */
router.get("/staff", getStaffMembers);
router.post("/staff/invite", inviteStaffMember);
router.put("/staff/:id/role", updateStaffMemberRole);
router.get("/roles", getRoleDefinitions);
router.put("/roles/:id/permission", toggleRolePermission);

/* Settings */
router.get("/settings", getStoreSettings);
router.put("/settings", updateStoreSettings);

export default router;
