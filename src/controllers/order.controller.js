import mongoose from "mongoose";
import crypto from "crypto";

import InvoiceOfflineModel from "../models/InvoiceOffline.model.js";
import Order from "../models/order.modal.js";
import Product from "../models/product.model.js";
import ProductVariant from "../models/productVariant.model.js";
import sellerModal from "../models/roleWiseModal/seller.modal.js";
import counterModel from "../models/counter.model.js";
import orderQueue from "../queues/orderQueues/order.queue.js";
import walletSystemModal from "../models/walletSystem.modal.js";
import superCoin from "../models/superCoin.js";
import WalletTransactionModal from "../models/WalletTransaction.modal.js";
import {
  emitAdminNotifications,
  notifyNewOrder,
  notifyOrderStatusChanged,
  notifyPaymentSucceeded,
  publishAdminNotificationSafely,
} from "../service/adminNotification.service.js";
import {
  reconcileProductInventory,
  restoreOrderInventory,
} from "../service/inventoryNotification.service.js";

// Coupon models
import Coupon from "../models/coupon.model.js";
import CouponUsage from "../models/CouponUsage.model.js";

// =====================================================
// COMMON HELPERS
// =====================================================

const getSellerForUser = async (userId, session = null) => {
  let query = sellerModal
    .findOne({ userId })
    .select("_id userId shopName invoicePrefix pickupDelivery GSTIN");

  if (session) query = query.session(session);

  return query;
};

const validObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

const buildPagination = (page, limit) => {
  const pageNumber = Math.max(1, Number.parseInt(page, 10) || 1);
  const pageSize = Math.min(
    100,
    Math.max(1, Number.parseInt(limit, 10) || 10)
  );

  return {
    pageNumber,
    pageSize,
    skip: (pageNumber - 1) * pageSize,
  };
};

const roundAmount = (amount) =>
  Number(Number(amount || 0).toFixed(2));

const idToString = (id) => {
  if (!id) return "";
  return id._id ? id._id.toString() : id.toString();
};

// =====================================================
// COUPON HELPERS
// =====================================================

/**
 * Calculate coupon discount using database coupon data.
 * Frontend discount amount is never trusted.
 */
const calculateCouponDiscount = async ({
  code,
  userId,
  totalAmount,
  deliveryCharge,
  orderItems,
  variantMap,
  sellerUserId,
  session,
}) => {
  if (!code || !String(code).trim()) {
    return {
      coupon: null,
      discountAmount: 0,
      shippingDiscount: 0,
      totalDiscount: 0,
    };
  }

  const normalizedCode = String(code).trim().toUpperCase();

  const coupon = await Coupon.findOne({
    code: normalizedCode,
  }).session(session);

  if (!coupon) {
    throw new Error("Invalid coupon code");
  }

  if (!coupon.isActive) {
    throw new Error("This coupon is currently inactive");
  }

  const now = new Date();

  if (coupon.startDate && now < new Date(coupon.startDate)) {
    throw new Error("This coupon is not active yet");
  }

  if (coupon.expiryDate && now > new Date(coupon.expiryDate)) {
    throw new Error("This coupon has expired");
  }

  if (Number(totalAmount) < Number(coupon.minimumOrderValue || 0)) {
    throw new Error(
      `Minimum order value for this coupon is ₹${coupon.minimumOrderValue}`
    );
  }

  // Global usage limit: 0 means unlimited.
  if (
    Number(coupon.usageLimit || 0) > 0 &&
    Number(coupon.totalUsedCount || 0) >= Number(coupon.usageLimit)
  ) {
    throw new Error("Coupon usage limit has been reached");
  }

  // Specific user restriction
  if (coupon.applicableScope === "specific_users") {
    const isAllowedUser = (coupon.applicableUsers || []).some(
      (allowedUser) => idToString(allowedUser) === idToString(userId)
    );

    if (!isAllowedUser) {
      throw new Error("This coupon is not available for your account");
    }
  }

  // Per-user usage limit
  const perUserLimit = Number(coupon.perUserLimit || 0);

  if (perUserLimit > 0) {
    const usageCount = await CouponUsage.countDocuments({
      coupon: coupon._id,
      user: userId,
    }).session(session);

    const userUsageSummary = (coupon.userUsage || []).find(
      (entry) => idToString(entry.user) === idToString(userId)
    );

    const savedUsageCount = Number(userUsageSummary?.usedCount || 0);

    if (Math.max(usageCount, savedUsageCount) >= perUserLimit) {
      throw new Error("You have already used this coupon maximum times");
    }
  }

  // First order restriction
  if (coupon.isFirstOrderOnly) {
    const previousOrder = await Order.exists({
      customerId: userId,
      $or: [
        { paymentStatus: "paid" },
        {
          orderStatus: {
            $in: [
              "placed",
              "accepted_by_seller",
              "packed",
              "shipped",
              "out_for_delivery",
              "delivered",
            ],
          },
        },
      ],
      orderStatus: { $ne: "cancelled" },
    }).session(session);

    if (previousOrder) {
      throw new Error("This coupon is valid only for your first order");
    }
  }

  // Calculate eligible product subtotal
  let eligibleSubtotal = 0;

  for (const orderItem of orderItems) {
    const variant = variantMap.get(orderItem.variantId.toString());

    if (!variant || !variant.productId) continue;

    const productId = idToString(variant.productId._id);
    const categoryId = idToString(variant.productId.categoryId);

    let isEligible = false;

    switch (coupon.applicableScope) {
      case "all":
      case "specific_users":
        isEligible = true;
        break;

      case "product":
        isEligible = (coupon.applicableProducts || []).some(
          (allowedProduct) =>
            idToString(allowedProduct) === productId
        );
        break;

      case "category":
        isEligible = (coupon.applicableCategories || []).some(
          (allowedCategory) =>
            idToString(allowedCategory) === categoryId
        );
        break;

      case "seller": {
        // applicableSellers references User, not Seller profile.
        isEligible = (coupon.applicableSellers || []).some(
          (allowedSellerUser) =>
            idToString(allowedSellerUser) === idToString(sellerUserId)
        );
        break;
      }

      default:
        throw new Error("Invalid coupon applicability scope");
    }

    if (isEligible) {
      eligibleSubtotal += Number(orderItem.totalAmountofqty || 0);
    }
  }

  eligibleSubtotal = roundAmount(eligibleSubtotal);

  if (
    ["product", "category", "seller"].includes(coupon.applicableScope) &&
    eligibleSubtotal <= 0
  ) {
    throw new Error("Coupon is not applicable to these products");
  }

  let discountAmount = 0;
  let shippingDiscount = 0;

  switch (coupon.discountType) {
    case "percentage": {
      discountAmount =
        (eligibleSubtotal * Number(coupon.discountValue || 0)) / 100;

      if (
        coupon.maxDiscountAmount != null &&
        Number(coupon.maxDiscountAmount) > 0
      ) {
        discountAmount = Math.min(
          discountAmount,
          Number(coupon.maxDiscountAmount)
        );
      }

      discountAmount = Math.min(discountAmount, eligibleSubtotal);
      break;
    }

    case "fixed": {
      discountAmount = Math.min(
        Number(coupon.discountValue || 0),
        eligibleSubtotal
      );
      break;
    }

    case "free_shipping": {
      shippingDiscount = Number(deliveryCharge || 0);
      break;
    }

    default:
      throw new Error("Invalid coupon discount type");
  }

  discountAmount = roundAmount(discountAmount);
  shippingDiscount = roundAmount(shippingDiscount);

  const totalDiscount = roundAmount(
    discountAmount + shippingDiscount
  );

  return {
    coupon,
    discountAmount,
    shippingDiscount,
    totalDiscount,
  };
};

/**
 * Record coupon usage only when the order is placed successfully
 * or the online payment callback confirms success.
 */
const recordCouponUsage = async ({
  couponId,
  userId,
  orderId,
  discountAmount,
  session,
}) => {
  if (!couponId || !userId || !orderId) return;

  // Prevent duplicate usage records for the same order.
  const existingUsage = await CouponUsage.findOne({
    coupon: couponId,
    order: orderId,
  }).session(session);

  if (existingUsage) return;

  const coupon = await Coupon.findById(couponId).session(session);

  if (!coupon) {
    throw new Error("Coupon not found while recording usage");
  }

  const usageLimit = Number(coupon.usageLimit || 0);

  if (
    usageLimit > 0 &&
    Number(coupon.totalUsedCount || 0) >= usageLimit
  ) {
    throw new Error("Coupon usage limit has been reached");
  }

  const perUserLimit = Number(coupon.perUserLimit || 0);

  if (perUserLimit > 0) {
    const usageCount = await CouponUsage.countDocuments({
      coupon: couponId,
      user: userId,
    }).session(session);

    const existingUserUsage = (coupon.userUsage || []).find(
      (entry) => idToString(entry.user) === idToString(userId)
    );

    const savedUsageCount = Number(
      existingUserUsage?.usedCount || 0
    );

    if (Math.max(usageCount, savedUsageCount) >= perUserLimit) {
      throw new Error("You have already used this coupon maximum times");
    }
  }

  await CouponUsage.create(
    [
      {
        coupon: couponId,
        user: userId,
        order: orderId,
        discountAmount: roundAmount(discountAmount),
        usedAt: new Date(),
      },
    ],
    { session }
  );

  coupon.totalUsedCount = Number(coupon.totalUsedCount || 0) + 1;

  const userUsage = (coupon.userUsage || []).find(
    (entry) => idToString(entry.user) === idToString(userId)
  );

  if (userUsage) {
    userUsage.usedCount = Number(userUsage.usedCount || 0) + 1;
  } else {
    coupon.userUsage.push({
      user: userId,
      usedCount: 1,
    });
  }

  await coupon.save({ session });
};

