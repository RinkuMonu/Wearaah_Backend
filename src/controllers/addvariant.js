import mongoose from "mongoose";
import Product from "../models/product.model.js";
import ProductVariant from "../models/productVariant.model.js";
import Wishlist from "../models/wishlist.model.js";
import reviewModel from "../models/review.model.js";
import Seller from "../models/roleWiseModal/seller.modal.js";
import { reconcileProductInventory } from "../service/inventoryNotification.service.js";

/* =========================
   COMMON HELPERS
========================= */

const formatCode = (value = "") =>
  value.toString().replace(/\s+/g, "").toUpperCase().slice(0, 4);

const generateSKU = (product, size, color) => {
  const brandCode = "WEAR";
  const categoryCode = formatCode(product?.categoryId?.name || "GEN");
  const sizeCode = formatCode(size || "STD");
  const colorCode = formatCode(color || "DEF");
  const uniqueCode = Math.random().toString(36).substring(2, 6).toUpperCase();

  return `${brandCode}-${categoryCode}-${colorCode}-${sizeCode}-${uniqueCode}`;
};

// Product ke sellerId se actual Seller document ID nikalna
const getActualSellerId = async (sellerId) => {
  if (!sellerId || !mongoose.Types.ObjectId.isValid(sellerId)) {
    return null;
  }

  // Agar sellerId already Seller document ki _id hai
  let seller = await Seller.findById(sellerId).select("_id");

  // Agar sellerId User ki _id hai, to Seller document find karo
  if (!seller) {
    seller = await Seller.findOne({ userId: sellerId }).select("_id");
  }

  return seller?._id || null;
};

const isValidPricing = (pricing) => {
  return (
    pricing &&
    Number(pricing.mrp) > 0 &&
    Number(pricing.costPrice) > 0 &&
    Number(pricing.sellingPrice) > 0 &&
    Number(pricing.costPrice) <= Number(pricing.mrp) &&
    Number(pricing.sellingPrice) <= Number(pricing.mrp)
  );
};

/* =========================
   ADD VARIANT
   POST /api/variant/admin/products/:productId/variants
========================= */

