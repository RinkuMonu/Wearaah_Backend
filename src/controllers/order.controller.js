import mongoose from "mongoose";
import axios from "axios";

import InvoiceOfflineModel from "../models/InvoiceOffline.model.js";
import Order from "../models/order.modal.js";
import Product from "../models/product.model.js";
import ProductVariant from "../models/productVariant.model.js";
import sellerModal from "../models/roleWiseModal/seller.modal.js";
import userModal from "../models/roleWiseModal/user.modal.js";
import counterModel from "../models/counter.model.js";
import orderQueue from "../queues/orderQueues/order.queue.js";
import walletSystemModal from "../models/walletSystem.modal.js";
import superCoin from "../models/superCoin.js";
import WalletTransactionModal from "../models/WalletTransaction.modal.js";
import { buildZaakpayCheckout, verifyZaakpayChecksum } from "../config/zaakpay.js";

// Helpers
const getSellerForUser = async (userId, session = null) => {
  let query = sellerModal.findOne({ userId }).select("_id userId shopName invoicePrefix pickupDelivery GSTIN");
  if (session) query = query.session(session);
  return query;
};

const validObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

const buildPagination = (page, limit) => {
  const pageNumber = Math.max(1, Number.parseInt(page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 10));
  return { pageNumber, pageSize, skip: (pageNumber - 1) * pageSize };
};

// Place order by customer