// =====================================================
// ZAAKPAY HELPERS
// =====================================================

// NOTE: Check these checksum field sequences against your
// merchant-specific Zaakpay integration documentation.

const ZAAKPAY_REQUEST_CHECKSUM_FIELDS = [
  "amount",
  "bankid",
  "buyerAddress",
  "buyerCity",
  "buyerCountry",
  "buyerEmail",
  "buyerFirstName",
  "buyerLastName",
  "buyerPhoneNumber",
  "buyerPincode",
  "buyerState",
  "couAiId",
  "couRefId",
  "currency",
  "isAutoRedirect",
  "isPasskeySupported",
  "merchantIdentifier",
  "merchantIpAddress",
  "mode",
  "orderId",
  "product1Description",
  "product2Description",
  "product3Description",
  "product4Description",
  "productDescription",
  "productInfo",
  "purpose",
  "returnUrl",
  "shipToAddress",
  "shipToCity",
  "shipToCountry",
  "shipToFirstname",
  "shipToLastname",
  "shipToPhoneNumber",
  "shipToPincode",
  "shipToState",
  "showMobile",
  "txnDate",
  "txnType",
  "zpPayOption",
];

const ZAAKPAY_RESPONSE_CHECKSUM_FIELDS = [
  "amount",
  "bank",
  "bankid",
  "cardId",
  "cardScheme",
  "cardToken",
  "cardhashid",
  "doRedirect",
  "orderId",
  "paymentMethod",
  "paymentMode",
  "responseCode",
  "responseDescription",
  "productDescription",
  "product1Description",
  "product2Description",
  "product3Description",
  "product4Description",
  "pgTransId",
  "pgTransTime",
  "extra1",
  "extra2",
  "tokenizedCardId",
  "orderAmount",
  "bankErrorCode",
  "bankErrorReason",
  "authCode",
  "bankRefNum",
];

const createZaakpayChecksum = (fields, orderedKeys, secretKey) => {
  const checksumString = orderedKeys
    .filter(
      (key) =>
        fields[key] !== undefined &&
        fields[key] !== null &&
        String(fields[key]) !== ""
    )
    .map((key) => `${key}=${fields[key]}&`)
    .join("");

  return crypto
    .createHmac("sha256", secretKey)
    .update(checksumString, "utf8")
    .digest("hex");
};

const verifyZaakpayChecksum = (data) => {
  const secretKey = process.env.ZAAKPAY_SECRET_KEY;

  if (!secretKey || !data?.checksum) return false;

  const received = String(data.checksum).trim().toLowerCase();
  const receivedBuffer = Buffer.from(received, "hex");
  if (!receivedBuffer.length) return false;

  const matchesChecksumString = (checksumString) => {
    const expected = crypto
      .createHmac("sha256", secretKey)
      .update(checksumString, "utf8")
      .digest("hex");
    const expectedBuffer = Buffer.from(expected, "hex");
    return (
      expectedBuffer.length === receivedBuffer.length &&
      crypto.timingSafeEqual(expectedBuffer, receivedBuffer)
    );
  };

  // 1. Documented ordered response fields with trailing '&'
  const orderedString = ZAAKPAY_RESPONSE_CHECKSUM_FIELDS
    .filter(
      (key) =>
        data[key] !== undefined &&
        data[key] !== null &&
        String(data[key]) !== ""
    )
    .map((key) => `${key}=${data[key]}&`)
    .join("");
  if (matchesChecksumString(orderedString)) return true;

  // 2. Alphabetically sorted non-empty response keys (with and without trailing '&')
  const sortedPairs = Object.keys(data)
    .filter(
      (key) =>
        key !== "checksum" &&
        data[key] !== undefined &&
        data[key] !== null &&
        String(data[key]) !== ""
    )
    .sort()
    .map((key) => `${key}=${data[key]}`);

  if (sortedPairs.length > 0) {
    if (matchesChecksumString(`${sortedPairs.join("&")}&`)) return true;
    if (matchesChecksumString(sortedPairs.join("&"))) return true;
  }

  console.error("Zaakpay checksum mismatch. Callback keys:", Object.keys(data));
  return false;
};

const getZaakpayGatewayUrl = () =>
  process.env.ZAAKPAY_ENVIRONMENT === "production"
    ? "https://api.zaakpay.com/api/paymentTransact/V8"
    : "https://zaakstaging.zaakpay.com/api/paymentTransact/V8";

const getZaakpayTxnType = () => "1";

// =====================================================
// CREATE ORDER
// =====================================================