export const addVariant = async (req, res) => {
  try {
    const { productId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid product ID",
      });
    }

    let {
      variantTitle,
      variantDiscription,
      pricing,
      size,
      sizes,
      color,
      stock,
    } = req.body;

    if (typeof sizes === "string") {
      try {
        sizes = JSON.parse(sizes);
      } catch {
        return res.status(400).json({
          success: false,
          message: "Invalid sizes format",
        });
      }
    }

    const isMultiSize = Array.isArray(sizes) && sizes.length > 0;

    if (!variantTitle || (!size && !isMultiSize) || !color) {
      return res.status(400).json({
        success: false,
        message: "variantTitle, size/sizes and color are required",
      });
    }

    const variantImages =
      req.files?.map((file) => `/uploads/${file.filename}`) || [];

    if (variantImages.length < 3) {
      return res.status(400).json({
        success: false,
        message: "Minimum 3 variant images are required",
      });
    }

    const product = await Product.findOne({
      _id: productId,
      isActive: true,
      status: "approved",
    })
      .select("sellerId categoryId")
      .populate("categoryId", "name")
      .lean();

    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product inactive or under QC",
      });
    }

    // Seller ownership check
    const productSellerId = product.sellerId?.toString();
    const loggedInUserId = req.user.id.toString();

    const productSeller = await Seller.findOne({
      $or: [
        { _id: productSellerId },
        { userId: productSellerId },
      ],
    }).select("_id userId");

    if (
      productSeller &&
      productSeller.userId.toString() !== loggedInUserId &&
      productSeller._id.toString() !== loggedInUserId &&
      req.user.role !== "superadmin"
    ) {
      return res.status(403).json({
        success: false,
        message: "You are not allowed to add variants to this product",
      });
    }

    const actualSellerId = await getActualSellerId(product.sellerId);

    if (!actualSellerId) {
      return res.status(404).json({
        success: false,
        message: "Seller not found for this product",
      });
    }

    color = color.toLowerCase().trim();

    const variantsToCreate = [];

    // Multi-size variant creation
    if (isMultiSize) {
      for (const item of sizes) {
        const sizeVal = item.size?.toUpperCase().trim();

        if (!sizeVal) continue;

        let itemPricing = item.pricing;

        if (typeof itemPricing === "string") {
          try {
            itemPricing = JSON.parse(itemPricing);
          } catch {
            continue;
          }
        }

        if (!isValidPricing(itemPricing)) continue;

        const itemStock = Number(item.stock ?? 0);

        if (!Number.isFinite(itemStock) || itemStock < 0) continue;

        const existsVariant = await ProductVariant.findOne({
          productId,
          size: sizeVal,
          color,
        });

        if (existsVariant) continue;

        itemPricing = {
          mrp: Number(itemPricing.mrp),
          costPrice: Number(itemPricing.costPrice),
          sellingPrice: Number(itemPricing.sellingPrice),
          taxPercent: Number(itemPricing.taxPercent || 0),
        };

        variantsToCreate.push({
          productId,
          sellerId: actualSellerId,
          status: "pending",
          variantTitle,
          variantDiscription,
          color,
          size: sizeVal,
          pricing: itemPricing,
          stock: itemStock,
          variantImages,
          sku: generateSKU(product, sizeVal, color),
        });
      }
    } else {
      // Single-size variant creation
      size = size.toUpperCase().trim();

      if (typeof pricing === "string") {
        try {
          pricing = JSON.parse(pricing);
        } catch {
          return res.status(400).json({
            success: false,
            message: "Invalid pricing JSON",
          });
        }
      }

      if (!isValidPricing(pricing)) {
        return res.status(400).json({
          success: false,
          message: "Valid MRP, Cost Price and Selling Price are required",
        });
      }

      stock = Number(stock ?? 0);

      if (!Number.isFinite(stock) || stock < 0) {
        return res.status(400).json({
          success: false,
          message: "Invalid stock value",
        });
      }

      const existsVariant = await ProductVariant.findOne({
        productId,
        size,
        color,
      });

      if (existsVariant) {
        return res.status(409).json({
          success: false,
          message: "Variant already exists for this size and color",
        });
      }

      variantsToCreate.push({
        productId,
        sellerId: actualSellerId,
        status: "pending",
        variantTitle,
        variantDiscription,
        color,
        size,
        pricing: {
          mrp: Number(pricing.mrp),
          costPrice: Number(pricing.costPrice),
          sellingPrice: Number(pricing.sellingPrice),
          taxPercent: Number(pricing.taxPercent || 0),
        },
        stock,
        variantImages,
        sku: generateSKU(product, size, color),
      });
    }

    if (variantsToCreate.length === 0) {
      return res.status(409).json({
        success: false,
        message: "All variants already exist or supplied data is invalid",
      });
    }

    const createdVariants = await ProductVariant.insertMany(variantsToCreate);

    await Product.findByIdAndUpdate(productId, {
      $addToSet: {
        sizeValue: { $each: variantsToCreate.map((v) => v.size) },
        colorValue: color,
      },
      $set: {
        isNewVariantAdd: true,
      },
    });

    await reconcileProductInventory(productId);

    return res.status(201).json({
      success: true,
      message: "Variant(s) added successfully and sent for QC",
      count: createdVariants.length,
      variants: createdVariants,
    });
  } catch (error) {
    console.error("Add variant error:", error);

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Variant already exists",
      });
    }

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to add variant",
    });
  }
};

/* =========================
   UPDATE VARIANT
   PUT /api/variant/admin/variants/:id
========================= */

