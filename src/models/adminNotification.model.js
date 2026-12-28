import mongoose from "mongoose";

const adminNotificationSchema = new mongoose.Schema(
  {
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    eventKey: {
      type: String,
      required: true,
    },
    type: {
      type: String,
      enum: ["order", "payment", "coupon", "review", "rating", "low_stock", "out_of_stock"],
      required: true,
    },
    title: {
      type: String,
      required: true,
    },
    description: {
      type: String,
      required: true,
    },
    customerName: {
      type: String,
      default: "Customer",
    },
    productName: String,
    productImage: String,
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
    },
    orderNumber: String,
    previousOrderStatus: String,
    orderStatus: String,
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
    },
    reviewId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Review",
    },
    couponCode: String,
    discountAmount: Number,
    paymentEventType: {
      type: String,
      enum: ["success", "refund"],
    },
    paymentAmount: Number,
    paymentMethod: String,
    transactionId: String,
    availableStock: Number,
    lowStockThreshold: Number,
    isRead: {
      type: Boolean,
      default: false,
    },
    readAt: Date,
  },
  { timestamps: true }
);

adminNotificationSchema.index({ adminId: 1, eventKey: 1 }, { unique: true });
adminNotificationSchema.index({ adminId: 1, isRead: 1, createdAt: -1 });

export default mongoose.model("AdminNotification", adminNotificationSchema);
