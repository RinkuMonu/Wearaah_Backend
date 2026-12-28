import Product from "../../models/product.model.js";
import ProductVariant from "../../models/productVariant.model.js";
import Order from "../../models/order.modal.js";
import {
  InventoryLog,
  RoleDefinition,
  StaffMember,
  StoreSettings,
} from "../../models/adminOperations.model.js";
import { reconcileProductInventory } from "../../service/inventoryNotification.service.js";

const DEFAULT_ROLES = [
  {
    name: "Super Admin",
    description: "Full unrestricted access to all store settings, billing, staff, and audit logs.",
    memberCount: 1,
    permissions: [
      "dashboard.view",
      "products.read",
      "products.write",
      "orders.read",
      "orders.manage",
      "customers.read",
      "inventory.manage",
      "coupons.manage",
      "payments.view",
      "reports.export",
      "staff.manage",
      "settings.edit",
      "audit.view",
    ],
  },
  {
    name: "Store Manager",
    description: "Manage catalog, orders, coupons, customers, and daily store operations.",
    memberCount: 1,
    permissions: [
      "dashboard.view",
      "products.read",
      "products.write",
      "orders.read",
      "orders.manage",
      "customers.read",
      "inventory.manage",
      "coupons.manage",
      "reports.export",
    ],
  },
  {
    name: "Inventory Lead",
    description: "Monitor stock levels, perform warehouse adjustments, and update product SKUs.",
    memberCount: 1,
    permissions: ["dashboard.view", "products.read", "inventory.manage"],
  },
  {
    name: "Support Agent",
    description: "Handle customer inquiries, order tracking, and return/refund requests.",
    memberCount: 1,
    permissions: ["dashboard.view", "orders.read", "orders.manage", "customers.read"],
  },
  {
    name: "Finance Analyst",
    description: "View payment transactions, export financial reports, and audit revenue.",
    memberCount: 1,
    permissions: ["dashboard.view", "payments.view", "reports.export", "audit.view"],
  },
];