export const createOrder = async (req, res) => {
  let session;
  let stockNotificationDocs = [];

  try {
    const {
      items,
      shippingAddress,
      paymentMethod,
      coinUsed = 0,
      walletUsed = 0,
      couponCode = null,
    } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Order items required",
      });
    }

    if (
      !["COD", "UPI", "CARD", "NETBANKING", "WALLET", "ONLINE"].includes(
        paymentMethod
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment method",
      });
    }

    if (
      !Number.isFinite(Number(coinUsed)) ||
      Number(coinUsed) < 0 ||
      !Number.isFinite(Number(walletUsed)) ||
      Number(walletUsed) < 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid coin or wallet amount",
      });
    }

    for (const item of items) {
      if (
        !item.variant ||
        !validObjectId(item.variant) ||
        !Number.isInteger(Number(item.quantity)) ||
        Number(item.quantity) <= 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Each item must have a valid variant ID and quantity greater than zero",
        });
      }
    }

    if (!shippingAddress) {
      return res.status(400).json({
        success: false,
        message: "Shipping address required",
      });
    }

    const usedCoins = Number(coinUsed);
    const requestedWalletAmount = Number(walletUsed);
    const variantIds = items.map((item) => item.variant);

    session = await mongoose.startSession();
    session.startTransaction();

    let wallet = null;

    // Deduct super coins
    if (usedCoins > 0) {
      wallet = await walletSystemModal.findOneAndUpdate(
        {
          ownerId: req.user.id,
          status: "active",
          superCoinBalance: { $gte: usedCoins },
        },
        {
          $inc: { superCoinBalance: -usedCoins },
        },
        {
          new: true,
          session,
        }
      );

      if (!wallet) {
        throw new Error("Insufficient super coins");
      }
    }

    const variants = await ProductVariant.find({
      _id: { $in: variantIds },
    })
      .session(session)
      .select(
        "variantTitle size color sku stock pricing status isActive productId sellerId"
      )
      .populate({
        path: "productId",
        select: "isdeliveryFree saleCount categoryId",
        options: { session },
      });

    const variantMap = new Map(
      variants.map((variant) => [variant._id.toString(), variant])
    );

    const orderItems = [];
    const productSales = new Map();
    const variantBulkOps = [];

    let totalAmount = 0;
    let hasPaidDelivery = false;
    let sellerId = null;

    for (const item of items) {
      const variant = variantMap.get(item.variant.toString());

      if (!variant || !variant.productId) {
        throw new Error("Product or variant not found");
      }

      if (!sellerId) sellerId = variant.sellerId;

      if (sellerId.toString() !== variant.sellerId.toString()) {
        throw new Error(
          "Multiple shop products in one order are not allowed"
        );
      }

      if (
        variant.status !== "approved" ||
        variant.isActive === false
      ) {
        throw new Error(
          `${variant.variantTitle} is not available for purchase`
        );
      }

      if (!variant.productId.isdeliveryFree) {
        hasPaidDelivery = true;
      }

      const quantity = Number(item.quantity);
      if (!Number.isInteger(quantity) || quantity <= 0) {
        throw new Error(`Invalid quantity for ${variant.variantTitle}`);
      }
      const sellingPrice = Number(variant.pricing?.sellingPrice);

      if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
        throw new Error(
          `Invalid selling price for ${variant.variantTitle}`
        );
      }

      const lineTotal = roundAmount(sellingPrice * quantity);
      totalAmount += lineTotal;

      orderItems.push({
        productId: variant.productId._id,
        variantId: variant._id,
        productName: variant.variantTitle,
        size: variant.size,
        color: variant.color,
        mrp: variant.pricing?.mrp,
        sellingPrice,
        costPrice:
          variant.pricing?.costPrice != null &&
            Number.isFinite(Number(variant.pricing.costPrice)) &&
            Number(variant.pricing.costPrice) >= 0
            ? Number(variant.pricing.costPrice)
            : null,
        quantity,
        totalAmountofqty: lineTotal,
        sku: variant.sku,
      });

      variantBulkOps.push({
        updateOne: {
          filter: {
            _id: variant._id,
            stock: { $gte: quantity },
            status: "approved",
            isActive: true,
          },
          update: { $inc: { stock: -quantity } },
        },
      });

      const productId = variant.productId._id.toString();

      productSales.set(
        productId,
        (productSales.get(productId) || 0) + quantity
      );
    }

    const stockUpdate = await ProductVariant.bulkWrite(variantBulkOps, { session });
    if (stockUpdate.modifiedCount !== variantBulkOps.length) {
      throw new Error("Insufficient stock. Please update your cart and try again.");
    }

    let seller = await sellerModal
      .findById(sellerId)
      .select("_id userId")
      .session(session);

    // Products/variants created by admin or seller may store User._id in sellerId
    if (!seller) {
      seller = await sellerModal
        .findOne({ userId: sellerId })
        .select("_id userId")
        .session(session);
    }

    // Fallback to platform default seller (e.g., for superadmin-created catalog items)
    if (!seller) {
      seller = await sellerModal
        .findOne({ kycStatus: "verified" })
        .select("_id userId")
        .session(session);
    }

    if (!seller) {
      seller = await sellerModal
        .findOne()
        .select("_id userId")
        .session(session);
    }

    if (!seller) {
      throw new Error("Seller not found for selected products");
    }

    // Delivery charge before coupon
    const deliveryCharge = hasPaidDelivery ? 50 : 0;

    // Validate and calculate coupon using database data
    const couponResult = await calculateCouponDiscount({
      code: couponCode,
      userId: req.user.id,
      totalAmount,
      deliveryCharge,
      orderItems,
      variantMap,
      sellerUserId: seller.userId,
      session,
    });

    const appliedCoupon = couponResult.coupon;
    const couponDiscount = couponResult.discountAmount;
    const shippingDiscount = couponResult.shippingDiscount;
    const totalCouponDiscount = couponResult.totalDiscount;

    const finalDeliveryCharge = Math.max(
      0,
      roundAmount(deliveryCharge - shippingDiscount)
    );

    // Update product sale count
    if (productSales.size) {
      const productBulkOps = [...productSales.entries()].map(
        ([productId, quantity]) => ({
          updateOne: {
            filter: { _id: productId },
            update: { $inc: { saleCount: quantity } },
          },
        })
      );

      await Product.bulkWrite(productBulkOps, { session });
    }

    const platformCommission = roundAmount(
      (totalAmount * 10) / 100
    );

    const sellerAmount = roundAmount(
      totalAmount - platformCommission
    );

    const finalAmount = roundAmount(
      totalAmount -
      couponDiscount +
      finalDeliveryCharge -
      usedCoins
    );

    if (finalAmount < 0) {
      throw new Error(
        "Coin amount cannot exceed payable order amount after coupon discount"
      );
    }

    let gatewayAmount = finalAmount;
    let walletUsedAmount = 0;

    // Deduct customer wallet amount
    if (requestedWalletAmount > 0) {
      const customerWallet = await walletSystemModal
        .findOne({
          ownerId: req.user.id,
          status: "active",
        })
        .session(session);

      if (!customerWallet) {
        throw new Error("Wallet not found");
      }

      walletUsedAmount = Math.min(
        customerWallet.availableBalance,
        finalAmount,
        requestedWalletAmount
      );

      if (walletUsedAmount > 0) {
        const walletUpdate = await walletSystemModal.updateOne(
          {
            _id: customerWallet._id,
            availableBalance: { $gte: walletUsedAmount },
          },
          {
            $inc: { availableBalance: -walletUsedAmount },
          },
          { session }
        );

        if (walletUpdate.modifiedCount !== 1) {
          throw new Error(
            "Wallet balance update failed. Please try again"
          );
        }

        wallet = customerWallet;
      }

      gatewayAmount = roundAmount(
        finalAmount - walletUsedAmount
      );
    }

    // COD does not require Zaakpay
    if (paymentMethod === "COD") {
      gatewayAmount = 0;
    }

    // Generate a separate alphanumeric Zaakpay order ID
    const pgOrderId =
      gatewayAmount > 0
        ? `ZP${Date.now()}${crypto.randomBytes(4).toString("hex")}`
        : undefined;

    const isImmediatelyPaid =
      paymentMethod !== "COD" && gatewayAmount === 0;

    const order = new Order({
      customerId: req.user.id,
      sellerId: seller._id,
      sellerUserId: seller.userId,
      items: orderItems,
      shippingAddress,
      paymentMethod,
      salesChannel: "website",

      paymentStatus:
        paymentMethod === "COD"
          ? "pending"
          : gatewayAmount > 0
            ? "pending"
            : "paid",

      isPaid: isImmediatelyPaid,
      ...(isImmediatelyPaid ? { paidAt: new Date() } : {}),

      orderStatus: gatewayAmount > 0 ? "pending" : "placed",
      inventoryDeductedAt: new Date(),

      totalAmount,
      deliveryCharge: finalDeliveryCharge,
      coinUsed: usedCoins,
      walletUsed: walletUsedAmount,

      finalAmoutAfterCoinDeliverycharges: finalAmount,
      gatewayAmount,
      pgOrderId,
      platformCommission,
      sellerAmount,

      // Save coupon details in order
      coupon: appliedCoupon
        ? {
          code: appliedCoupon.code,
          couponId: appliedCoupon._id,
          discountAmount: totalCouponDiscount,
        }
        : {
          code: null,
          couponId: null,
          discountAmount: 0,
        },
    });

    await order.save({ session });

    // Record coupon usage for COD and immediately paid orders.
    // Zaakpay coupon usage is recorded only after successful callback.
    if (
      appliedCoupon &&
      (paymentMethod === "COD" || isImmediatelyPaid)
    ) {
      await recordCouponUsage({
        couponId: appliedCoupon._id,
        userId: req.user.id,
        orderId: order._id,
        discountAmount: totalCouponDiscount,
        session,
      });
    }

    let gatewayResponse = null;

    // Create Zaakpay payment request
    if (gatewayAmount > 0) {
      const merchantIdentifier = process.env.ZAAKPAY_MERCHANT_CODE;
      const secretKey = process.env.ZAAKPAY_SECRET_KEY;
      const returnUrl =
        process.env.PAYIN_CALLBACK_URL ||
        process.env.CALLBACK_URL ||
        (process.env.ZAAKPAY_ENVIRONMENT === "production"
          ? "https://api.wearaah.com/api/order/paymentCallback"
          : `${req.protocol}://${req.get("host")}/api/order/paymentCallback`);

      if (!merchantIdentifier || !secretKey || !returnUrl) {
        throw new Error(
          "Zaakpay configuration missing. Check ZAAKPAY_MERCHANT_CODE, ZAAKPAY_SECRET_KEY and PAYIN_CALLBACK_URL/CALLBACK_URL"
        );
      }

      // Zaakpay amount is in paise
      const amountInPaise = String(
        Math.round(Number(gatewayAmount) * 100)
      );

      if (
        !/^\d+$/.test(amountInPaise) ||
        Number(amountInPaise) < 100
      ) {
        throw new Error(
          "Zaakpay payment amount must be at least Rs. 1"
        );
      }

      if (
        process.env.ZAAKPAY_ENVIRONMENT !== "production" &&
        Number(amountInPaise) > 200000
      ) {
        throw new Error(
          "Zaakpay staging supports a maximum transaction amount of Rs. 2,000"
        );
      }

      const firstName = String(
        shippingAddress?.fullName || req.user?.name || "Customer"
      )
        .trim()
        .split(/\s+/)[0]
        .slice(0, 50);
      const phoneDigits = String(
        shippingAddress?.mobile || req.user?.mobile || ""
      )
        .replace(/\D/g, "")
        .slice(-10);

      const paymentFields = {
        amount: amountInPaise,
        buyerEmail: req.user.email || "customer@wearaah.com",
        buyerFirstName: firstName || "Customer",
        ...(phoneDigits ? { buyerPhoneNumber: phoneDigits } : {}),
        currency: "INR",
        merchantIdentifier,
        orderId: pgOrderId,
        productDescription: "Wearaah Order Payment",
        returnUrl,
        txnDate: new Date().toISOString().slice(0, 10),
        txnType: getZaakpayTxnType(paymentMethod),
        mode:
          process.env.ZAAKPAY_MODE ||
          (process.env.ZAAKPAY_ENVIRONMENT === "production" ? "1" : "0"),
        ...(process.env.ZAAKPAY_PAY_OPTION
          ? { zpPayOption: process.env.ZAAKPAY_PAY_OPTION }
          : {}),
      };

      paymentFields.checksum = createZaakpayChecksum(
        paymentFields,
        ZAAKPAY_REQUEST_CHECKSUM_FIELDS,
        secretKey
      );

      gatewayResponse = {
        gatewayUrl: getZaakpayGatewayUrl(),
        method: "POST",
        fields: paymentFields,
      };
    }

    // Wallet transaction record
    if (walletUsedAmount > 0 && wallet) {
      const updatedWallet = await walletSystemModal
        .findById(wallet._id)
        .select("availableBalance")
        .session(session);

      await WalletTransactionModal.create(
        [
          {
            walletId: wallet._id,
            ownerId: req.user.id,
            type: "debit",
            reasonSource: "order_payment",
            description: `Order payment for order no ${order.orderNumber}`,
            amount: walletUsedAmount,
            referenceId: order._id,
            referenceModel: "Order",
            status: gatewayAmount > 0 ? "pending" : "completed",
            balanceAfter: updatedWallet?.availableBalance ?? 0,
          },
        ],
        { session }
      );
    }

    // Super coin transaction record
    if (usedCoins > 0) {
      const updatedCoinWallet = await walletSystemModal
        .findOne({
          ownerId: req.user.id,
          status: "active",
        })
        .session(session);

      await superCoin.create(
        [
          {
            userId: req.user.id,
            type: "debit",
            amount: usedCoins,
            status: gatewayAmount > 0 ? "pending" : "completed",
            source: "order_use",
            orderId: order._id,
            balanceAfter:
              updatedCoinWallet?.superCoinBalance ?? 0,
            description: `Order payment for order no ${order.orderNumber}`,
          },
        ],
        { session }
      );
    }

    stockNotificationDocs = await reconcileProductInventory(
      [...productSales.keys()],
      { session }
    );

    await session.commitTransaction();
    await session.endSession();
    session = null;

    if (stockNotificationDocs.length > 0) {
      await publishAdminNotificationSafely(
        `inventory after order ${order.orderNumber}`,
        () => emitAdminNotifications(stockNotificationDocs)
      );
    }

    if (gatewayAmount === 0) {
      await publishAdminNotificationSafely(
        `new order ${order.orderNumber}`,
        () => notifyNewOrder(order)
      );
      if (order.paymentStatus === "paid" && Number(order.walletUsed) > 0) {
        await publishAdminNotificationSafely(
          `wallet payment ${order.orderNumber}`,
          () => notifyPaymentSucceeded(order)
        );
      }
    }

    return res.status(201).json({
      success: true,
      message: "Order created successfully",
      paymentRequired: gatewayAmount > 0,
      paymentOptions: gatewayResponse,
      order,
    });
  } catch (error) {
    console.error("Order create error:", error);

    if (session?.inTransaction()) {
      await session.abortTransaction();
    }

    if (session) {
      await session.endSession();
    }

    return res.status(500).json({
      success: false,
      message: "Order creation failed",
      error: error.message,
    });
  }
};

