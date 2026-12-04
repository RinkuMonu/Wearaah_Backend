import mongoose from "mongoose";

const inventoryLogSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: true,
      index: true,
    },
    productName: { type: String, required: true },
    sku: { type: String, default: "" },
    variantId: { type: String },
    variantLabel: { type: String },
    previousStock: { type: Number, required: true },
    change: { type: Number, required: true },
    newStock: { type: Number, required: true },
    movementType: {
      type: String,
      enum: ["stock_added", "stock_removed", "manual_adjustment", "order_placed", "order_returned"],
      default: "manual_adjustment",
    },
    reason: {
      type: String,
      enum: ["restock", "damaged", "returned", "audit_correction", "order_fulfillment"],
      default: "restock",
    },
    note: { type: String, default: "" },
    performedBy: { type: String, default: "Admin" },
  },
  { timestamps: true }
);

const staffMemberSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    role: {
      type: String,
      enum: ["Super Admin", "Store Manager", "Inventory Lead", "Support Agent", "Finance Analyst"],
      default: "Store Manager",
    },
    department: { type: String, default: "Operations" },
    status: {
      type: String,
      enum: ["active", "invited", "suspended"],
      default: "invited",
    },
    lastActiveAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

const roleDefinitionSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      enum: ["Super Admin", "Store Manager", "Inventory Lead", "Support Agent", "Finance Analyst"],
      required: true,
      unique: true,
    },
    description: { type: String, default: "" },
    memberCount: { type: Number, default: 0 },
    permissions: [{ type: String }],
  },
  { timestamps: true }
);

const storeSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: "default", unique: true },
    general: {
      storeName: { type: String, default: "Wearaah Studio" },
      supportEmail: { type: String, default: "support@wearaah.com" },
      supportPhone: { type: String, default: "+91 1800 555 0199" },
      currency: { type: String, default: "INR" },
      timezone: { type: String, default: "Asia/Kolkata" },
      storeUrl: { type: String, default: "https://wearaah.com" },
    },
    shipping: {
      freeShippingThreshold: { type: Number, default: 1499 },
      standardRate: { type: Number, default: 99 },
      expressRate: { type: Number, default: 199 },
      internationalEnabled: { type: Boolean, default: false },
      defaultCarrier: { type: String, default: "Delhivery" },
    },
    tax: {
      taxEnabled: { type: Boolean, default: true },
      defaultTaxRate: { type: Number, default: 12 },
      pricesIncludeTax: { type: Boolean, default: true },
      taxIdNumber: { type: String, default: "GSTIN-27AAACW1234F1Z5" },
    },
    payments: {
      stripeEnabled: { type: Boolean, default: false },
      paypalEnabled: { type: Boolean, default: false },
      codEnabled: { type: Boolean, default: true },
      autoCapture: { type: Boolean, default: true },
    },
    notifications: {
      orderConfirmationEmail: { type: Boolean, default: true },
      lowStockAlerts: { type: Boolean, default: true },
      dailyDigest: { type: Boolean, default: true },
      slackWebhookEnabled: { type: Boolean, default: false },
    },
    security: {
      twoFactorRequired: { type: Boolean, default: false },
      sessionTimeoutMinutes: { type: Number, default: 60 },
      ipAllowlistEnabled: { type: Boolean, default: false },
    },
  },
  { timestamps: true }
);

export const InventoryLog = mongoose.model("InventoryLog", inventoryLogSchema);
export const StaffMember = mongoose.model("StaffMember", staffMemberSchema);
export const RoleDefinition = mongoose.model("RoleDefinition", roleDefinitionSchema);
export const StoreSettings = mongoose.model("StoreSettings", storeSettingsSchema);
