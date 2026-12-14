import mongoose from "mongoose";
import Product from "../models/product.model.js";
import ProductVariant from "../models/productVariant.model.js";
import {
  createAdminNotification,
  emitAdminNotifications,
} from "./adminNotification.service.js";

const evaluateProductStock = async (productId, session) => {
  const product = await Product.findById(productId)
    .select("name productImage lowStockThreshold totalStock status isActive")
    .session(session)
    .lean();

  if (!product) return [];

  const [inventory] = await ProductVariant.aggregate([
    { $match: { productId: product._id } },
    {
      $group: {
        _id: null,
        variantCount: { $sum: 1 },
        availableStock: {
          $sum: {
            $cond: [
              { $and: [{ $eq: ["$isActive", true] }, { $eq: ["$status", "approved"] }] },
              { $ifNull: ["$stock", 0] },
              0,
            ],
          },
        },
      },
    },
  ]).session(session);

  const availableStock =
    inventory?.variantCount > 0
      ? inventory.availableStock
      : Number(product.totalStock || 0);
  const lowStockThreshold = Math.max(0, Number(product.lowStockThreshold ?? 10));

  await Product.updateOne(
    { _id: product._id },
    { $set: { totalStock: availableStock } },
    { session }
  );

  const canNotify = product.isActive !== false && product.status === "approved";
  const notifications = [];
  if (availableStock <= lowStockThreshold) {
    if (canNotify) {
      const lowStockTransition = await Product.findOneAndUpdate(
        { _id: product._id, lowStockAlertActive: { $ne: true } },
        {
          $set: { lowStockAlertActive: true },
          $inc: { lowStockAlertCycle: 1 },
        },
        { new: true, session }
      )
        .select("+lowStockAlertCycle")
        .lean();

      if (lowStockTransition) {
        notifications.push(
          ...(await createAdminNotification(
            {
              eventKey: `inventory:${product._id}:low:${lowStockTransition.lowStockAlertCycle}`,
              type: "low_stock",
              title: "Low stock alert",
              description: `Low Stock Alert! ${product.name} has only ${availableStock} units remaining. Please restock soon.`,
              productId: product._id,
              productName: product.name,
              productImage: product.productImage?.[0] || "",
              availableStock,
              lowStockThreshold,
            },
            { session }
          ))
        );
      }
    }
  } else {
    await Product.updateOne(
      { _id: product._id, lowStockAlertActive: true },
      { $set: { lowStockAlertActive: false } },
      { session }
    );
  }

  if (availableStock === 0) {
    if (canNotify) {
      const outOfStockTransition = await Product.findOneAndUpdate(
        { _id: product._id, outOfStockAlertActive: { $ne: true } },
        {
          $set: { outOfStockAlertActive: true },
          $inc: { outOfStockAlertCycle: 1 },
        },
        { new: true, session }
      )
        .select("+outOfStockAlertCycle")
        .lean();

      if (outOfStockTransition) {
        notifications.push(
          ...(await createAdminNotification(
            {
              eventKey: `inventory:${product._id}:out:${outOfStockTransition.outOfStockAlertCycle}`,
              type: "out_of_stock",
              title: "Out of stock",
              description: `${product.name} is out of stock. Restock this product to make it available again.`,
              productId: product._id,
              productName: product.name,
              productImage: product.productImage?.[0] || "",
              availableStock: 0,
              lowStockThreshold,
            },
            { session }
          ))
        );
      }
    }
  } else {
    await Product.updateOne(
      { _id: product._id, outOfStockAlertActive: true },
      { $set: { outOfStockAlertActive: false } },
      { session }
    );
  }

  return notifications;
};

export const reconcileProductInventory = async (productIds, { session: existingSession } = {}) => {
  const ids = [...new Set((Array.isArray(productIds) ? productIds : [productIds]).filter(Boolean).map(String))];
  if (ids.length === 0) return [];

  if (existingSession) {
    const notifications = [];
    for (const productId of ids) {
      notifications.push(...(await evaluateProductStock(productId, existingSession)));
    }
    return notifications;
  }

  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const notifications = [];
    for (const productId of ids) {
      notifications.push(...(await evaluateProductStock(productId, session)));
    }
    await session.commitTransaction();
    try {
      emitAdminNotifications(notifications);
    } catch (error) {
      console.error("Emit inventory notifications error:", error);
    }
    return notifications;
  } catch (error) {
    if (session.inTransaction()) await session.abortTransaction();
    throw error;
  } finally {
    await session.endSession();
  }
};

export const restoreOrderInventory = async (order, session) => {
  if (!order.inventoryDeductedAt || order.inventoryRestoredAt) return [];

  const quantitiesByVariant = new Map();
  const productIds = new Set();
  for (const item of order.items) {
    const variantId = String(item.variantId);
    quantitiesByVariant.set(
      variantId,
      (quantitiesByVariant.get(variantId) || 0) + Number(item.quantity || 0)
    );
    productIds.add(String(item.productId));
  }

  const operations = [...quantitiesByVariant].map(([variantId, quantity]) => ({
    updateOne: {
      filter: { _id: variantId },
      update: { $inc: { stock: quantity } },
    },
  }));
  if (operations.length > 0) {
    await ProductVariant.bulkWrite(operations, { session });
  }

  order.inventoryRestoredAt = new Date();
  await order.save({ session });

  return reconcileProductInventory([...productIds], { session });
};
