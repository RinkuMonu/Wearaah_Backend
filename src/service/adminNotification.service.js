import AdminNotification from "../models/adminNotification.model.js";
import User from "../models/roleWiseModal/user.modal.js";
import { getAdminIO } from "../config/socket.js";

export const publishAdminNotificationSafely = async (context, publish) => {
  try {
    await publish();
  } catch (error) {
    console.error(`Admin notification failed (${context}):`, error);
  }
};

export const emitAdminNotifications = (notifications) => {
  for (const notification of notifications) {
    getAdminIO()
      .to(`admin:${notification.adminId}`)
      .emit("admin:notification", notification);
  }
};

export const createAdminNotification = async (notification, { session } = {}) => {
  let adminsQuery = User.find({
    role: "superadmin",
    isActive: true,
    forceLogout: false,
  }).select("_id");
  if (session) adminsQuery = adminsQuery.session(session);
  const admins = await adminsQuery.lean();
  const created = [];

  for (const admin of admins) {
    const filter = { adminId: admin._id, eventKey: notification.eventKey };
    try {
      const options = { upsert: true, ...(session ? { session } : {}) };
      const result = await AdminNotification.updateOne(
        filter,
        { $setOnInsert: { ...notification, adminId: admin._id } },
        options
      );

      if (result.upsertedCount === 1) {
        let savedQuery = AdminNotification.findOne(filter);
        if (session) savedQuery = savedQuery.session(session);
        const saved = await savedQuery.lean();
        if (saved) created.push(saved);
      }
    } catch (error) {
      if (error.code === 11000) continue;
      throw error;
    }
  }

  if (!session) emitAdminNotifications(created);
  return created;
};

const orderDetails = (order) => ({
  customerName: order.shippingAddress?.fullName || "Customer",
  productName: order.items?.[0]?.productName || "",
  orderId: order._id,
  orderNumber: order.orderNumber,
  productId: order.items?.[0]?.productId,
});

const orderStatusLabels = {
  pending: "Pending",
  placed: "Placed",
  accepted_by_seller: "Processing",
  packed: "Processing",
  ready_for_pickup: "Processing",
  assigned_to_rider: "Processing",
  picked: "Shipped",
  out_for_delivery: "Shipped",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  returned: "Returned",
};

const formatOrderStatus = (status) =>
  orderStatusLabels[status] || String(status || "").replaceAll("_", " ");

export const notifyNewOrder = async (order) => {
  const details = orderDetails(order);
  await createAdminNotification({
    ...details,
    eventKey: `order:${order._id}:created`,
    type: "order",
    title: "New order placed",
    description: `${details.customerName} placed order ${order.orderNumber}.`,
    orderStatus: order.orderStatus,
  });

  if (order.coupon?.code) {
    await createAdminNotification({
      ...details,
      eventKey: `coupon:${order._id}:used`,
      type: "coupon",
      title: `Coupon ${order.coupon.code} used`,
      description: `${details.customerName} used coupon ${order.coupon.code} for a discount of ₹${Number(order.coupon.discountAmount || 0).toFixed(2)} on order ${order.orderNumber}.`,
      couponCode: order.coupon.code,
      discountAmount: order.coupon.discountAmount || 0,
    });
  }
};

export const notifyOrderStatusChanged = async (order, previousStatus, nextStatus) => {
  if (!previousStatus || previousStatus === nextStatus) return;

  const details = orderDetails(order);
  const previousLabel = formatOrderStatus(previousStatus);
  const nextLabel = formatOrderStatus(nextStatus);
  await createAdminNotification({
    ...details,
    eventKey: `order:${order._id}:status:${order.updatedAt?.getTime() || Date.now()}:${previousStatus}:${nextStatus}`,
    type: "order",
    title: `Order ${nextLabel.toLowerCase()}`,
    description: `Order ${order.orderNumber} for ${details.customerName} changed from ${previousLabel} to ${nextLabel}.`,
    previousOrderStatus: previousStatus,
    orderStatus: nextStatus,
  });
};

export const notifyPaymentSucceeded = async (
  order,
  { amount, paymentMethod, transactionId } = {}
) => {
  const walletAmount = Number(order.walletUsed || 0);
  const gatewayAmount = Number(order.gatewayAmount || 0);
  const defaultAmount =
    order.paymentMethod === "COD"
      ? Number(order.finalAmoutAfterCoinDeliverycharges || order.totalAmount || 0)
      : gatewayAmount + walletAmount;
  const paymentAmount = Number(amount ?? defaultAmount);
  if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) return;

  const details = orderDetails(order);
  const defaultMethod =
    walletAmount > 0
      ? gatewayAmount > 0
        ? `${order.paymentMethod} + Wallet`
        : "Wallet"
      : order.paymentMethod || "Unknown";
  const resolvedMethod = paymentMethod || defaultMethod;
  const resolvedTransactionId = transactionId || order.paymentTransactionId || "";
  const eventReference =
    resolvedTransactionId || `${resolvedMethod}:${paymentAmount.toFixed(2)}`;

  await createAdminNotification({
    ...details,
    eventKey: `payment:${order._id}:success:${eventReference}`,
    type: "payment",
    paymentEventType: "success",
    title: "Payment received",
    description: `${details.customerName} paid ₹${paymentAmount.toFixed(2)} for order ${order.orderNumber} via ${resolvedMethod}.`,
    paymentAmount,
    paymentMethod: resolvedMethod,
    transactionId: resolvedTransactionId || undefined,
  });
};

export const notifyRefundProcessed = async (
  order,
  { amount, paymentMethod, transactionId } = {}
) => {
  const paymentAmount = Number(
    amount ?? order.refundAmount ?? order.gatewayAmount ?? 0
  );
  if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) return;

  const details = orderDetails(order);
  const resolvedMethod = paymentMethod || order.paymentMethod || "Unknown";
  const resolvedTransactionId = transactionId || "";
  const eventReference =
    resolvedTransactionId ||
    order.refundedAt?.getTime() ||
    paymentAmount.toFixed(2);

  await createAdminNotification({
    ...details,
    eventKey: `payment:${order._id}:refund:${eventReference}`,
    type: "payment",
    paymentEventType: "refund",
    title: "Refund processed",
    description: `A refund of ₹${paymentAmount.toFixed(2)} for order ${order.orderNumber} was processed via ${resolvedMethod}.`,
    paymentAmount,
    paymentMethod: resolvedMethod,
    transactionId: resolvedTransactionId || undefined,
  });
};

export const notifyNewReview = async ({ review, customerName, productName }) => {
  const details = {
    customerName: customerName || "Customer",
    productName: productName || "Product",
    productId: review.productId,
    orderId: review.orderId || undefined,
    orderNumber: undefined,
    reviewId: review._id,
  };

  await createAdminNotification({
    ...details,
    eventKey: `review:${review._id}:submitted`,
    type: "review",
    title: "New product review",
    description: `${details.customerName} reviewed ${details.productName}: "${review.title || review.comment}".`,
  });

  await createAdminNotification({
    ...details,
    eventKey: `review:${review._id}:rating`,
    type: "rating",
    title: "New product rating",
    description: `${details.customerName} gave ${details.productName} a ${review.rating}-star rating.`,
  });
};