/* ================= INVENTORY ================= */
export const getInventoryLogs = async (req, res) => {
  try {
    const logs = await InventoryLog.find().sort({ createdAt: -1 }).limit(100).lean();
    res.json({ success: true, logs });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const adjustInventoryStock = async (req, res) => {
  try {
    const {
      productId,
      variantId,
      mode = "add",
      quantity,
      change,
      reason = "restock",
      movementType,
      note = "",
      performedBy = "Admin",
    } = req.body;

    const product = await Product.findById(productId);
    if (!product) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }

    let previousStock = product.totalStock ?? 0;
    let targetSku = product.sku || "";
    let variantLabel;

    let variantDoc = null;
    if (variantId) {
      variantDoc = await ProductVariant.findById(variantId);
      if (!variantDoc) {
        return res.status(404).json({ success: false, message: "Variant not found" });
      }
      previousStock = variantDoc.stock ?? 0;
      targetSku = variantDoc.sku || targetSku;
      variantLabel = [variantDoc.size, variantDoc.color].filter(Boolean).join(" / ");
    }

    let nextStock = previousStock;
    if (quantity !== undefined) {
      if (mode === "add") nextStock = previousStock + Number(quantity);
      else if (mode === "remove") nextStock = previousStock - Number(quantity);
      else nextStock = Number(quantity);
    } else if (change !== undefined) {
      nextStock = previousStock + Number(change);
    }

    if (nextStock < 0) {
      return res.status(400).json({
        success: false,
        message: "Cannot remove more stock than is currently available.",
      });
    }

    if (variantDoc) {
      variantDoc.stock = nextStock;
      await variantDoc.save();
      const allVariants = await ProductVariant.find({ productId: product._id }).lean();
      product.totalStock = allVariants.reduce((sum, v) => sum + (v.stock || 0), 0);
    } else {
      product.totalStock = nextStock;
    }
    await product.save();

    const delta = nextStock - previousStock;
    const resolvedMovement =
      movementType ||
      (mode === "set"
        ? "manual_adjustment"
        : delta > 0
          ? reason === "returned"
            ? "order_returned"
            : "stock_added"
          : delta < 0
            ? "stock_removed"
            : "manual_adjustment");

    const log = await InventoryLog.create({
      productId: product._id,
      productName: product.name,
      sku: targetSku,
      variantId: variantId || undefined,
      variantLabel,
      previousStock,
      change: delta,
      newStock: nextStock,
      movementType: resolvedMovement,
      reason,
      note,
      performedBy,
    });

    await reconcileProductInventory(product._id);

    res.status(201).json({ success: true, log });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const updateInventoryThreshold = async (req, res) => {
  try {
    const { productId } = req.params;
    const { lowStockThreshold } = req.body;
    const threshold = Number(lowStockThreshold);
    if (!Number.isFinite(threshold) || threshold < 0) {
      return res.status(400).json({
        success: false,
        message: "Low-stock threshold must be a non-negative number",
      });
    }

    const product = await Product.findByIdAndUpdate(
      productId,
      { lowStockThreshold: threshold },
      { new: true }
    );
    if (!product) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }
    await reconcileProductInventory(product._id);
    res.json({ success: true, product });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/* ================= PAYMENTS ================= */
export const getAdminPayments = async (req, res) => {
  try {
    const orders = await Order.find()
      .populate("customerId", "name email")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    const transactions = orders.map((order) => {
      const amount = Number(order.finalAmoutAfterCoinDeliverycharges || order.totalAmount || order.grandTotal || 0);
      const gatewayAmount = Number(order.gatewayAmount ?? amount);
      const fee = Number((gatewayAmount * 0.02).toFixed(2));
      const pStatus = (order.paymentStatus || "pending").toLowerCase();
      let status = "pending";
      if (pStatus === "paid" || pStatus === "completed" || pStatus === "success") {
        status = "succeeded";
      } else if (pStatus === "refunded") {
        status = "refunded";
      } else if (pStatus === "failed") {
        status = "failed";
      }

      const items = Array.isArray(order.items) ? order.items : [];
      const itemsCount = items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
      const productsSummary = items
        .map((item) => `${item.productName || "Product"} x${item.quantity || 1}`)
        .join(", ");

      const gateway =
        order.paymentGateway ||
        (String(order.paymentMethod || "").toUpperCase() === "COD" ? "COD" : "ZaakPay");
      const method = order.paymentMode || order.paymentMethod || "Online";

      return {
        id: String(order._id),
        transactionId:
          order.paymentTransactionId ||
          order.pgOrderId ||
          order.paymentId ||
          `txn_${String(order._id).slice(-10)}`,
        orderId: String(order._id),
        orderNumber: order.orderNumber || `WR-${String(order._id).slice(-6).toUpperCase()}`,
        customerName: order.customerId?.name || order.shippingAddress?.fullName || "Customer",
        customerEmail: order.customerId?.email || "",
        itemsCount,
        productsSummary,
        amount,
        gatewayAmount,
        fee,
        netAmount: status === "refunded" || status === "failed" ? 0 : Number((gatewayAmount - fee).toFixed(2)),
        currency: "INR",
        method,
        gateway,
        status,
        responseCode: order.paymentResponseCode || "",
        responseMessage: order.paymentResponseMessage || "",
        paidAt: order.paidAt || null,
        createdAt: order.createdAt,
      };
    });

    res.json({ success: true, transactions });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/* ================= STAFF & ROLES ================= */
export const getStaffMembers = async (req, res) => {
  try {
    let staff = await StaffMember.find().sort({ createdAt: -1 }).lean();
    if (staff.length === 0) {
      await StaffMember.create({
        name: "Super Admin",
        email: req.user?.email || "admin@wearaah.com",
        role: "Super Admin",
        department: "Executive Operations",
        status: "active",
      });
      staff = await StaffMember.find().sort({ createdAt: -1 }).lean();
    }
    res.json({ success: true, staff });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const inviteStaffMember = async (req, res) => {
  try {
    const { name, email, role = "Store Manager", department = "Operations" } = req.body;
    if (!name || !email) {
      return res.status(400).json({ success: false, message: "Name and email are required" });
    }
    const member = await StaffMember.create({
      name,
      email,
      role,
      department,
      status: "invited",
    });
    res.status(201).json({ success: true, member });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

export const updateStaffMemberRole = async (req, res) => {
  try {
    const { id } = req.params;
    const { role } = req.body;
    const member = await StaffMember.findByIdAndUpdate(id, { role }, { new: true });
    if (!member) {
      return res.status(404).json({ success: false, message: "Staff member not found" });
    }
    res.json({ success: true, member });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getRoleDefinitions = async (req, res) => {
  try {
    let roles = await RoleDefinition.find().lean();
    if (roles.length === 0) {
      await RoleDefinition.insertMany(DEFAULT_ROLES);
      roles = await RoleDefinition.find().lean();
    }
    res.json({ success: true, roles });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const toggleRolePermission = async (req, res) => {
  try {
    const { id } = req.params;
    const { permission } = req.body;
    const role = await RoleDefinition.findById(id);
    if (!role) {
      return res.status(404).json({ success: false, message: "Role not found" });
    }
    const exists = role.permissions.includes(permission);
    role.permissions = exists
      ? role.permissions.filter((p) => p !== permission)
      : [...role.permissions, permission];
    await role.save();
    res.json({ success: true, role });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/* ================= STORE SETTINGS ================= */
export const getStoreSettings = async (req, res) => {
  try {
    let settings = await StoreSettings.findOne({ key: "default" }).lean();
    if (!settings) {
      settings = await StoreSettings.create({ key: "default" });
    }
    res.json({ success: true, settings });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const updateStoreSettings = async (req, res) => {
  try {
    const settings = await StoreSettings.findOneAndUpdate(
      { key: "default" },
      { ...req.body, key: "default" },
      { new: true, upsert: true }
    );
    res.json({ success: true, settings });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