// =====================================================
// ZAAKPAY PAYMENT CALLBACK
// =====================================================

export const paymentCallback = async (req, res) => {
  let session;
  let stockNotificationDocs = [];

  try {
    const data =
      req.body && Object.keys(req.body).length > 0 ? req.body : req.query || {};

    const isBrowserRedirect = Boolean(
      req.headers.accept?.includes("text/html") ||
        req.method === "GET" ||
        req.headers["content-type"]?.includes("application/x-www-form-urlencoded")
    );
    const isLocalRequest =
      (req.get("host") || "").includes("localhost") ||
      (req.get("host") || "").includes("127.0.0.1");
    const frontendUrl = (
      process.env.FRONTEND_URL ||
      (isLocalRequest ? "http://localhost:5173" : "https://wearaah.com")
    ).replace(/\/+$/, "");

    console.log(
      "Zaakpay callback received for order:",
      data.orderId
    );

    if (!data.orderId || !data.responseCode || !data.checksum) {
      if (isBrowserRedirect) {
        return res.redirect(`${frontendUrl}/checkout?payment=failed&reason=incomplete`);
      }
      return res.status(400).json({
        success: false,
        message: "Incomplete Zaakpay callback",
      });
    }

    if (!verifyZaakpayChecksum(data)) {
      console.error(
        "Zaakpay callback checksum verification failed"
      );

      if (isBrowserRedirect) {
        return res.redirect(`${frontendUrl}/checkout?payment=failed&reason=checksum`);
      }

      return res.status(400).json({
        success: false,
        message: "Invalid Zaakpay checksum",
      });
    }

    session = await mongoose.startSession();
    session.startTransaction();

    const order = await Order.findOne({
      pgOrderId: String(data.orderId),
    }).session(session);

    if (!order) {
      await session.abortTransaction();
      await session.endSession();
      session = null;

      return res.status(404).json({
        success: false,
        message: "Order not found for this Zaakpay transaction",
      });
    }

    // Prevent duplicate callback processing
    if (
      ["paid", "failed", "refunded"].includes(order.paymentStatus)
    ) {
      await session.commitTransaction();
      await session.endSession();
      session = null;

      if (order.paymentStatus === "paid") {
        await publishAdminNotificationSafely(
          `paid order ${order.orderNumber}`,
          () => notifyNewOrder(order)
        );
        await publishAdminNotificationSafely(
          `payment ${order.orderNumber}`,
          () => notifyPaymentSucceeded(order)
        );
      }

      if (isBrowserRedirect) {
        return res.redirect(
          order.paymentStatus === "paid"
            ? `${frontendUrl}/order-success?orderId=${order._id}`
            : `${frontendUrl}/checkout?payment=failed&orderId=${order._id}`
        );
      }

      return res.status(200).json({
        success: true,
        message: "Payment callback already processed",
        orderId: order._id,
        orderNumber: order.orderNumber,
      });
    }

    const callbackAmount = Number(data.amount);
    const expectedAmount = Math.round(
      Number(order.gatewayAmount) * 100
    );

    if (
      !Number.isFinite(callbackAmount) ||
      callbackAmount !== expectedAmount
    ) {
      await session.abortTransaction();
      await session.endSession();
      session = null;

      return res.status(400).json({
        success: false,
        message: "Zaakpay amount does not match order amount",
      });
    }

    const previousOrderStatus = order.orderStatus;
    const isSuccess = String(data.responseCode) === "100";

    order.paymentStatus = isSuccess ? "paid" : "failed";
    order.isPaid = isSuccess;

    if (isSuccess) {
      order.paidAt = new Date();
    }

    order.orderStatus = isSuccess ? "placed" : "cancelled";
    order.settlementStatus = isSuccess
      ? "locked"
      : "order_cancelled";

    order.paymentTransactionId =
      data.pgTransId || order.paymentTransactionId;

    await order.save({ session });

    // Record coupon usage only after successful Zaakpay payment.
    if (isSuccess && order.coupon?.couponId) {
      await recordCouponUsage({
        couponId: order.coupon.couponId,
        userId: order.customerId,
        orderId: order._id,
        discountAmount: order.coupon.discountAmount,
        session,
      });
    }

    const walletTxn = await WalletTransactionModal.findOne({
      referenceId: order._id,
    }).session(session);

    const coinTxn = await superCoin.findOne({
      orderId: order._id,
    }).session(session);

    if (isSuccess) {
      if (walletTxn) {
        await WalletTransactionModal.updateOne(
          { _id: walletTxn._id },
          { $set: { status: "completed" } },
          { session }
        );
      }

      if (coinTxn) {
        await superCoin.updateOne(
          { _id: coinTxn._id },
          { $set: { status: "completed" } },
          { session }
        );
      }
    } else {
      if (walletTxn) {
        await WalletTransactionModal.updateOne(
          { _id: walletTxn._id },
          { $set: { status: "failed" } },
          { session }
        );
      }

      if (coinTxn) {
        await superCoin.updateOne(
          { _id: coinTxn._id },
          { $set: { status: "failed" } },
          { session }
        );
      }

      // Restore product sales count
      if (order.items?.length) {
        const productBulk = order.items.map((item) => ({
          updateOne: {
            filter: { _id: item.productId },
            update: { $inc: { saleCount: -item.quantity } },
          },
        }));

        await Product.bulkWrite(productBulk, { session });
      }

      stockNotificationDocs = await restoreOrderInventory(order, session);

      // Restore wallet balance
      if (order.walletUsed > 0) {
        await walletSystemModal.updateOne(
          {
            ownerId: order.customerId,
            status: "active",
          },
          {
            $inc: { availableBalance: order.walletUsed },
          },
          { session }
        );
      }

      // Restore super coin balance
      if (order.coinUsed > 0) {
        await walletSystemModal.updateOne(
          {
            ownerId: order.customerId,
            status: "active",
          },
          {
            $inc: { superCoinBalance: order.coinUsed },
          },
          { session }
        );
      }
    }

    await session.commitTransaction();
    await session.endSession();
    session = null;

    if (isSuccess) {
      await publishAdminNotificationSafely(
        `paid order ${order.orderNumber}`,
        () => notifyNewOrder(order)
      );
      await publishAdminNotificationSafely(
        `payment ${order.orderNumber}`,
        () => notifyPaymentSucceeded(order)
      );
    } else {
      await publishAdminNotificationSafely(
        `failed payment order ${order.orderNumber}`,
        () => notifyOrderStatusChanged(
          order,
          previousOrderStatus,
          order.orderStatus
        )
      );
    }

    if (stockNotificationDocs.length > 0) {
      await publishAdminNotificationSafely(
        `inventory after failed order ${order.orderNumber}`,
        () => emitAdminNotifications(stockNotificationDocs)
      );
    }

    if (isBrowserRedirect) {
      return res.redirect(
        isSuccess
          ? `${frontendUrl}/order-success?orderId=${order._id}`
          : `${frontendUrl}/checkout?payment=failed&orderId=${order._id}`
      );
    }

    return res.status(200).json({
      success: true,
      message: isSuccess
        ? "Zaakpay payment successful"
        : "Zaakpay payment failed; order balances and stock restored",
      orderId: order._id,
      orderNumber: order.orderNumber,
    });
  } catch (error) {
    console.error(
      "Error in Zaakpay payment callback:",
      error
    );

    if (session?.inTransaction()) {
      await session.abortTransaction();
    }

    if (session) {
      await session.endSession();
    }

    return res.status(500).json({
      success: false,
      message: "Payment callback processing failed",
      error: error.message,
    });
  }
};