export const updateVariant = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid variant ID",
      });
    }

    let {
      variantTitle,
      variantDiscription,
      pricing,
      size,
      color,
      stock,
    } = req.body;

    const variant = await ProductVariant.findById(id);

    if (!variant) {
      return res.status(404).json({
        success: false,
        message: "Variant not found",
      });
    }

    let variantImages = variant.variantImages || [];

    if (req.body.existingImages) {
      try {
        variantImages = JSON.parse(req.body.existingImages);

        if (!Array.isArray(variantImages)) {
          return res.status(400).json({
            success: false,
            message: "existingImages must be an array",
          });
        }
      } catch {
        return res.status(400).json({
          success: false,
          message: "Invalid existingImages format",
        });
      }
    }

    if (req.files?.length) {
      const newImages = req.files.map(
        (file) => `/uploads/${file.filename}`
      );

      variantImages = [...variantImages, ...newImages];
    }

    if (typeof pricing === "string") {
      try {
        pricing = JSON.parse(pricing);
      } catch {
        return res.status(400).json({
          success: false,
          message: "Invalid pricing JSON",
        });
      }
    }

    if (!isValidPricing(pricing)) {
      return res.status(400).json({
        success: false,
        message: "Valid MRP, Cost Price and Selling Price are required",
      });
    }

    pricing = {
      mrp: Number(pricing.mrp),
      costPrice: Number(pricing.costPrice),
      sellingPrice: Number(pricing.sellingPrice),
      taxPercent: Number(pricing.taxPercent || 0),
    };

    stock = Number(stock);

    if (!Number.isFinite(stock) || stock < 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid stock value",
      });
    }

    color = color.toLowerCase().trim();
    size = size.toUpperCase().trim();

    const duplicate = await ProductVariant.findOne({
      _id: { $ne: id },
      productId: variant.productId,
      size,
      color,
    });

    if (duplicate) {
      return res.status(409).json({
        success: false,
        message: "Variant already exists for this size and color",
      });
    }

    const isImagesChanged = req.files?.length > 0;

    const isOnlyStockUpdate =
      stock !== variant.stock &&
      pricing.mrp === variant.pricing.mrp &&
      pricing.costPrice === variant.pricing.costPrice &&
      pricing.sellingPrice === variant.pricing.sellingPrice &&
      size === variant.size &&
      color === variant.color &&
      !isImagesChanged;

    const updatedVariant = await ProductVariant.findByIdAndUpdate(
      id,
      {
        variantTitle,
        variantDiscription,
        size,
        color,
        pricing,
        stock,
        variantImages,
        ...(isOnlyStockUpdate ? {} : { status: "pending" }),
      },
      {
        new: true,
        runValidators: true,
      }
    );

    await reconcileProductInventory(variant.productId);

    if (isImagesChanged) {
      await Product.findByIdAndUpdate(variant.productId, {
        isNewVariantAdd: true,
      });
    }

    return res.status(200).json({
      success: true,
      message: isOnlyStockUpdate
        ? "Stock updated successfully"
        : "Variant updated and sent for QC",
      variant: updatedVariant,
    });
  } catch (error) {
    console.error("Update variant error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to update variant",
    });
  }
};

/* =========================
   UPDATE VARIANT SELLER
   PATCH /api/variant/admin/variants/:id/seller
   SUPER ADMIN ONLY
========================= */

export const updateVariantSeller = async (req, res) => {
  try {
    const { id } = req.params;
    const { sellerId } = req.body;

    if (
      !mongoose.Types.ObjectId.isValid(id) ||
      !mongoose.Types.ObjectId.isValid(sellerId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid variant ID and sellerId are required",
      });
    }

    const seller = await Seller.findById(sellerId).select("_id");

    if (!seller) {
      return res.status(404).json({
        success: false,
        message: "Seller not found",
      });
    }

    const variant = await ProductVariant.findByIdAndUpdate(
      id,
      { sellerId: seller._id },
      {
        new: true,
        runValidators: true,
      }
    );

    if (!variant) {
      return res.status(404).json({
        success: false,
        message: "Variant not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Variant seller updated successfully",
      variant,
    });
  } catch (error) {
    console.error("Update variant seller error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update variant seller",
    });
  }
};

