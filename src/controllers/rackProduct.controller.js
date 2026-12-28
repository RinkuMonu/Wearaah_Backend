import mongoose from "mongoose";
import { deleteLocalFile } from "../config/multer.js";
import RackProduct from "../models/rackProduct.model.js";

const VALID_RACK_CATEGORIES = ["shirts", "tshirts", "jeans"];

// Public: GET /api/rack-products
export const getPublicRackProducts = async (req, res) => {
  try {
    const { category } = req.query;
    const filter = { isActive: true };
    if (category && VALID_RACK_CATEGORIES.includes(String(category).toLowerCase())) {
      filter.rackCategory = String(category).toLowerCase();
    }

    const items = await RackProduct.find(filter)
      .populate("productId", "name slug startingPrice mrp productImage isActive")
      .sort({ displayOrder: 1, createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      count: items.length,
      items,
    });
  } catch (error) {
    console.error("Get Public Rack Products Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch rack products",
    });
  }
};

// Admin: GET /api/rack-products/admin
export const getAdminRackProducts = async (req, res) => {
  try {
    const { category } = req.query;
    const filter = {};
    if (category && VALID_RACK_CATEGORIES.includes(String(category).toLowerCase())) {
      filter.rackCategory = String(category).toLowerCase();
    }

    const items = await RackProduct.find(filter)
      .populate("productId", "name slug startingPrice mrp productImage")
      .sort({ rackCategory: 1, displayOrder: 1, createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      count: items.length,
      items,
    });
  } catch (error) {
    console.error("Get Admin Rack Products Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch rack products",
    });
  }
};

// Admin: POST /api/rack-products
export const createRackProduct = async (req, res) => {
  try {
    const {
      rackCategory,
      title,
      productId,
      price,
      originalPrice,
      displayOrder,
      isActive,
      imageUrl,
    } = req.body;

    const normalizedCategory = String(rackCategory || "").trim().toLowerCase();
    if (!VALID_RACK_CATEGORIES.includes(normalizedCategory)) {
      if (req.file) deleteLocalFile(`uploads/${req.file.filename}`);
      return res.status(400).json({
        success: false,
        message: "rackCategory must be one of: shirts, tshirts, jeans",
      });
    }

    const trimmedTitle = String(title || "").trim();
    if (!trimmedTitle) {
      if (req.file) deleteLocalFile(`uploads/${req.file.filename}`);
      return res.status(400).json({
        success: false,
        message: "Title is required",
      });
    }

    const rackImage = req.file ? `/uploads/${req.file.filename}` : String(imageUrl || "").trim();
    if (!rackImage) {
      return res.status(400).json({
        success: false,
        message: "Rack product image is required",
      });
    }

    const resolvedProductId =
      productId && mongoose.isValidObjectId(productId) ? productId : null;

    let resolvedOrder = Number(displayOrder);
    if (!Number.isFinite(resolvedOrder) || resolvedOrder < 0) {
      const last = await RackProduct.findOne({ rackCategory: normalizedCategory })
        .sort({ displayOrder: -1 })
        .select("displayOrder")
        .lean();
      resolvedOrder = (Number(last?.displayOrder) || 0) + 1;
    }

    const created = await RackProduct.create({
      rackCategory: normalizedCategory,
      title: trimmedTitle,
      productId: resolvedProductId,
      rackImage,
      price: Math.max(0, Number(price) || 0),
      originalPrice: Math.max(0, Number(originalPrice) || 0),
      displayOrder: resolvedOrder,
      isActive: isActive === undefined ? true : isActive === true || isActive === "true",
      addedBy: req.user?._id || req.user?.id || null,
    });

    const populated = await RackProduct.findById(created._id)
      .populate("productId", "name slug startingPrice mrp productImage")
      .lean();

    return res.status(201).json({
      success: true,
      message: "Rack product created successfully",
      item: populated,
    });
  } catch (error) {
    if (req.file) deleteLocalFile(`uploads/${req.file.filename}`);
    console.error("Create Rack Product Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to create rack product",
    });
  }
};

// Admin: PUT /api/rack-products/:id
export const updateRackProduct = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      if (req.file) deleteLocalFile(`uploads/${req.file.filename}`);
      return res.status(400).json({ success: false, message: "Invalid rack product ID" });
    }

    const existing = await RackProduct.findById(id);
    if (!existing) {
      if (req.file) deleteLocalFile(`uploads/${req.file.filename}`);
      return res.status(404).json({ success: false, message: "Rack product not found" });
    }

    const {
      rackCategory,
      title,
      productId,
      price,
      originalPrice,
      displayOrder,
      isActive,
      imageUrl,
    } = req.body;

    if (rackCategory !== undefined) {
      const normalized = String(rackCategory).trim().toLowerCase();
      if (!VALID_RACK_CATEGORIES.includes(normalized)) {
        if (req.file) deleteLocalFile(`uploads/${req.file.filename}`);
        return res.status(400).json({
          success: false,
          message: "rackCategory must be one of: shirts, tshirts, jeans",
        });
      }
      existing.rackCategory = normalized;
    }

    if (title !== undefined && String(title).trim()) {
      existing.title = String(title).trim();
    }
    if (productId !== undefined) {
      existing.productId = productId && mongoose.isValidObjectId(productId) ? productId : null;
    }
    if (price !== undefined) existing.price = Math.max(0, Number(price) || 0);
    if (originalPrice !== undefined) {
      existing.originalPrice = Math.max(0, Number(originalPrice) || 0);
    }
    if (displayOrder !== undefined && Number.isFinite(Number(displayOrder))) {
      existing.displayOrder = Number(displayOrder);
    }
    if (isActive !== undefined) {
      existing.isActive = isActive === true || isActive === "true";
    }

    if (req.file) {
      const oldImg = existing.rackImage;
      existing.rackImage = `/uploads/${req.file.filename}`;
      if (oldImg && oldImg.startsWith("/uploads/")) {
        deleteLocalFile(oldImg.replace(/^\//, ""));
      }
    } else if (imageUrl !== undefined && String(imageUrl).trim()) {
      existing.rackImage = String(imageUrl).trim();
    }

    await existing.save();

    const populated = await RackProduct.findById(existing._id)
      .populate("productId", "name slug startingPrice mrp productImage")
      .lean();

    return res.status(200).json({
      success: true,
      message: "Rack product updated successfully",
      item: populated,
    });
  } catch (error) {
    if (req.file) deleteLocalFile(`uploads/${req.file.filename}`);
    console.error("Update Rack Product Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to update rack product",
    });
  }
};

// Admin: DELETE /api/rack-products/:id
export const deleteRackProduct = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: "Invalid rack product ID" });
    }

    const deleted = await RackProduct.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ success: false, message: "Rack product not found" });
    }

    if (deleted.rackImage && deleted.rackImage.startsWith("/uploads/")) {
      deleteLocalFile(deleted.rackImage.replace(/^\//, ""));
    }

    return res.status(200).json({
      success: true,
      message: "Rack product deleted successfully",
    });
  } catch (error) {
    console.error("Delete Rack Product Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to delete rack product",
    });
  }
};