// =====================================================
// CANCEL ORDER
// =====================================================

export const cancelOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const { reason } = req.body;

    if (!reason || typeof reason !== "string" || !reason.trim()) {
      return res.status(400).json({
        success: false,
        message: "Please provide a cancellation reason",
      });
    }

    if (!validObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid order ID",
      });
    }

    const order = await Order.findById(id);

    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found",
      });
    }

    if (order.customerId.toString() !== userId.toString()) {
      return res.status(403).json({
        success: false,
        message: "Not allowed",
      });
    }

    if (
      order.orderStatus === "cancelled" ||
      order.paymentStatus === "refunded"
    ) {
      return res.status(400).json({
        success: false,
        message: "Order already cancelled or refunded",
      });
    }

    if (
      [
        "shipped",
        "picked",
        "out_for_delivery",
        "delivered",
        "returned",
      ].includes(order.orderStatus)
    ) {
      return res.status(400).json({
        success: false,
        message: "Order cannot be cancelled at this moment",
      });
    }

    let walletRefund = 0;
    let upiRefund = 0;

    if (order.paymentStatus === "paid") {
      walletRefund = order.walletUsed || 0;
      upiRefund = order.gatewayAmount || 0;
    }

    const totalRefund = walletRefund + upiRefund;

    order.paymentStatus =
      order.paymentStatus === "paid"
        ? "refunded"
        : order.paymentStatus;
    order.refundStatus = "pending";

    const previousStatus = order.orderStatus;
    order.orderStatus = "cancelled";
    order.settlementStatus = "order_cancelled";
    order.cancelReason = reason.trim();
    order.refundAmount = totalRefund;
    order.refundedAt =
      totalRefund > 0 ? new Date() : undefined;

    await order.save();

    await orderQueue.add(
      "order_cancelled",
      {
        orderId: order._id,
        orderNumber: order.orderNumber,
        items: order.items,
        walletRefund,
        upiRefund,
        userId: order.customerId,
        paymentMethod: order.paymentMethod,
      },
      { jobId: `cancel-${order._id}` }
    );

    await publishAdminNotificationSafely(
      `cancelled order ${order.orderNumber}`,
      () => notifyOrderStatusChanged(order, previousStatus, order.orderStatus)
    );

    return res.json({
      success: true,
      message: "Order cancelled successfully",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// =====================================================
// GET ORDERS
// =====================================================

export const getOrders = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      orderNumber,
      customerId,
      sellerId,
      riderId,
      productId,
      orderStatus,
      settlementStatus,
      paymentMethod,
    } = req.query;

    const { pageNumber, pageSize, skip } = buildPagination(
      page,
      limit
    );

    const role = req.user.role;
    const match = {};

    if (role === "customer") {
      match.customerId = new mongoose.Types.ObjectId(req.user.id);
    } else if (role === "seller") {
      const seller = await getSellerForUser(req.user.id);

      if (!seller) {
        return res.status(403).json({
          success: false,
          message: "Seller profile not found",
        });
      }

      match.sellerId = seller._id;
    } else if (role === "rider") {
      match.riderUserId = new mongoose.Types.ObjectId(req.user.id);
    } else if (role !== "superadmin") {
      return res.status(403).json({
        success: false,
        message: "Not allowed to view orders",
      });
    }

    if (orderNumber) {
      match.orderNumber = {
        $regex: String(orderNumber),
        $options: "i",
      };
    }

    if (customerId && validObjectId(customerId)) {
      const requestedCustomerId = new mongoose.Types.ObjectId(
        customerId
      );

      if (
        role === "customer" &&
        requestedCustomerId.toString() !== req.user.id.toString()
      ) {
        return res.status(403).json({
          success: false,
          message: "Not allowed to view another customer's orders",
        });
      }

      match.customerId = requestedCustomerId;
    }

    if (sellerId && validObjectId(sellerId)) {
      const requestedSellerId = new mongoose.Types.ObjectId(sellerId);

      if (
        role === "seller" &&
        !requestedSellerId.equals(match.sellerId)
      ) {
        return res.status(403).json({
          success: false,
          message: "Not allowed to view another seller's orders",
        });
      }

      match.sellerId = requestedSellerId;
    }

    if (riderId && validObjectId(riderId)) {
      match.riderId = new mongoose.Types.ObjectId(riderId);
    }

    if (orderStatus) match.orderStatus = orderStatus;
    if (settlementStatus) {
      match.settlementStatus = settlementStatus;
    }
    if (paymentMethod) match.paymentMethod = paymentMethod;

    if (productId && validObjectId(productId)) {
      match["items.productId"] = new mongoose.Types.ObjectId(
        productId
      );
    }

    const pipeline = [
      { $match: match },
      {
        $lookup: {
          from: "users",
          localField: "customerId",
          foreignField: "_id",
          as: "customer",
        },
      },
      {
        $lookup: {
          from: "riders",
          localField: "riderId",
          foreignField: "_id",
          as: "rider",
        },
      },
      {
        $unwind: {
          path: "$customer",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $unwind: {
          path: "$rider",
          preserveNullAndEmptyArrays: true,
        },
      },
      { $sort: { createdAt: -1 } },
      {
        $facet: {
          data: [{ $skip: skip }, { $limit: pageSize }],
          totalCount: [{ $count: "count" }],
        },
      },
    ];

    const result = await Order.aggregate(pipeline);

    const orders = result[0]?.data || [];
    const totalCount = result[0]?.totalCount[0]?.count || 0;

    // Enrich order items with variant/product images
    const variantIds = [];
    const productIds = [];
    orders.forEach((ord) => {
      (ord.items || []).forEach((it) => {
        if (it.variantId) variantIds.push(it.variantId);
        if (it.productId) productIds.push(it.productId);
      });
    });

    if (variantIds.length > 0 || productIds.length > 0) {
      const [variantsList, productsList] = await Promise.all([
        variantIds.length
          ? ProductVariant.find({ _id: { $in: variantIds } })
              .select("_id variantImages")
              .lean()
          : [],
        productIds.length
          ? Product.find({ _id: { $in: productIds } })
              .select("_id productImage colorVariants")
              .lean()
          : [],
      ]);

      const variantImgMap = new Map(
        variantsList.map((v) => [
          String(v._id),
          (v.variantImages || []).map((img) => img?.url || img).filter(Boolean),
        ])
      );

      const productImgMap = new Map(
        productsList.map((p) => {
          const pImgs = (Array.isArray(p.productImage) ? p.productImage : [p.productImage])
            .map((img) => img?.url || img)
            .filter(Boolean);
          const cvImgs = (p.colorVariants || [])
            .flatMap((cv) => (cv?.images || []).map((img) => img?.url || img))
            .filter(Boolean);
          return [String(p._id), [...pImgs, ...cvImgs]];
        })
      );

      orders.forEach((ord) => {
        if (!Array.isArray(ord.items)) return;
        ord.items = ord.items.map((it) => {
          const vImgs = variantImgMap.get(String(it.variantId || "")) || [];
          const pImgs = productImgMap.get(String(it.productId || "")) || [];
          const merged = [...vImgs, ...pImgs];
          const primary = it.image || merged[0] || "";
          return {
            ...it,
            image: primary,
            images: merged.length ? merged : primary ? [primary] : [],
          };
        });
      });
    }

    return res.status(200).json({
      success: true,
      orders,
      currentPage: pageNumber,
      totalPages: Math.ceil(totalCount / pageSize),
      totalCount,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to fetch orders",
      error: error.message,
    });
  }
};