/* =========================
   UPDATE SINGLE / BULK STOCK
========================= */

export const updateVariantStock = async (req, res) => {
  try {
    const { variants } = req.body;

    if (!Array.isArray(variants) || variants.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Variants array required",
      });
    }

    const bulkOps = [];
    const variantIds = [];

    for (const item of variants) {
      if (!mongoose.Types.ObjectId.isValid(item.id)) continue;

      const newStock = Number(item.stock);

      if (!Number.isFinite(newStock) || newStock < 0) continue;

      bulkOps.push({
        updateOne: {
          filter: { _id: item.id },
          update: { $set: { stock: newStock } },
        },
      });
      variantIds.push(item.id);
    }

    if (bulkOps.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No valid variants to update",
      });
    }

    const variantsToUpdate = await ProductVariant.find({
      _id: { $in: variantIds },
    })
      .select("productId")
      .lean();

    await ProductVariant.bulkWrite(bulkOps);
    await reconcileProductInventory(
      variantsToUpdate.map((variant) => variant.productId)
    );

    return res.status(200).json({
      success: true,
      message: "Stock updated successfully",
    });
  } catch (error) {
    console.error("Update stock error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update stock",
    });
  }
};

/* =========================
   GET VARIANTS BY PRODUCT
========================= */

export const getVariantsByProduct = async (req, res) => {
  try {
    const userId = req.user?.id;
    const role = req.user?.role;

    const filter = {
      productId: req.params.productId,
      isActive: true,
    };

    if (!["seller", "superadmin"].includes(role)) {
      filter.status = "approved";
    }

    const selectFields = ["seller", "superadmin"].includes(role)
      ? ""
      : "-pricing.costPrice";

    const variants = await ProductVariant.find(filter)
      .populate("productId")
      .select(selectFields)
      .sort({ createdAt: -1 })
      .lean();

    const variantIds = variants.map((v) => v._id);

    const reviews = await reviewModel.aggregate([
      {
        $match: {
          variantId: { $in: variantIds },
        },
      },
      {
        $group: {
          _id: "$variantId",
          avgRating: { $avg: "$rating" },
          totalReviews: { $sum: 1 },
        },
      },
    ]);

    const reviewMap = {};

    reviews.forEach((r) => {
      reviewMap[r._id.toString()] = {
        avgRating: Number(r.avgRating.toFixed(1)),
        totalReviews: r.totalReviews,
      };
    });

    let wishSet = new Set();

    if (userId) {
      const wishlist = await Wishlist.find({ userId })
        .select("variantId")
        .lean();

      wishSet = new Set(
        wishlist.map((w) => w.variantId.toString())
      );
    }

    const updatedVariants = variants.map((v) => ({
      ...v,
      isWishlisted: wishSet.has(v._id.toString()),
      rating: reviewMap[v._id.toString()]?.avgRating || 0,
      totalReviews: reviewMap[v._id.toString()]?.totalReviews || 0,
    }));

    return res.status(200).json({
      success: true,
      count: updatedVariants.length,
      variants: updatedVariants,
    });
  } catch (error) {
    console.error("Get variants error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch variants",
      error: error.message,
    });
  }
};

/* =========================
   GET SINGLE VARIANT
========================= */

export const getVariantById = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid variant ID",
      });
    }

    const variant = await ProductVariant.findById(req.params.id).populate(
      "productId",
      "name productImage"
    );

    if (!variant || !variant.isActive) {
      return res.status(404).json({
        success: false,
        message: "Variant not found",
      });
    }

    return res.status(200).json({
      success: true,
      variant,
    });
  } catch (error) {
    console.error("Get variant error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch variant",
    });
  }
};

/* =========================
   GET ALL VARIANTS
========================= */