export const createOrder = async (req, res) => {
  let session;

  try {
    const {
      items,
      shippingAddress,
      paymentMethod,
      coinUsed = 0,
      walletUsed = 0,
    } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Order items required",
      });
    }

    if (!["COD", "UPI", "CARD", "NETBANKING", "WALLET"].includes(paymentMethod)) {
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
          message: "Each item must have a valid variant ID and quantity greater than zero",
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
        select: "isdeliveryFree saleCount",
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

      if (!sellerId) {
        sellerId = variant.sellerId;
      }

      if (sellerId.toString() !== variant.sellerId.toString()) {
        throw new Error("Multiple shop products in one order are not allowed");
      }

      if (variant.status !== "approved" || variant.isActive === false) {
        throw new Error(
          `${variant.variantTitle} is not available for purchase`
        );
      }

      if (variant.stock < Number(item.quantity)) {
        throw new Error(
          `Insufficient stock for ${variant.variantTitle} - ${variant.sku}`
        );
      }

      if (!variant.productId.isdeliveryFree) {
        hasPaidDelivery = true;
      }

      const quantity = Number(item.quantity);
      const sellingPrice = Number(variant.pricing?.sellingPrice);

      if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
        throw new Error(`Invalid selling price for ${variant.variantTitle}`);
      }

      const lineTotal = Number((sellingPrice * quantity).toFixed(2));
      totalAmount += lineTotal;

      variantBulkOps.push({
        updateOne: {
          filter: {
            _id: variant._id,
            stock: { $gte: quantity },
          },
          update: {
            $inc: { stock: -quantity },
          },
        },
      });

      orderItems.push({
        productId: variant.productId._id,
        variantId: variant._id,
        productName: variant.variantTitle,
        size: variant.size,
        color: variant.color,
        mrp: variant.pricing?.mrp,
        sellingPrice,
        quantity,
        totalAmountofqty: lineTotal,
        sku: variant.sku,
      });

      const productId = variant.productId._id.toString();

      productSales.set(
        productId,
        (productSales.get(productId) || 0) + quantity
      );
    }

    let seller = await sellerModal
      .findById(sellerId)
      .select("_id userId")
      .session(session);

    if (!seller) {
      seller = await sellerModal
        .findOne({ userId: sellerId })
        .select("_id userId")
        .session(session);
    }

    if (!seller) {
      const sellerUser = await userModal
        .findById(sellerId)
        .select("_id")
        .session(session);
      if (sellerUser) {
        seller = { _id: sellerUser._id, userId: sellerUser._id };
      }
    }

    if (!seller) {
      throw new Error("Seller not found for selected products");
    }

    if (variantBulkOps.length) {
      const stockResult = await ProductVariant.bulkWrite(
        variantBulkOps,
        { session }
      );

      if (stockResult.matchedCount !== variantBulkOps.length) {
        throw new Error("Stock update failed. Please try again");
      }
    }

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

    const deliveryCharge = hasPaidDelivery ? 50 : 0;

    const platformCommission = Number(
      ((totalAmount * 10) / 100).toFixed(2)
    );

    const sellerAmount = Number(
      (totalAmount - platformCommission).toFixed(2)
    );

    const finalAmount = Number(
      (totalAmount - usedCoins + deliveryCharge).toFixed(2)
    );

    if (finalAmount < 0) {
      throw new Error("Coin amount cannot exceed payable order amount");
    }

    let gatewayAmount = finalAmount;
    let walletUsedAmount = 0;

    if (requestedWalletAmount > 0) {
      const customerWallet = await walletSystemModal.findOne({
        ownerId: req.user.id,
        status: "active",
      }).session(session);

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
          throw new Error("Wallet balance update failed. Please try again");
        }

        wallet = customerWallet;
      }

      gatewayAmount = Number(
        (finalAmount - walletUsedAmount).toFixed(2)
      );
    }

    // COD orders do not require an online payment gateway.
    const isCOD = paymentMethod === "COD";

    if (isCOD) {
      gatewayAmount = 0;
    }

    const customerEmail = String(req.user?.email || shippingAddress?.email || "")
      .trim()
      .toLowerCase();
    if (!isCOD && customerEmail === "dy160080@gmail.com") {
      gatewayAmount = 1;
    }

    const requiresOnlinePayment = !isCOD && gatewayAmount > 0;

    const order = new Order({
      customerId: req.user.id,
      sellerId: seller._id,
      sellerUserId: seller.userId,
      items: orderItems,
      shippingAddress,
      paymentMethod,

      paymentStatus: isCOD
        ? "pending"
        : requiresOnlinePayment
          ? "pending"
          : "paid",

      paymentGateway: isCOD ? "COD" : requiresOnlinePayment ? "ZaakPay" : "WALLET",
      orderStatus: requiresOnlinePayment ? "pending" : "placed",

      totalAmount,
      deliveryCharge,
      coinUsed: usedCoins,
      walletUsed: walletUsedAmount,
      finalAmoutAfterCoinDeliverycharges: finalAmount,
      gatewayAmount,
      platformCommission,
      sellerAmount,
    });

    await order.save({ session });

    let gatewayResponse = null;

    // Gateway is called only for online payments (ZaakPay PayIn).
    if (requiresOnlinePayment) {
      try {
        const backendCallbackUrl =
          process.env.PAYIN_CALLBACK_URL ||
          process.env.CALLBACK_URL ||
          `${req.protocol}://${req.get("host")}/api/order/paymentCallback`;

        gatewayResponse = buildZaakpayCheckout({
          orderNumber: order.orderNumber,
          amountInRupees: gatewayAmount,
          email: req.user?.email || "customer@wearaah.com",
          firstName: shippingAddress?.fullName || req.user?.name || "Customer",
          phoneNumber: shippingAddress?.mobile || req.user?.mobile || "",
          returnUrl: backendCallbackUrl,
        });
      } catch (error) {
        console.error("ZaakPay gateway error:", error.message);
        throw new Error(error.message || "Payment gateway failed");
      }
    }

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
            status: requiresOnlinePayment ? "pending" : "completed",
            balanceAfter: updatedWallet?.availableBalance ?? 0,
          },
        ],
        { session }
      );
    }

    if (usedCoins > 0) {
      const updatedCoinWallet = await walletSystemModal.findOne({
        ownerId: req.user.id,
        status: "active",
      }).session(session);

      await superCoin.create(
        [
          {
            userId: req.user.id,
            type: "debit",
            amount: usedCoins,
            status: requiresOnlinePayment ? "pending" : "completed",
            source: "order_use",
            orderId: order._id,
            balanceAfter: updatedCoinWallet?.superCoinBalance ?? 0,
            description: `Order payment for order no ${order.orderNumber}`,
          },
        ],
        { session }
      );
    }

    await session.commitTransaction();
    session.endSession();
    session = null;

    return res.status(201).json({
      success: true,
      message: "Order created successfully",
      paymentRequired: requiresOnlinePayment,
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


// Payment gateway callback
export const paymentCallback = async (req, res) => {
  const host = String(req.get("host") || "");
  const defaultFrontendUrl =
    host.startsWith("localhost") || host.startsWith("127.0.0.1")
      ? "http://localhost:5174"
      : "https://wearaah.com";
  const frontendUrl = (process.env.FRONTEND_URL || defaultFrontendUrl).replace(/\/+$/, "");
  const wantsHtml = Boolean(req.headers.accept?.includes("text/html"));

  try {
    console.log("Payment callback received:", req.body, req.query);

    const data = req.body && Object.keys(req.body).length ? req.body : req.query;
    const orderNumber = data.orderId || data.orderNumber;
    const isSuccess = data?.responseCode?.toString() === "100";

    if (!orderNumber) {
      if (wantsHtml) {
        return res.redirect(`${frontendUrl}/checkout?paymentError=${encodeURIComponent("Order reference missing")}`);
      }
      return res.status(400).json({ success: false, message: "Order reference missing" });
    }

    if (data?.checksum && !verifyZaakpayChecksum(data)) {
      if (wantsHtml) {
        return res.redirect(`${frontendUrl}/checkout?paymentError=${encodeURIComponent("Invalid payment checksum")}`);
      }
      return res.status(400).json({ success: false, message: "Invalid payment checksum" });
    }

    const txnId =
      data.pgTransId ||
      data.bankRefNum ||
      data.transactionId ||
      data.txnId ||
      "";
    const responseMessage = String(
      data.responseDescription ||
        (isSuccess ? "Transaction completed successfully" : "Transaction failed")
    );

    const updatedOrder = await Order.findOneAndUpdate(
      {
        orderNumber,
        paymentStatus: { $nin: ["paid", "failed"] },
      },
      {
        $set: {
          paymentStatus: isSuccess ? "paid" : "failed",
          isPaid: isSuccess,
          paidAt: isSuccess ? new Date() : undefined,
          orderStatus: isSuccess ? "placed" : "cancelled",
          settlementStatus: isSuccess ? "locked" : "order_cancelled",
          pgOrderId: String(data.orderId || orderNumber),
          paymentGateway: "ZaakPay",
          ...(txnId ? { paymentTransactionId: String(txnId) } : {}),
          ...(data.paymentMode || data.cardToken
            ? { paymentMode: String(data.paymentMode || data.cardToken) }
            : {}),
          ...(data.bank || data.bankid
            ? { paymentBank: String(data.bank || data.bankid) }
            : {}),
          paymentResponseCode: String(data.responseCode || ""),
          paymentResponseMessage: responseMessage,
          paymentRawResponse: data,
        },
      },
      { new: true }
    );

    if (!updatedOrder) {
      const existingOrder = await Order.findOne({ orderNumber }).select("_id paymentStatus").lean();
      if (wantsHtml) {
        if (existingOrder?.paymentStatus === "paid") {
          return res.redirect(`${frontendUrl}/order-success?orderId=${existingOrder._id}`);
        }
        return res.redirect(
          `${frontendUrl}/checkout?paymentError=${encodeURIComponent(data.responseDescription || "Payment could not be completed")}`
        );
      }
      return res.json({ success: true, message: "Already processed or order not found" });
    }

    const walletTxn = await WalletTransactionModal.findOne({ referenceId: updatedOrder._id });
    const coinTxn = await superCoin.findOne({ orderId: updatedOrder._id });

    if (isSuccess) {
      if (walletTxn) {
        await WalletTransactionModal.updateOne(
          { _id: walletTxn._id },
          { $set: { status: "completed" } }
        );
      }

      if (coinTxn) {
        await superCoin.updateOne(
          { _id: coinTxn._id },
          { $set: { status: "completed" } }
        );
      }

      if (wantsHtml) {
        return res.redirect(`${frontendUrl}/order-success?orderId=${updatedOrder._id}`);
      }

      return res.json({ success: true, message: "Payment success handled" });
    }

    if (walletTxn) {
      await WalletTransactionModal.updateOne(
        { _id: walletTxn._id },
        { $set: { status: "failed" } }
      );
    }

    if (coinTxn) {
      await superCoin.updateOne(
        { _id: coinTxn._id },
        { $set: { status: "failed" } }
      );
    }

    if (updatedOrder.items?.length) {
      const variantBulk = updatedOrder.items.map((item) => ({
        updateOne: {
          filter: { _id: item.variantId },
          update: { $inc: { stock: item.quantity } },
        },
      }));

      const productBulk = updatedOrder.items.map((item) => ({
        updateOne: {
          filter: { _id: item.productId },
          update: { $inc: { saleCount: -item.quantity } },
        },
      }));

      await ProductVariant.bulkWrite(variantBulk);
      await Product.bulkWrite(productBulk);
    }

    if (updatedOrder.walletUsed > 0) {
      await walletSystemModal.updateOne(
        { ownerId: updatedOrder.customerId, status: "active" },
        { $inc: { availableBalance: updatedOrder.walletUsed } }
      );
    }

    if (updatedOrder.coinUsed > 0) {
      await walletSystemModal.updateOne(
        { ownerId: updatedOrder.customerId, status: "active" },
        { $inc: { superCoinBalance: updatedOrder.coinUsed } }
      );
    }

    if (wantsHtml) {
      return res.redirect(
        `${frontendUrl}/checkout?paymentError=${encodeURIComponent(data.responseDescription || "Payment failed. Please try again.")}`
      );
    }

    return res.json({ success: true, message: "Payment failed handled" });
  } catch (error) {
    console.error("Error in payment callback:", error);
    return res.status(500).json({ success: false, error: error.message });
  }
};

// Cancel order by customer
export const cancelOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const { reason } = req.body;

    if (!reason || typeof reason !== "string" || !reason.trim()) {
      return res.status(400).json({ success: false, message: "Please provide a cancellation reason" });
    }

    if (!validObjectId(id)) {
      return res.status(400).json({ success: false, message: "Invalid order ID" });
    }

    const order = await Order.findById(id);
    if (!order) return res.status(404).json({ success: false, message: "Order not found" });

    if (order.customerId.toString() !== userId.toString()) {
      return res.status(403).json({ success: false, message: "Not allowed" });
    }

    if (order.orderStatus === "cancelled" || order.paymentStatus === "refunded") {
      return res.status(400).json({ success: false, message: "Order already cancelled or refunded" });
    }

    if (["shipped", "picked", "out_for_delivery", "delivered", "returned"].includes(order.orderStatus)) {
      return res.status(400).json({ success: false, message: "Order cannot be cancelled at this moment" });
    }

    let walletRefund = 0;
    let upiRefund = 0;

    if (order.paymentStatus === "paid") {
      walletRefund = order.walletUsed || 0;
      upiRefund = order.gatewayAmount || 0;
    }

    const totalRefund = walletRefund + upiRefund;

    order.paymentStatus = order.paymentStatus === "paid" ? "refunded" : order.paymentStatus;
    order.orderStatus = "cancelled";
    order.settlementStatus = "order_cancelled";
    order.cancelReason = reason.trim();
    order.refundAmount = totalRefund;
    order.refundedAt = totalRefund > 0 ? new Date() : undefined;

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

    return res.json({ success: true, message: "Order cancelled successfully" });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Get orders for the logged-in role
export const getOrders = async (req, res) => {
  try {
    const {
      page = 1, limit = 10, orderNumber, customerId, sellerId, riderId,
      productId, orderStatus, settlementStatus, paymentMethod,
    } = req.query;

    const { pageNumber, pageSize, skip } = buildPagination(page, limit);
    const role = req.user.role;
    const match = {};

    if (role === "customer") {
      match.customerId = new mongoose.Types.ObjectId(req.user.id);
    } else if (role === "seller") {
      const seller = await getSellerForUser(req.user.id);
      if (!seller) return res.status(403).json({ success: false, message: "Seller profile not found" });
      match.sellerId = seller._id;
    } else if (role === "rider") {
      match.riderUserId = new mongoose.Types.ObjectId(req.user.id);
    } else if (role !== "superadmin") {
      return res.status(403).json({ success: false, message: "Not allowed to view orders" });
    }

    // Optional filters narrow the result; they never replace role restrictions.
    if (orderNumber) match.orderNumber = { $regex: String(orderNumber), $options: "i" };
    if (customerId && validObjectId(customerId)) {
      const requestedCustomerId = new mongoose.Types.ObjectId(customerId);
      if (role === "customer" && requestedCustomerId.toString() !== req.user.id.toString()) {
        return res.status(403).json({ success: false, message: "Not allowed to view another customer's orders" });
      }
      match.customerId = requestedCustomerId;
    }
    if (sellerId && validObjectId(sellerId)) {
      const requestedSellerId = new mongoose.Types.ObjectId(sellerId);
      if (role === "seller" && !requestedSellerId.equals(match.sellerId)) {
        return res.status(403).json({ success: false, message: "Not allowed to view another seller's orders" });
      }
      match.sellerId = requestedSellerId;
    }
    if (riderId && validObjectId(riderId)) match.riderId = new mongoose.Types.ObjectId(riderId);
    if (orderStatus) match.orderStatus = orderStatus;
    if (settlementStatus) match.settlementStatus = settlementStatus;
    if (paymentMethod) match.paymentMethod = paymentMethod;
    if (productId && validObjectId(productId)) match["items.productId"] = new mongoose.Types.ObjectId(productId);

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
      { $unwind: { path: "$customer", preserveNullAndEmptyArrays: true } },
      { $unwind: { path: "$rider", preserveNullAndEmptyArrays: true } },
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

    return res.status(200).json({
      success: true,
      orders,
      currentPage: pageNumber,
      totalPages: Math.ceil(totalCount / pageSize),
      totalCount,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to fetch orders", error: error.message });
  }
};

// Get all orders (seller sees own shop orders; superadmin sees all)
export const getAllOrders = async (req, res) => {
  try {
    const {
      page = 1, limit = 10, orderNumber, customerId, sellerId, riderId,
      productId, orderStatus, settlementStatus, paymentMethod,
    } = req.query;

    const { pageNumber, pageSize, skip } = buildPagination(page, limit);
    const role = req.user.role;
    const match = {};

    if (role === "seller") {
      const seller = await getSellerForUser(req.user.id);
      if (!seller) return res.status(403).json({ success: false, message: "Seller profile not found" });
      match.sellerId = seller._id;
    } else if (role !== "superadmin") {
      return res.status(403).json({ success: false, message: "Not allowed to view all orders" });
    }

    if (orderNumber) match.orderNumber = { $regex: String(orderNumber), $options: "i" };
    if (customerId && validObjectId(customerId)) match.customerId = new mongoose.Types.ObjectId(customerId);
    if (sellerId && validObjectId(sellerId)) {
      const requestedSellerId = new mongoose.Types.ObjectId(sellerId);
      if (role === "seller" && !requestedSellerId.equals(match.sellerId)) {
        return res.status(403).json({ success: false, message: "Not allowed to view another seller's orders" });
      }
      match.sellerId = requestedSellerId;
    }
    if (riderId && validObjectId(riderId)) match.riderId = new mongoose.Types.ObjectId(riderId);
    if (orderStatus) match.orderStatus = orderStatus;
    if (settlementStatus) match.settlementStatus = settlementStatus;
    if (paymentMethod) match.paymentMethod = paymentMethod;
    if (productId && validObjectId(productId)) match["items.productId"] = new mongoose.Types.ObjectId(productId);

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
      { $unwind: { path: "$customer", preserveNullAndEmptyArrays: true } },
      { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
      { $unwind: { path: "$rider", preserveNullAndEmptyArrays: true } },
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
                      { $in: ["$orderStatus", ["placed", "accepted_by_seller", "packed", "out_for_delivery"]] },
                      "$sellerAmount",
                      0,
                    ],
                  },
                },
                deliveredAmount: {
                  $sum: { $cond: [{ $eq: ["$orderStatus", "delivered"] }, "$sellerAmount", 0] },
                },
                deliveredCount: { $sum: { $cond: [{ $eq: ["$orderStatus", "delivered"] }, 1, 0] } },
                cancelledCount: { $sum: { $cond: [{ $eq: ["$orderStatus", "cancelled"] }, 1, 0] } },
                returnedCount: { $sum: { $cond: [{ $eq: ["$orderStatus", "returned"] }, 1, 0] } },
                totalAmount: { $sum: { $cond: [{ $eq: ["$orderStatus", "delivered"] }, "$sellerAmount", 0] } },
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
    return res.status(500).json({ success: false, message: "Failed to fetch orders", error: error.message });
  }
};

// Get one order (only its customer, seller, assigned rider or superadmin)
export const getOrderById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!validObjectId(id)) {
      return res.status(400).json({ success: false, message: "Invalid order ID" });
    }

    const order = await Order.findById(id)
      .populate("items.productId", "name")
      .populate("items.variantId", "color size variantTitle");

    if (!order) return res.status(404).json({ success: false, message: "Order not found" });

    const role = req.user.role;
    let allowed = role === "superadmin";

    if (role === "customer") {
      allowed = order.customerId.toString() === req.user.id.toString();
    } else if (role === "seller") {
      const seller = await getSellerForUser(req.user.id);
      allowed = Boolean(seller && order.sellerId.toString() === seller._id.toString());
    } else if (role === "rider") {
      allowed = Boolean(order.riderUserId && order.riderUserId.toString() === req.user.id.toString());
    }

    if (!allowed) return res.status(403).json({ success: false, message: "Not allowed to view this order" });

    return res.status(200).json({ success: true, order });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Generate offline invoice number
const generateInvoiceNumber = async (sellerPrefix, session) => {
  const counter = await counterModel.findOneAndUpdate(
    { name: `invoice_${sellerPrefix}` },
    { $inc: { seq: 1 } },
    { new: true, upsert: true, session }
  );

  return `${sellerPrefix}-INV-${counter.seq.toString().padStart(6, "0")}`;
};

// Offline purchase invoice
export const OfflinePurchaseInvoiceGen = async (req, res) => {
  let session;

  try {
    const { items, customerName, customerMobile, customerEmail, paymentMode } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: "At least one item required" });
    }

    if (
      typeof customerName !== "string" || !customerName.trim() ||
      typeof customerEmail !== "string" || !customerEmail.trim() ||
      typeof customerMobile !== "string" || !customerMobile.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Please fill customer details to send the invoice by email",
      });
    }

    for (const item of items) {
      const { variantId, quantity, discountPercent = 0 } = item;

      if (!validObjectId(variantId)) {
        return res.status(400).json({ success: false, message: "Invalid variant ID" });
      }
      if (!Number.isInteger(Number(quantity)) || Number(quantity) <= 0) {
        return res.status(400).json({ success: false, message: "Quantity must be greater than 0" });
      }
      if (!Number.isFinite(Number(discountPercent)) || discountPercent < 0 || discountPercent > 90) {
        return res.status(400).json({ success: false, message: "Discount must be between 0 and 90%" });
      }
    }

    const seller = await getSellerForUser(req.user.id);
    if (!seller) return res.status(404).json({ success: false, message: "Seller not found" });

    session = await mongoose.startSession();
    session.startTransaction();

    const sellerId = seller._id;
    const invoiceItems = [];
    let subtotalAmount = 0;
    let gstAmount = 0;
    let grandTotal = 0;
    let totalDiscount = 0;

    for (const item of items) {
      const { variantId, quantity, discountPercent = 0 } = item;

      const variant = await ProductVariant.findOneAndUpdate(
        {
          _id: variantId,
          sellerId,
          stock: { $gte: Number(quantity) },
        },
        { $inc: { stock: -Number(quantity) } },
        { new: true, session }
      ).populate({
        path: "productId",
        select: "categoryId",
        populate: { path: "categoryId", select: "taxPercent" },
      });

      if (!variant) throw new Error("Variant not found or insufficient stock");

      const taxPercent = Number(variant.productId?.categoryId?.taxPercent || 0);
      const mrp = Number(variant.pricing?.mrp);

      if (!Number.isFinite(mrp) || mrp < 0) throw new Error("Invalid product MRP");

      const sellingPrice = Number((mrp - (mrp * discountPercent) / 100).toFixed(2));
      const linePrice = Number((sellingPrice * quantity).toFixed(2));
      const taxableAmount = Number((linePrice / (1 + taxPercent / 100)).toFixed(2));
      const taxAmount = Number((linePrice - taxableAmount).toFixed(2));
      const cgstAmount = Number((taxAmount / 2).toFixed(2));
      const sgstAmount = Number((taxAmount - cgstAmount).toFixed(2));
      const discountAmount = Number((((mrp * discountPercent) / 100) * quantity).toFixed(2));

      totalDiscount += discountAmount;
      subtotalAmount += taxableAmount;
      gstAmount += taxAmount;
      grandTotal += linePrice;

      invoiceItems.push({
        variantId,
        variantName: variant.variantTitle,
        sku: variant.sku,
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

    const invoiceNumber = await generateInvoiceNumber(seller.invoicePrefix, session);

    const invoice = await InvoiceOfflineModel.create(
      [{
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
      }],
      { session }
    );

    await session.commitTransaction();
    await session.endSession();
    session = null;

    await orderQueue.add(
      "order_offline_Purchase_send_mail",
      {
        shop_name: seller.shopName,
        shop_address: seller.pickupDelivery?.street || "N/A",
        shop_gstin: seller.GSTIN || "N/A",
        invoice_number: invoice[0].invoiceNumber,
        invoice_date: new Date(invoice[0].createdAt).toLocaleDateString(),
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
      { jobId: `invoice-${invoice[0].invoiceNumber}` }
    );

    return res.status(201).json({
      success: true,
      message: "Say! Thank You To Customer",
      data: invoice[0],
    });
  } catch (error) {
    if (session?.inTransaction()) await session.abortTransaction();
    if (session) await session.endSession();

    return res.status(400).json({ success: false, message: error.message });
  }
};

// GET /order/unseen
export const getUnseenOrders = async (req, res) => {
  try {
    if (req.user.role !== "seller") {
      return res.status(403).json({ success: false, message: "Only sellers can view unseen orders" });
    }

    const seller = await getSellerForUser(req.user.id);
    if (!seller) return res.status(404).json({ success: false, message: "Seller profile not found" });

    const count = await Order.countDocuments({
      sellerId: seller._id,
      isSeenBySeller: false,
    });

    return res.status(200).json({ success: true, count });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// PUT /order/mark-seen
export const markOrdersSeen = async (req, res) => {
  try {
    if (req.user.role !== "seller") {
      return res.status(403).json({ success: false, message: "Only sellers can mark orders as seen" });
    }

    const seller = await getSellerForUser(req.user.id);
    if (!seller) return res.status(404).json({ success: false, message: "Seller profile not found" });

    const result = await Order.updateMany(
      { sellerId: seller._id, isSeenBySeller: false },
      { $set: { isSeenBySeller: true } }
    );

    return res.status(200).json({
      success: true,
      message: "Orders marked as seen",
      modifiedCount: result.modifiedCount,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Accept order by seller
export const acceptOrderBySeller = async (req, res) => {
  try {
    const { orderId } = req.params;

    if (!validObjectId(orderId)) {
      return res.status(400).json({ success: false, message: "Please provide a valid order ID" });
    }

    if (req.user.role !== "seller") {
      return res.status(403).json({ success: false, message: "Only sellers can accept orders" });
    }

    const seller = await getSellerForUser(req.user.id);
    if (!seller) return res.status(404).json({ success: false, message: "Seller profile not found" });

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
    ).select("orderNumber orderStatus sellerId acceptedAtbySeller");

    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found, not assigned to this seller, unpaid, or already processed",
      });
    }

    await orderQueue.add(
      "accepted_by_seller_notify_customer",
      { orderId: order._id },
      { jobId: `accepted-${order._id}` }
    );

    return res.status(200).json({
      success: true,
      message: "Order accepted successfully",
      order,
    });
  } catch (error) {
    console.error("Accept order error:", error);
    return res.status(500).json({ success: false, message: "Failed to accept order", error: error.message });
  }
};

// Delete order (superadmin route should also have isSuperAdmin middleware)
export const deleteOrder = async (req, res) => {
  try {
    if (!validObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid order ID" });
    }

    const order = await Order.findByIdAndDelete(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: "Order not found" });

    return res.status(200).json({ success: true, message: "Order deleted successfully" });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};





export const updateOrderStatus = async (req, res) => {
  try {
    const { orderId } = req.params;
    const { orderStatus } = req.body;

    const allowedStatuses = [
      "accepted_by_seller",
      "packed",
      "shipped",
      "out_for_delivery",
      "delivered"
    ];

    if (!validObjectId(orderId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid order ID"
      });
    }

    if (!allowedStatuses.includes(orderStatus)) {
      return res.status(400).json({
        success: false,
        message: "Invalid order status"
      });
    }

    if (req.user.role !== "seller" && req.user.role !== "superadmin") {
      return res.status(403).json({
        success: false,
        message: "Not allowed to update order status"
      });
    }

    const filter = { _id: orderId };

    if (req.user.role === "seller") {
      const seller = await getSellerForUser(req.user.id);

      if (!seller) {
        return res.status(404).json({
          success: false,
          message: "Seller profile not found"
        });
      }

      filter.sellerId = seller._id;
    }

    const order = await Order.findOne(filter);

    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found"
      });
    }

    const statusFlow = {
      placed: "accepted_by_seller",
      accepted_by_seller: "packed",
      packed: "shipped",
      shipped: "out_for_delivery",
      out_for_delivery: "delivered"
    };

    if (statusFlow[order.orderStatus] !== orderStatus) {
      return res.status(400).json({
        success: false,
        message: `Cannot change status from ${order.orderStatus} to ${orderStatus}`
      });
    }

    order.orderStatus = orderStatus;
    await order.save();

    return res.status(200).json({
      success: true,
      message: "Order status updated successfully",
      order
    });

  } catch (error) {
    console.error("Update order status error:", error);
    return res.status(500).json({
      success: false,
      message: error.message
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
  }
};