// =====================================================
// GET ALL ORDERS
// =====================================================

export const getAllOrders = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      orderNumber,
      customerId,
      sellerId,
      riderId,
      productId,
      orderStatus,
      settlementStatus,
      paymentMethod,
    } = req.query;

    const { pageNumber, pageSize, skip } = buildPagination(
      page,
      limit
    );

    const role = req.user.role;
    const match = {};

    if (role === "seller") {
      const seller = await getSellerForUser(req.user.id);

      if (!seller) {
        return res.status(403).json({
          success: false,
          message: "Seller profile not found",
        });
      }

      match.sellerId = seller._id;
    } else if (role !== "superadmin") {
      return res.status(403).json({
        success: false,
        message: "Not allowed to view all orders",
      });
    }

    if (orderNumber) {
      match.orderNumber = {
        $regex: String(orderNumber),
        $options: "i",
      };
    }

    if (customerId && validObjectId(customerId)) {
      match.customerId = new mongoose.Types.ObjectId(customerId);
    }

    if (sellerId && validObjectId(sellerId)) {
      const requestedSellerId = new mongoose.Types.ObjectId(
        sellerId
      );

      if (
        role === "seller" &&
        !requestedSellerId.equals(match.sellerId)
      ) {
        return res.status(403).json({
          success: false,
          message: "Not allowed to view another seller's orders",
        });
      }

      match.sellerId = requestedSellerId;
    }

    if (riderId && validObjectId(riderId)) {
      match.riderId = new mongoose.Types.ObjectId(riderId);
    }

    if (orderStatus) match.orderStatus = orderStatus;
    if (settlementStatus) {
      match.settlementStatus = settlementStatus;
    }
    if (paymentMethod) match.paymentMethod = paymentMethod;

    if (productId && validObjectId(productId)) {
      match["items.productId"] = new mongoose.Types.ObjectId(
        productId
      );
    }

    const pipeline = [
      { $match: match },
      {
        $lookup: {
          from: "users",
          localField: "customerId",
          foreignField: "_id",
          as: "customer",
        },
      },
      {
        $lookup: {
          from: "sellers",
          localField: "sellerId",
          foreignField: "_id",
          as: "seller",
        },
      },
      {
        $lookup: {
          from: "riders",
          localField: "riderId",
          foreignField: "_id",
          as: "rider",
        },
      },
      {
        $unwind: {
          path: "$customer",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $unwind: {
          path: "$seller",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $unwind: {
          path: "$rider",
          preserveNullAndEmptyArrays: true,
        },
      },
      { $sort: { createdAt: -1 } },
      {
        $facet: {
          data: [{ $skip: skip }, { $limit: pageSize }],
          totalCount: [{ $count: "count" }],
          stats: [
            {
              $group: {
                _id: null,

                lockedAmount: {
                  $sum: {
                    $cond: [
                      {
                        $in: [
                          "$orderStatus",
                          [
                            "placed",
                            "accepted_by_seller",
                            "packed",
                            "out_for_delivery",
                          ],
                        ],
                      },
                      "$sellerAmount",
                      0,
                    ],
                  },
                },

                deliveredAmount: {
                  $sum: {
                    $cond: [
                      { $eq: ["$orderStatus", "delivered"] },
                      "$sellerAmount",
                      0,
                    ],
                  },
                },

                deliveredCount: {
                  $sum: {
                    $cond: [
                      { $eq: ["$orderStatus", "delivered"] },
                      1,
                      0,
                    ],
                  },
                },

                cancelledCount: {
                  $sum: {
                    $cond: [
                      { $eq: ["$orderStatus", "cancelled"] },
                      1,
                      0,
                    ],
                  },
                },

                returnedCount: {
                  $sum: {
                    $cond: [
                      { $eq: ["$orderStatus", "returned"] },
                      1,
                      0,
                    ],
                  },
                },

                totalAmount: {
                  $sum: {
                    $cond: [
                      { $eq: ["$orderStatus", "delivered"] },
                      "$sellerAmount",
                      0,
                    ],
                  },
                },

                totalCount: { $sum: 1 },
              },
            },
          ],
        },
      },
    ];

    const result = await Order.aggregate(pipeline);

    const orders = result[0]?.data || [];
    const totalCount = result[0]?.totalCount[0]?.count || 0;
    const stats = result[0]?.stats[0] || {};

    return res.status(200).json({
      success: true,
      orders,
      currentPage: pageNumber,
      totalPages: Math.ceil(totalCount / pageSize),
      totalCount,

      stats: {
        lockedAmount: stats.lockedAmount || 0,
        deliveredAmount: stats.deliveredAmount || 0,
        deliveredCount: stats.deliveredCount || 0,
        cancelledCount: stats.cancelledCount || 0,
        returnedCount: stats.returnedCount || 0,
        totalAmount: stats.totalAmount || 0,
        totalCount: stats.totalCount || 0,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to fetch orders",
      error: error.message,
    });
  }
};

// =====================================================
// GET ORDER BY ID
// =====================================================

export const getOrderById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!validObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid order ID",
      });
    }

    const order = await Order.findById(id)
      .populate("items.productId", "name productImage colorVariants")
      .populate("items.variantId", "color size variantTitle variantImages");

    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found",
      });
    }

    const role = req.user.role;
    let allowed = role === "superadmin";

    if (role === "customer") {
      allowed =
        order.customerId.toString() === req.user.id.toString();
    } else if (role === "seller") {
      const seller = await getSellerForUser(req.user.id);

      allowed = Boolean(
        seller &&
        order.sellerId.toString() === seller._id.toString()
      );
    } else if (role === "rider") {
      allowed = Boolean(
        order.riderUserId &&
        order.riderUserId.toString() === req.user.id.toString()
      );
    }

    if (!allowed) {
      return res.status(403).json({
        success: false,
        message: "Not allowed to view this order",
      });
    }

    return res.status(200).json({
      success: true,
      order,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// =====================================================
// GENERATE OFFLINE INVOICE NUMBER
// =====================================================

const generateInvoiceNumber = async (sellerPrefix, session) => {
  const counter = await counterModel.findOneAndUpdate(
    { name: `invoice_${sellerPrefix}` },
    { $inc: { seq: 1 } },
    {
      new: true,
      upsert: true,
      session,
    }
  );

  return `${sellerPrefix}-INV-${counter.seq
    .toString()
    .padStart(6, "0")}`;
};

// =====================================================
// OFFLINE PURCHASE INVOICE
// =====================================================

export const OfflinePurchaseInvoiceGen = async (req, res) => {
  let session;
  let stockNotificationDocs = [];

  try {
    const {
      items,
      customerName,
      customerMobile,
      customerEmail,
      paymentMode,
    } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one item required",
      });
    }

    if (
      typeof customerName !== "string" ||
      !customerName.trim() ||
      typeof customerEmail !== "string" ||
      !customerEmail.trim() ||
      typeof customerMobile !== "string" ||
      !customerMobile.trim()
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Please fill customer details to send the invoice by email",
      });
    }

    for (const item of items) {
      const {
        variantId,
        quantity,
        discountPercent = 0,
      } = item;

      if (!validObjectId(variantId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid variant ID",
        });
      }

      if (
        !Number.isInteger(Number(quantity)) ||
        Number(quantity) <= 0
      ) {
        return res.status(400).json({
          success: false,
          message: "Quantity must be greater than 0",
        });
      }

      if (
        !Number.isFinite(Number(discountPercent)) ||
        discountPercent < 0 ||
        discountPercent > 90
      ) {
        return res.status(400).json({
          success: false,
          message: "Discount must be between 0 and 90%",
        });
      }
    }

    const seller = await getSellerForUser(req.user.id);

    if (!seller) {
      return res.status(404).json({
        success: false,
        message: "Seller not found",
      });
    }

    session = await mongoose.startSession();
    session.startTransaction();

    const sellerId = seller._id;
    const invoiceItems = [];

    let subtotalAmount = 0;
    let gstAmount = 0;
    let grandTotal = 0;
    let totalDiscount = 0;

    for (const item of items) {
      const {
        variantId,
        quantity,
        discountPercent = 0,
      } = item;

      const variant = await ProductVariant.findOneAndUpdate(
        {
          _id: variantId,
          sellerId,
          stock: { $gte: Number(quantity) },
        },
        {
          $inc: { stock: -Number(quantity) },
        },
        {
          new: true,
          session,
        }
      ).populate({
        path: "productId",
        select: "categoryId",
        populate: {
          path: "categoryId",
          select: "taxPercent",
        },
      });

      if (!variant) {
        throw new Error(
          "Variant not found or insufficient stock"
        );
      }

      const taxPercent = Number(
        variant.productId?.categoryId?.taxPercent || 0
      );

      const mrp = Number(variant.pricing?.mrp);

      if (!Number.isFinite(mrp) || mrp < 0) {
        throw new Error("Invalid product MRP");
      }

      const sellingPrice = Number(
        (mrp - (mrp * discountPercent) / 100).toFixed(2)
      );

      const linePrice = Number(
        (sellingPrice * quantity).toFixed(2)
      );

      const taxableAmount = Number(
        (linePrice / (1 + taxPercent / 100)).toFixed(2)
      );

      const taxAmount = Number(
        (linePrice - taxableAmount).toFixed(2)
      );

      const cgstAmount = Number((taxAmount / 2).toFixed(2));

      const sgstAmount = Number(
        (taxAmount - cgstAmount).toFixed(2)
      );

      const discountAmount = Number(
        (
          ((mrp * discountPercent) / 100) *
          quantity
        ).toFixed(2)
      );

      totalDiscount += discountAmount;
      subtotalAmount += taxableAmount;
      gstAmount += taxAmount;
      grandTotal += linePrice;

      invoiceItems.push({
        productId:
          variant.productId?._id || variant.productId,
        variantId: variant._id,

        variantName: variant.variantTitle,
        sku: variant.sku,

        costPrice:
          Number.isFinite(Number(variant.pricing?.costPrice)) &&
            variant.pricing?.costPrice !== null
            ? Number(variant.pricing.costPrice)
            : null,

        hsnCode: variant.hsnCode || "N/A",
        quantity,
        mrp,
        sellingPrice,
        discountPercent,
        discountAmount,
        taxPercent,
        cgstPercent: taxPercent / 2,
        sgstPercent: taxPercent / 2,
        cgstAmount,
        sgstAmount,
        totaltaxAmount: taxAmount,
        subtotal: taxableAmount,
        total: linePrice,
      });
    }

    const invoiceNumber = await generateInvoiceNumber(
      seller.invoicePrefix,
      session
    );

    const invoice = await InvoiceOfflineModel.create(
      [
        {
          sellerId,
          invoiceNumber,
          customerName: customerName.trim(),
          customerMobile: customerMobile.trim(),
          customerEmail: customerEmail.trim(),
          subtotal: Number(subtotalAmount.toFixed(2)),
          gstAmount: Number(gstAmount.toFixed(2)),
          grandTotal: Number(grandTotal.toFixed(2)),
          totaldiscount: Number(totalDiscount.toFixed(2)),
          paymentMode,
          items: invoiceItems,
        },
      ],
      { session }
    );

    stockNotificationDocs = await reconcileProductInventory(
      invoiceItems.map((item) => item.productId),
      { session }
    );

    await session.commitTransaction();
    await session.endSession();
    session = null;

    if (stockNotificationDocs.length > 0) {
      await publishAdminNotificationSafely(
        `inventory after offline invoice ${invoice[0].invoiceNumber}`,
        () => emitAdminNotifications(stockNotificationDocs)
      );
    }

    await orderQueue.add(
      "order_offline_Purchase_send_mail",
      {
        shop_name: seller.shopName,
        shop_address:
          seller.pickupDelivery?.street || "N/A",
        shop_gstin: seller.GSTIN || "N/A",
        invoice_number: invoice[0].invoiceNumber,
        invoice_date: new Date(
          invoice[0].createdAt
        ).toLocaleDateString(),
        customer_name: customerName,
        customer_mobile: customerMobile,
        customer_email: customerEmail,
        items: invoiceItems,
        subtotal: subtotalAmount,
        cgst_total: Number((gstAmount / 2).toFixed(2)),
        sgst_total: Number((gstAmount / 2).toFixed(2)),
        gst_amount: gstAmount,
        total_discount: totalDiscount,
        grand_total: grandTotal,
        payment_mode: paymentMode,
      },
      {
        jobId: `invoice-${invoice[0].invoiceNumber}`,
      }
    );

    return res.status(201).json({
      success: true,
      message: "Say! Thank You To Customer",
      data: invoice[0],
    });
  } catch (error) {
    if (session?.inTransaction()) {
      await session.abortTransaction();
    }

    if (session) {
      await session.endSession();
    }

    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

// =====================================================
// GET UNSEEN ORDERS
// =====================================================

export const getUnseenOrders = async (req, res) => {
  try {
    if (req.user.role !== "seller") {
      return res.status(403).json({
        success: false,
        message: "Only sellers can view unseen orders",
      });
    }

    const seller = await getSellerForUser(req.user.id);

    if (!seller) {
      return res.status(404).json({
        success: false,
        message: "Seller profile not found",
      });
    }

    const count = await Order.countDocuments({
      sellerId: seller._id,
      isSeenBySeller: false,
    });

    return res.status(200).json({
      success: true,
      count,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// =====================================================
// MARK ORDERS AS SEEN
// =====================================================

export const markOrdersSeen = async (req, res) => {
  try {
    if (req.user.role !== "seller") {
      return res.status(403).json({
        success: false,
        message: "Only sellers can mark orders as seen",
      });
    }

    const seller = await getSellerForUser(req.user.id);

    if (!seller) {
      return res.status(404).json({
        success: false,
        message: "Seller profile not found",
      });
    }

    const result = await Order.updateMany(
      {
        sellerId: seller._id,
        isSeenBySeller: false,
      },
      {
        $set: { isSeenBySeller: true },
      }
    );

    return res.status(200).json({
      success: true,
      message: "Orders marked as seen",
      modifiedCount: result.modifiedCount,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// =====================================================
// ACCEPT ORDER BY SELLER
// =====================================================

export const acceptOrderBySeller = async (req, res) => {
  try {
    const { orderId } = req.params;

    if (!validObjectId(orderId)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid order ID",
      });
    }

    if (req.user.role !== "seller") {
      return res.status(403).json({
        success: false,
        message: "Only sellers can accept orders",
      });
    }

    const seller = await getSellerForUser(req.user.id);

    if (!seller) {
      return res.status(404).json({
        success: false,
        message: "Seller profile not found",
      });
    }

    const order = await Order.findOneAndUpdate(
      {
        _id: orderId,
        sellerId: seller._id,
        orderStatus: "placed",
      },
      {
        $set: {
          orderStatus: "accepted_by_seller",
          acceptedAtbySeller: new Date(),
        },
      },
      { new: true }
    ).select(
      "orderNumber orderStatus sellerId acceptedAtbySeller shippingAddress items updatedAt"
    );

    if (!order) {
      return res.status(404).json({
        success: false,
        message:
          "Order not found, not assigned to this seller, unpaid, or already processed",
      });
    }

    await orderQueue.add(
      "accepted_by_seller_notify_customer",
      { orderId: order._id },
      { jobId: `accepted-${order._id}` }
    );

    await publishAdminNotificationSafely(
      `accepted order ${order.orderNumber}`,
      () => notifyOrderStatusChanged(order, "placed", order.orderStatus)
    );

    return res.status(200).json({
      success: true,
      message: "Order accepted successfully",
      order,
    });
  } catch (error) {
    console.error("Accept order error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to accept order",
      error: error.message,
    });
  }
};

// =====================================================
// DELETE ORDER
// =====================================================

export const deleteOrder = async (req, res) => {
  try {
    if (!validObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid order ID",
      });
    }

    const order = await Order.findByIdAndDelete(req.params.id);

    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Order deleted successfully",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// =====================================================
// UPDATE ORDER STATUS
// =====================================================

export const updateOrderStatus = async (req, res) => {
  try {
    const { orderId } = req.params;
    const { orderStatus } = req.body;

    const allowedStatuses = [
      "accepted_by_seller",
      "packed",
      "shipped",
      "out_for_delivery",
      "delivered",
    ];

    if (!validObjectId(orderId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid order ID",
      });
    }

    if (!allowedStatuses.includes(orderStatus)) {
      return res.status(400).json({
        success: false,
        message: "Invalid order status",
      });
    }

    if (
      req.user.role !== "seller" &&
      req.user.role !== "superadmin"
    ) {
      return res.status(403).json({
        success: false,
        message: "Not allowed to update order status",
      });
    }

    const filter = { _id: orderId };

    if (req.user.role === "seller") {
      const seller = await getSellerForUser(req.user.id);

      if (!seller) {
        return res.status(404).json({
          success: false,
          message: "Seller profile not found",
        });
      }

      filter.sellerId = seller._id;
    }

    const order = await Order.findOne(filter);

    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found",
      });
    }

    const statusFlow = {
      placed: "accepted_by_seller",
      accepted_by_seller: "packed",
      packed: "shipped",
      shipped: "out_for_delivery",
      out_for_delivery: "delivered",
    };

    if (statusFlow[order.orderStatus] !== orderStatus) {
      return res.status(400).json({
        success: false,
        message: `Cannot change status from ${order.orderStatus} to ${orderStatus}`,
      });
    }

    const previousStatus = order.orderStatus;
    order.orderStatus = orderStatus;
    await order.save();

    await publishAdminNotificationSafely(
      `order status ${order.orderNumber}`,
      () => notifyOrderStatusChanged(order, previousStatus, order.orderStatus)
    );

    return res.status(200).json({
      success: true,
      message: "Order status updated successfully",
      order,
    });
  } catch (error) {
    console.error("Update order status error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// Get customer payment transactions (succeeded, failed, pending, refunded) + purchase summary
export const getMyTransactions = async (req, res) => {
  try {
    const customerId = req.user.id;
    const { page = 1, limit = 20, status = "all" } = req.query;
    const { pageNumber, pageSize, skip } = buildPagination(page, limit);

    const match = { customerId: new mongoose.Types.ObjectId(customerId) };
    if (status && status !== "all") {
      const normalized = String(status).toLowerCase();
      match.paymentStatus = normalized === "succeeded" ? "paid" : normalized;
    }

    const [orders, totalCount, allUserOrders] = await Promise.all([
      Order.find(match)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(pageSize)
        .lean(),
      Order.countDocuments(match),
      Order.find({ customerId })
        .select("paymentStatus orderStatus items totalAmount finalAmoutAfterCoinDeliverycharges gatewayAmount")
        .lean(),
    ]);

    const summary = allUserOrders.reduce(
      (acc, order) => {
        const pStatus = String(order.paymentStatus || "pending").toLowerCase();
        const oStatus = String(order.orderStatus || "pending").toLowerCase();
        const itemQty = (order.items || []).reduce((s, it) => s + Number(it.quantity || 0), 0);

        acc.totalOrders += 1;
        if (pStatus === "paid") {
          acc.successfulPayments += 1;
          acc.totalSpent += Number(order.finalAmoutAfterCoinDeliverycharges ?? order.totalAmount ?? 0);
        } else if (pStatus === "failed") {
          acc.failedPayments += 1;
        } else if (pStatus === "pending") {
          acc.pendingPayments += 1;
        }
        if (oStatus !== "cancelled" && pStatus !== "failed") {
          acc.totalProductsBought += itemQty;
        }
        return acc;
      },
      {
        totalOrders: 0,
        totalProductsBought: 0,
        successfulPayments: 0,
        failedPayments: 0,
        pendingPayments: 0,
        totalSpent: 0,
      }
    );

    const transactions = orders.map((order) => {
      const itemsCount = (order.items || []).reduce((s, it) => s + Number(it.quantity || 0), 0);
      const pStatus = String(order.paymentStatus || "pending").toLowerCase();
      return {
        id: String(order._id),
        orderId: String(order._id),
        orderNumber: order.orderNumber,
        transactionId: order.paymentTransactionId || order.pgOrderId || `txn_${String(order._id).slice(-10)}`,
        paymentStatus: pStatus,
        orderStatus: order.orderStatus,
        paymentMethod: order.paymentMethod,
        paymentGateway: order.paymentGateway || (order.paymentMethod === "COD" ? "COD" : "ZaakPay"),
        paymentMode: order.paymentMode || order.paymentMethod,
        amount: Number(order.finalAmoutAfterCoinDeliverycharges ?? order.totalAmount ?? 0),
        gatewayAmount: Number(order.gatewayAmount ?? 0),
        itemsCount,
        items: (order.items || []).map((it) => ({
          productId: it.productId,
          productName: it.productName,
          quantity: it.quantity,
          size: it.size,
          color: it.color,
          sellingPrice: it.sellingPrice,
        })),
        responseCode: order.paymentResponseCode || "",
        responseMessage: order.paymentResponseMessage || "",
        paidAt: order.paidAt || null,
        createdAt: order.createdAt,
      };
    });

    return res.status(200).json({
      success: true,
      summary,
      transactions,
      pagination: {
        page: pageNumber,
        limit: pageSize,
        totalCount,
        totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
      },
    });
  } catch (error) {
    console.error("Error fetching user transactions:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

<<<<<<< HEAD

export const checkSellerDebug = async (req, res) => {
  try {
    const productId = "6b1908d9eac29ebb24305783";

    const product = await Product.findById(productId)
      .select("_id name sellerId")
      .lean();

    const variants = await ProductVariant.find({ productId })
      .select("_id variantTitle sellerId")
      .lean();

    const sellers = await sellerModal.find({})
      .select("_id userId shopName")
      .limit(100)
      .lean();

    return res.status(200).json({
      success: true,
      product,
      variants,
      sellers
    });

  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

export const repairProductSeller = async (req, res) => {
  try {
    const productId = "6b1908d9eac29ebb24305783";
    const sellerId = "6b0d1f16d91e331b60501796";

    const seller = await sellerModal.findById(sellerId);

    if (!seller) {
      return res.status(404).json({
        success: false,
        message: "Wearaah seller not found"
      });
    }

    const product = await Product.findById(productId);

    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found"
      });
    }

    product.sellerId = seller._id;
    await product.save();

    const result = await ProductVariant.updateMany(
      { productId },
      { $set: { sellerId: seller._id } }
    );

    return res.status(200).json({
      success: true,
      message: "Product and variants seller updated successfully",
      productSellerId: product.sellerId,
      updatedVariants: result.modifiedCount
    });

  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message
    });
=======
// =====================================================
// DEBUG: CHECK SELLER ASSIGNMENT ON ORDERS
// =====================================================

export const checkSellerDebug = async (req, res) => {
  try {
    const { limit = 20, page = 1 } = req.query;
    const { pageNumber, pageSize, skip } = buildPagination(page, limit);

    const orders = await Order.find({})
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(pageSize)
      .select("orderNumber sellerId sellerUserId customerId orderStatus paymentStatus createdAt")
      .lean();

    const totalCount = await Order.countDocuments({});

    const rows = orders.map((o) => ({
      orderId: o._id,
      orderNumber: o.orderNumber,
      sellerId: o.sellerId,
      sellerUserId: o.sellerUserId,
      customerId: o.customerId,
      orderStatus: o.orderStatus,
      paymentStatus: o.paymentStatus,
      sellerIdMissing: !o.sellerId,
      sellerUserIdMissing: !o.sellerUserId,
      createdAt: o.createdAt,
    }));

    return res.status(200).json({
      success: true,
      totalCount,
      pagination: {
        page: pageNumber,
        limit: pageSize,
        totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
      },
      orders: rows,
    });
  } catch (error) {
    console.error("checkSellerDebug error:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// =====================================================
// REPAIR: RE-ASSIGN SELLER IDS ON ORDERS
// =====================================================

export const repairProductSeller = async (req, res) => {
  try {
    // Find orders with missing sellerId or sellerUserId
    const brokenOrders = await Order.find({
      $or: [{ sellerId: null }, { sellerId: { $exists: false } },
            { sellerUserId: null }, { sellerUserId: { $exists: false } }],
    }).select("_id orderNumber items sellerId sellerUserId").lean();

    if (brokenOrders.length === 0) {
      return res.status(200).json({
        success: true,
        message: "No orders with missing seller information found",
        repairedCount: 0,
      });
    }

    let repairedCount = 0;
    const errors = [];

    for (const order of brokenOrders) {
      try {
        // Attempt to resolve seller from the first order item's variant
        const firstItem = (order.items || [])[0];
        if (!firstItem?.variantId) {
          errors.push({ orderId: order._id, reason: "No variant in items" });
          continue;
        }

        const variant = await ProductVariant.findById(firstItem.variantId)
          .select("sellerId")
          .lean();

        if (!variant?.sellerId) {
          errors.push({ orderId: order._id, reason: "Variant has no sellerId" });
          continue;
        }

        // Try to find seller profile
        let seller = await sellerModal
          .findById(variant.sellerId)
          .select("_id userId")
          .lean();

        if (!seller) {
          seller = await sellerModal
            .findOne({ userId: variant.sellerId })
            .select("_id userId")
            .lean();
        }

        if (!seller) {
          errors.push({ orderId: order._id, reason: "Seller profile not found" });
          continue;
        }

        await Order.updateOne(
          { _id: order._id },
          { $set: { sellerId: seller._id, sellerUserId: seller.userId } }
        );

        repairedCount++;
      } catch (err) {
        errors.push({ orderId: order._id, reason: err.message });
      }
    }

    return res.status(200).json({
      success: true,
      message: `Repaired ${repairedCount} of ${brokenOrders.length} orders`,
      repairedCount,
      failedCount: errors.length,
      errors,
    });
  } catch (error) {
    console.error("repairProductSeller error:", error);
    return res.status(500).json({ success: false, message: error.message });
>>>>>>> 23f34bd78b79acb2010fd71bac868323cd3e760d
  }
};