export const getAllVariants = async (req, res) => {
  try {
    const {
      search = "",
      page = 1,
      limit = 10,
      sort = "newest",
      color,
      size,
      minPrice,
      maxPrice,
      lowStock,
      category,
      status,
    } = req.query;

    const currentPage = Math.max(Number(page) || 1, 1);
    const pageLimit = Math.max(Number(limit) || 10, 1);

    const query = {};
    const userId = req.user?.id;
    const role = req.user?.role;

    if (role === "seller") {
      const seller = await Seller.findOne({ userId }).select("_id");

      if (!seller) {
        return res.status(404).json({
          success: false,
          message: "Seller profile not found",
        });
      }

      query.sellerId = seller._id;
    }

    if (search) {
      query.$or = [
        { variantTitle: { $regex: search, $options: "i" } },
        { sku: { $regex: search, $options: "i" } },
        { hsnCode: { $regex: search, $options: "i" } },
      ];
    }

    if (color) query.color = color.toLowerCase();
    if (size) query.size = size.toUpperCase();
    if (status) query.status = status.toLowerCase();

    if (minPrice || maxPrice) {
      query["pricing.sellingPrice"] = {};

      if (minPrice) {
        query["pricing.sellingPrice"].$gte = Number(minPrice);
      }

      if (maxPrice) {
        query["pricing.sellingPrice"].$lte = Number(maxPrice);
      }
    }

    if (lowStock === "true") {
      query.stock = { $lte: 5 };
    }

    let sortOption = { createdAt: -1 };

    switch (sort) {
      case "stock_asc":
        sortOption = { stock: 1 };
        break;
      case "stock_desc":
        sortOption = { stock: -1 };
        break;
      case "price_asc":
        sortOption = { "pricing.sellingPrice": 1 };
        break;
      case "price_desc":
        sortOption = { "pricing.sellingPrice": -1 };
        break;
      default:
        sortOption = { createdAt: -1 };
    }

    const skip = (currentPage - 1) * pageLimit;

    const [variantsRaw, total] = await Promise.all([
      ProductVariant.find(query)
        .populate({
          path: "productId",
          match: {
            ...(category && { subCategoryId: category }),
            ...(role === "seller" && {
              sellerId: query.sellerId,
            }),
          },
          select: "name category",
        })
        .sort(sortOption)
        .skip(skip)
        .limit(pageLimit)
        .lean(),

      ProductVariant.countDocuments(query),
    ]);

    const variants = variantsRaw.filter((v) => v.productId !== null);

    const [
      totalVariants,
      inStock,
      lowStockCount,
      outOfStock,
      pendingQC,
    ] = await Promise.all([
      ProductVariant.countDocuments(),
      ProductVariant.countDocuments({ stock: { $gt: 5 } }),
      ProductVariant.countDocuments({ stock: { $gt: 0, $lte: 5 } }),
      ProductVariant.countDocuments({ stock: 0 }),
      ProductVariant.countDocuments({
        status: "pending",
        isActive: true,
      }),
    ]);

    return res.status(200).json({
      success: true,
      page: currentPage,
      limit: pageLimit,
      totalVariants: variants.length,
      total,
      totalPages: Math.ceil(total / pageLimit),
      variants,
      stats: {
        total: totalVariants,
        inStock,
        lowStock: lowStockCount,
        outOfStock,
        pendingQC,
      },
    });
  } catch (error) {
    console.error("Get all variants error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch variants",
      error: error.message,
    });
  }
};

/* =========================
   GET QC VARIANTS
========================= */

export const getAllQcVariants = async (req, res) => {
  try {
    const { productId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid product ID",
      });
    }

    const variants = await ProductVariant.find({
      productId,
      status: "pending",
      isActive: true,
    }).lean();

    if (!variants.length) {
      return res.status(404).json({
        success: false,
        message: "No QC variants found for this product",
      });
    }

    return res.status(200).json({
      success: true,
      count: variants.length,
      variants,
    });
  } catch (error) {
    console.error("Get QC variants error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch QC variants",
      error: error.message,
    });
  }
};

/* =========================
   UPDATE VARIANT STATUS BY ADMIN
========================= */

export const updateVariantStatusByAdmin = async (req, res) => {
  try {
    const { status, qcNote = "" } = req.body;

    if (!["approved", "rejected"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid status value",
      });
    }

    const variant = await ProductVariant.findById(req.params.id);

    if (!variant) {
      return res.status(404).json({
        success: false,
        message: "Variant not found",
      });
    }

    if (variant.status !== "pending") {
      return res.status(400).json({
        success: false,
        message: "Review already completed for this variant",
      });
    }

    if (status === "rejected" && !qcNote.trim()) {
      return res.status(400).json({
        success: false,
        message: "Rejection reason is required",
      });
    }

    variant.status = status;
    variant.qcActionBy = req.user.id;
    variant.qcAt = new Date();
    variant.qcNote = status === "rejected" ? qcNote : "";

    if (status === "approved") {
      const pendingVariants = await ProductVariant.countDocuments({
        productId: variant.productId,
        status: "pending",
        _id: { $ne: variant._id },
      });

      if (pendingVariants === 0) {
        await Product.findByIdAndUpdate(variant.productId, {
          isNewVariantAdd: false,
        });
      }
    }

    await variant.save();
    await reconcileProductInventory(variant.productId);

    return res.status(200).json({
      success: true,
      message:
        status === "approved"
          ? "Variant approved and now live"
          : "Variant rejected successfully",
      variant,
    });
  } catch (error) {
    console.error("Update variant status error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update variant status",
      error: error.message,
    });
  }
};

/* =========================
   DELETE VARIANT (SOFT)
========================= */

export const deleteVariant = async (req, res) => {
  try {
    const variant = await ProductVariant.findByIdAndUpdate(
      req.params.id,
      { isActive: false },
      { new: true }
    );

    if (!variant) {
      return res.status(404).json({
        success: false,
        message: "Variant not found",
      });
    }

    await reconcileProductInventory(variant.productId);

    return res.status(200).json({
      success: true,
      message: "Variant deleted successfully",
    });
  } catch (error) {
    console.error("Delete variant error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to delete variant",
      error: error.message,
    });
  }
};

/* =========================
   GLOBAL SEARCH
========================= */

export const globalSearch = async (req, res) => {
  try {
    const { q = "" } = req.query;

    if (!q.trim()) {
      return res.status(200).json({
        success: true,
        data: [],
      });
    }

    const products = await Product.find({
      $or: [
        { name: { $regex: q, $options: "i" } },
        { keywords: { $elemMatch: { $regex: q, $options: "i" } } },
      ],
    })
      .select("name keywords")
      .limit(10);

    return res.status(200).json({
      success: true,
      data: products,
    });
  } catch (error) {
    console.error("Global search error:", error);

    return res.status(500).json({
      success: false,
      message: "Global search failed",
    });
  }
};

/* =========================
   AUTO SUGGEST
========================= */

export const autoSuggest = async (req, res) => {
  try {
    const { q = "" } = req.query;

    if (!q.trim()) {
      return res.status(200).json({
        success: true,
        data: [],
      });
    }

    const products = await Product.find({
      $or: [
        { keywords: { $elemMatch: { $regex: q, $options: "i" } } },
        { name: { $regex: q, $options: "i" } },
      ],
    })
      .select("name keywords")
      .limit(6);

    const suggestions = [];

    products.forEach((product) => {
      const matchedKeywords = (product.keywords || []).filter((keyword) =>
        keyword.toLowerCase().includes(q.toLowerCase())
      );

      suggestions.push(...matchedKeywords);

      if (product.name?.toLowerCase().includes(q.toLowerCase())) {
        suggestions.push(product.name);
      }
    });

    const unique = [...new Set(suggestions)].slice(0, 6);

    return res.status(200).json({
      success: true,
      data: unique,
    });
  } catch (error) {
    console.error("Auto suggest error:", error);

    return res.status(500).json({
      success: false,
      message: "Auto suggest failed",
    });
  }
};