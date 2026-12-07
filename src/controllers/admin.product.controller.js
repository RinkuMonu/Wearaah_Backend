import Product from "../models/product.model.js";
import ProductVariant from "../models/productVariant.model.js";
import Category from "../models/category.model.js";
import SubCategory from "../models/subcategory.modal.js";
import brandModal from "../models/brand.modal.js";
import slugify from "slugify";
import mongoose from "mongoose";
import sellerModal from "../models/roleWiseModal/seller.modal.js";

const generateProductSlug = async (name, productId = null) => {
  const baseSlug = slugify(name, {
    lower: true,
    strict: true,
    trim: true,
  });

  let slug = baseSlug;
  let counter = 1;

  while (
    await Product.exists({
      slug,
      ...(productId && { _id: { $ne: productId } }),
    })
      .select("slug")
      .lean()
  ) {
    slug = `${baseSlug}-${counter++}`;
  }

  return slug;
};

const extractProductId = (source = {}) =>
  String(source?.id || source?._id || source?.productId || "").trim();

const applyProductIdFilter = (query, productMatch, res) => {
  const requestedId = extractProductId(query);
  if (!requestedId) return true;
  if (!mongoose.isValidObjectId(requestedId)) {
    res.status(400).json({
      success: false,
      message: "Invalid product ID",
    });
    return false;
  }
  productMatch._id = new mongoose.Types.ObjectId(requestedId);
  return true;
};
/* =========================
   CREATE PRODUCT
========================= */

export const createProduct = async (req, res) => {
  try {
    const {
      brandId,
      subCategoryId,
      wearTypeId,
      name,
      hsnCode,
      gender,
      status,
      description,
      specifications = {},
      keywords = [],
      price,
      sellingPrice,
      mrp,
      compareAtPrice,
      discountPrice,
      costPrice,
      costPerItem,
      stock,
      quantity,
      lowStockThreshold,
      sku,
      size,
      color,
    } = req.body;

    /* =====================
       BASIC VALIDATION
    ====================== */
    if (
      !brandId ||
      !subCategoryId ||
      !name ||
      !description ||
      !hsnCode ||
      !gender
    ) {
      return res.status(400).json({
        success: false,
        message:
          "brandId, subCategoryId, name, hsnCode, gender description are required",
      });
    }
    const validStatus = status || "pending";
    if (!["draft", "pending"].includes(validStatus)) {
      return res.status(400).json({
        success: false,
        message: "Use only 'pending' or 'draft' status for product creation",
      });
    }

    if (!req.files || req.files.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Product image is required",
      });
    }
    const productImage = req.files.map((file) => `/uploads/${file.filename}`);

    /* =====================
     CATEGORY VALIDATION
  ====================== */
    const [subCategoryDoc, brandExist] = await Promise.all([
      SubCategory.findOne({ _id: subCategoryId }),
      brandModal.findOne({ _id: brandId, isActive: true }),
    ]);

    if (!subCategoryDoc) {
      return res.status(400).json({
        success: false,
        message: "Invalid sub category for selected category",
      });
    }
    // console.log(subCategoryDoc);
    if (!brandExist) {
      return res.status(400).json({
        success: false,
        message: "Invalid brand or inactive",
      });
    }

    const normalizeArray = (data) => {
      if (!data) return [];

      if (typeof data === "string") {
        return data.split(",").map((item) => item.trim().toLowerCase());
      }

      if (Array.isArray(data)) {
        return data.map((item) => item.trim().toLowerCase());
      }

      return [];
    };
    const parsedKeywords = normalizeArray(keywords);
    let parsedSpecifications = specifications;

    if (typeof specifications === "string") {
      try {
        parsedSpecifications = JSON.parse(specifications);
      } catch {
        return res.status(400).json({
          success: false,
          message: "Invalid JSON format in specifications",
        });
      }
    }

    if (
      !parsedSpecifications ||
      typeof parsedSpecifications !== "object" ||
      Array.isArray(parsedSpecifications)
    ) {
      return res.status(400).json({
        success: false,
        message: "Specifications must be an object",
      });
    }

    const allowedAttributes = subCategoryDoc.attributes || new Map();

    for (const key of Object.keys(parsedSpecifications)) {
      const attributeConfig = allowedAttributes.get(key);
      console.log(attributeConfig);

      if (!attributeConfig) {
        return res.status(400).json({
          success: false,
          message: `Invalid specification key: ${key}`,
        });
      }

      if (
        attributeConfig.values?.length &&
        !attributeConfig.values.includes(parsedSpecifications[key])
      ) {
        return res.status(400).json({
          success: false,
          message: `Invalid value for ${key}: ${parsedSpecifications[key]}`,
        });
      }
    }

    for (const [key, config] of allowedAttributes.entries()) {
      if (config.required && !parsedSpecifications[key]) {
        return res.status(400).json({
          success: false,
          message: `${key} is required`,
        });
      }
    }

    /* =====================
       CREATE PRODUCT
    ====================== */
    const slug = await generateProductSlug(req.body.name);
    const parsedLowStock = Math.max(0, Number(lowStockThreshold ?? 10) || 10);
    const product = await Product.create({
      sellerId: req.user.id,
      wearTypeId,
      brandId,
      categoryId: subCategoryDoc.categoryId,
      subCategoryId,
      name: name.trim(),
      hsnCode,
      slug,
      gender,
      description,
      status: validStatus,
      lowStockThreshold: parsedLowStock,
      specifications: parsedSpecifications,
      productImage,
      keywords: parsedKeywords,
    });

    const resolvedSellingPrice = Number(sellingPrice ?? price ?? 0);
    const resolvedMrp = Number(mrp ?? compareAtPrice ?? discountPrice ?? resolvedSellingPrice);
    const resolvedCostPrice = Number(costPrice ?? costPerItem ?? 0);
    const resolvedStock = Math.max(0, Number(stock ?? quantity ?? 0) || 0);

    let defaultVariant = null;
    if (resolvedSellingPrice > 0) {
      const resolvedSku =
        (sku && String(sku).trim()) ||
        `WR-${String(hsnCode).trim()}-${Date.now().toString().slice(-5)}`;

      defaultVariant = await ProductVariant.create({
        productId: product._id,
        sellerId: req.user.id,
        variantTitle: `${name.trim()} - ${color || "Default"} / ${size || "Free"}`,
        variantDiscription: description,
        size: size || "Free",
        color: color || "Default",
        pricing: {
          costPrice: resolvedCostPrice,
          mrp: Math.max(1, resolvedMrp || resolvedSellingPrice),
          sellingPrice: Math.max(1, resolvedSellingPrice),
        },
        stock: resolvedStock,
        sku: resolvedSku,
        variantImages: productImage,
        status: "approved",
        isActive: true,
      });

      product.defaultVariantId = defaultVariant._id;
      await product.save();
    }

    return res.status(201).json({
      success: true,
      message: defaultVariant
        ? "Product created successfully with initial pricing and stock"
        : "Product created successfully now add variants to make it live",
      product,
      variant: defaultVariant,
    });
  } catch (error) {
    console.error("CREATE PRODUCT ERROR:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Product creation failed",
    });
  }
};

export const getProducts = async (req, res) => {
  try {
    const {
      search,
      category,
      subCategory,
      brand,
      color,
      size,
      minPrice,
      maxPrice,
      sort,
      page = 1,
      limit = 10,
      isTrending,
      isBestSelling,
      isTopRated,
    } = req.query;
    const { id, role } = req.user;

    // const isPrivileged =
    //   req.user?.role === "superAdmin" ||
    //   req.user?.role === "seller";
    const isPrivileged = false;

    const pageNumber = Number(page);
    const pageSize = Number(limit);
    const skip = (pageNumber - 1) * pageSize;

    /* ---------------- PRODUCT MATCH ---------------- */

    const productMatch = {};
    if (!applyProductIdFilter(req.query, productMatch, res)) return;

    if (role === "seller") {
      productMatch.sellerId = new mongoose.Types.ObjectId(id);
    }

    if (search) {
      productMatch.name = { $regex: search, $options: "i" };
    }
    if (category)
      productMatch.categoryId = new mongoose.Types.ObjectId(category);

    if (subCategory)
      productMatch.subCategoryId = new mongoose.Types.ObjectId(subCategory);

    if (brand) productMatch.brandId = new mongoose.Types.ObjectId(brand);

    if (isTrending === "true") productMatch.isTrending = true;
    if (isBestSelling === "true") productMatch.isBestSelling = true;
    if (isTopRated === "true") productMatch.isTopRated = true;

    /* ---------------- VARIANT MATCH ---------------- */

    const variantMatch = {};

    // ðŸ‘¤ CUSTOMER
    if (!isPrivileged) {
      // variantMatch.isActive = true;
      // variantMatch.stock = { $gt: 0 };
      // variantMatch.status = "approved";
    }
    if (req.user?.role === "seller") {
      variantMatch.sellerId = new mongoose.Types.ObjectId(req.user.id);
    }
    if (color) variantMatch["attributes.color"] = color.toLowerCase();

    if (size) variantMatch["attributes.size"] = size.toLowerCase();

    if (minPrice || maxPrice) {
      variantMatch["pricing.sellingPrice"] = {};
      if (minPrice)
        variantMatch["pricing.sellingPrice"].$gte = Number(minPrice);
      if (maxPrice)
        variantMatch["pricing.sellingPrice"].$lte = Number(maxPrice);
    }

    /* ---------------- PIPELINE ---------------- */

    const pipeline = [
      { $match: productMatch },

      /* ---------- VARIANTS LOOKUP ---------- */

      {
        $lookup: {
          from: "productvariants",
          let: { productId: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ["$productId", "$$productId"] },
                ...variantMatch,
              },
            },
            {
              $project: {
                sellingPrice: "$pricing.sellingPrice",
                color: "$attributes.color",
                mrp: "$pricing.mrp",
                stock: 1,
                sku: 1,
              },
            },
          ],
          as: "variants",
        },
      },

      /* ---------- CUSTOMER â†’ REMOVE EMPTY PRODUCTS ---------- */

      // ...(!isPrivileged
      //   ? [{ $match: { variants: { $ne: [] } } }]
      //   : []),

      /* ---------- CATEGORY LOOKUP ---------- */

      {
        $lookup: {
          from: "categories",
          localField: "categoryId",
          foreignField: "_id",
          as: "category",
        },
      },
      {
        $unwind: {
          path: "$category",
          preserveNullAndEmptyArrays: true,
        },
      },
      // subcategory
      {
        $lookup: {
          from: "subcategories",
          localField: "subCategoryId",
          foreignField: "_id",
          as: "subCategory",
        },
      },
      {
        $unwind: {
          path: "$subCategory",
          preserveNullAndEmptyArrays: true,
        },
      },

      /* ---------- BRAND LOOKUP ---------- */

      {
        $lookup: {
          from: "brands",
          localField: "brandId",
          foreignField: "_id",
          as: "brand",
        },
      },
      {
        $unwind: {
          path: "$brand",
          preserveNullAndEmptyArrays: true,
        },
      },

      /* ---------- CALCULATED FIELDS ---------- */

      {
        $addFields: {
          startingPrice: { $min: "$variants.sellingPrice" },
          mrp: { $max: "$variants.mrp" },
          colors: { $setUnion: [[], "$variants.color"] },
          totalVariants: { $size: "$variants" },
          totalStock: { $sum: "$variants.stock" },
          hasVariants: { $gt: [{ $size: "$variants" }, 0] },
        },
      },

      /* ---------- RESPONSE SHAPE ---------- */

      {
        $project: {
          name: 1,
          slug: 1,
          productImage: 1,
          categoryId: 1,
          subCategoryId: 1,
          description: 1,
          hsnCode: 1,
          gender: 1,
          status: 1,
          isActive: 1,
          isdeliveryFree: 1,
          category: "$category.name",
          taxPercent: "$category.taxPercent",
          brand: "$brand.name",
          sizeType: "$subCategory.sizeType",
          specifications: 1,
          rating: 1,
          totalRatings: 1,
          isNewArrival: 1,
          isTrending: 1,
          isBestSelling: 1,
          isTopRated: 1,
          returnPolicyDays: 1,

          mrp: 1,
          startingPrice: 1,
          colors: 1,
          totalVariants: 1,
          totalStock: 1,
          lowStockThreshold: 1,
          sku: { $ifNull: [{ $arrayElemAt: ["$variants.sku", 0] }, "$hsnCode"] },
          hasVariants: 1,
        },
      },
    ];

    /* ---------------- SORT ---------------- */

    if (sort === "price_low") pipeline.push({ $sort: { startingPrice: 1 } });

    if (sort === "price_high") pipeline.push({ $sort: { startingPrice: -1 } });

    /* ---------------- PAGINATION ---------------- */

    pipeline.push({
      $facet: {
        data: [{ $skip: skip }, { $limit: pageSize }],
        totalCount: [{ $count: "count" }],
      },
    });

    const result = await Product.aggregate(pipeline);

    const products = result[0].data;
    const totalCount = result[0].totalCount[0]?.count || 0;

    return res.json({
      success: true,
      count: totalCount,
      totalProducts: totalCount,
      currentPage: pageNumber,
      totalPages: Math.ceil(totalCount / pageSize),
      limit: pageSize,
      products,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch products",
    });
  }
};

export const getProductsForWeb = async (req, res) => {
  try {
    console.log("🔥 getProducts called");
    const {
      search,
      category,
      subCategory,
      brand,
      gender,
      color,
      size,
      minPrice,
      maxPrice,
      sort,
      page = 1,
      limit = 10,
      isTrending,
      isBestSelling,
      isTopRated,
      isNewArrival,
    } = req.query;
    const skipKeys = [
      "id",
      "_id",
      "productId",
      "search",
      "category",
      "subCategory",
      "brand",
      "gender",
      "color",
      "size",
      "minPrice",
      "maxPrice",
      "sort",
      "page",
      "limit",
      "isTrending",
      "isBestSelling",
      "isTopRated",
      "isNewArrival",
    ];

    const pageNumber = Math.max(1, Math.floor(Number(page)) || 1);
    const pageSizeRaw = Math.floor(Number(limit));
    const pageSize = pageSizeRaw > 0 ? Math.min(pageSizeRaw, 50) : 10;
    const skip = (pageNumber - 1) * pageSize;

    const toObjectIds = (value) => {
      if (!value) return [];
      const arr = Array.isArray(value) ? value : [value];
      return arr
        .filter((id) => mongoose.isValidObjectId(id))
        .map((id) => new mongoose.Types.ObjectId(id));
    };

    const productMatch = { isActive: true };
    if (!applyProductIdFilter(req.query, productMatch, res)) return;
    Object.entries(req.query).forEach(([key, value]) => {
      if (skipKeys.includes(key)) return;
      if (!value) return;

      const values = Array.isArray(value) ? value : value.split(",");

      // ðŸ”¥ specifications ke andar search karo
      productMatch[`specifications.${key}`] = {
        $in: values,
      };
    });

    if (search) {
      productMatch.name = { $regex: search, $options: "i" };
    }

    if (category) {
      if (mongoose.isValidObjectId(category)) {
        productMatch.categoryId = new mongoose.Types.ObjectId(category);
      } else {
        const cat = await Category.findOne({ slug: category });
        if (cat) {
          productMatch.categoryId = cat._id;
        } else {
          return res.json({
            success: true,
            count: 0,
            totalProducts: 0,
            currentPage: pageNumber,
            totalPages: 0,
            limit: pageSize,
            products: [],
          });
        }
      }
    }

    if (subCategory) {
      if (mongoose.isValidObjectId(subCategory)) {
        productMatch.subCategoryId = new mongoose.Types.ObjectId(subCategory);
      } else {
        const subCat = await SubCategory.findOne({ slug: subCategory });
        if (subCat) {
          productMatch.subCategoryId = subCat._id;
        } else {
          return res.json({
            success: true,
            count: 0,
            totalProducts: 0,
            currentPage: pageNumber,
            totalPages: 0,
            limit: pageSize,
            products: [],
          });
        }
      }
    }
    if (brand) {
      const brands = toObjectIds(brand);
      if (brands.length > 0) {
        productMatch.brandId = { $in: brands };
      }
    }
    if (gender) {
      const genders = Array.isArray(gender) ? gender : gender.split(",");
      productMatch.gender = { $in: genders };
    }

    if (color) {
      const colors = Array.isArray(color) ? color : [color];
      productMatch.colorValue = {
        $in: colors.map((c) => c.toLowerCase()),
      };
    }

    if (size) {
      const sizes = Array.isArray(size) ? size : [size];
      productMatch.sizeValue = {
        $in: sizes.map(Number),
      };
    }

    if (isTrending === "true") productMatch.isTrending = true;
    if (isBestSelling === "true") productMatch.isBestSelling = true;
    if (isTopRated === "true") productMatch.isTopRated = true;
    if (isNewArrival) productMatch.isNewArrival = true;

    const variantMatch = {
      isActive: true,
      stock: { $gt: 0 },
      status: "approved",
    };

    const pipeline = [
      { $match: productMatch },

      {
        $lookup: {
          from: "productvariants",
          let: { productId: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ["$productId", "$$productId"] },
                ...variantMatch,
              },
            },
            {
              $project: {
                sellingPrice: "$pricing.sellingPrice",
                mrp: "$pricing.mrp",
                color: "$attributes.color",
              },
            },
          ],
          as: "variants",
        },
      },

      { $match: { variants: { $ne: [] } } },

      {
        $lookup: {
          from: "categories",
          localField: "categoryId",
          foreignField: "_id",
          as: "category",
        },
      },
      { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },

      {
        $lookup: {
          from: "subcategories",
          localField: "subCategoryId",
          foreignField: "_id",
          as: "subCategory",
        },
      },
      { $unwind: { path: "$subCategory", preserveNullAndEmptyArrays: true } },

      /* ---------- BRAND ---------- */
      {
        $lookup: {
          from: "brands",
          localField: "brandId",
          foreignField: "_id",
          as: "brand",
        },
      },
      { $unwind: { path: "$brand", preserveNullAndEmptyArrays: true } },

      /* ---------- CALCULATED ---------- */
      {
        $addFields: {
          startingPrice: { $min: "$variants.sellingPrice" },
          mrp: { $max: "$variants.mrp" },
          colors: { $setUnion: [[], "$variants.color"] },
          totalVariants: { $size: "$variants" },
        },
      },

      /* ---------- RESPONSE ---------- */
      {
        $project: {
          name: 1,
          productImage: 1,
          categoryId: 1,
          subCategoryId: 1,
          description: 1,
          gender: 1,
          category: "$category.name",
          brand: "$brand.name",
          sizeType: "$subCategory.sizeType",
          rating: 1,
          totalRatings: 1,
          isTrending: 1,
          isBestSelling: 1,
          isTopRated: 1,
          mrp: 1,
          startingPrice: 1,
          sizeValue: 1,
          colorValue: 1,
          totalVariants: 1,
          createdAt: 1,
        },
      },
    ];

    /* ---------------- SORT ---------------- */

    if (sort === "new") {
      pipeline.push({ $sort: { createdAt: -1, _id: -1 } });
    } else if (sort === "price_asc" || sort === "price_low") {
      pipeline.push({ $sort: { startingPrice: 1, _id: 1 } });
    } else if (sort === "price_desc" || sort === "price_high") {
      pipeline.push({ $sort: { startingPrice: -1, _id: 1 } });
    }

    /* ---------------- PAGINATION ---------------- */

    pipeline.push({
      $facet: {
        data: [{ $skip: skip }, { $limit: pageSize }],
        totalCount: [{ $count: "count" }],
      },
    });

    const result = await Product.aggregate(pipeline);

    const products = result[0].data;
    const totalCount = result[0].totalCount[0]?.count || 0;

    return res.json({
      success: true,
      count: totalCount,
      totalProducts: totalCount,
      currentPage: pageNumber,
      totalPages: Math.ceil(totalCount / pageSize),
      limit: pageSize,
      products,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch products",
    });
  }
};

export const getQcProducts = async (req, res) => {
  try {
    const {
      search,
      category,
      brand,
      sellerId,
      sort = "latest", // latest | oldest
      page = 1,
      limit = 10,
    } = req.query;

    const pageNumber = Number(page);
    const pageSize = Number(limit);
    const skip = (pageNumber - 1) * pageSize;

    /* ---------------- MATCH FILTER ---------------- */

    const match = {
      isActive: true,
      isNewVariantAdd: true,
    };

    // ðŸ” Search by product name
    if (search) {
      match.name = { $regex: search, $options: "i" };
    }

    // ðŸ“‚ Category filter
    if (category) {
      match.categoryId = new mongoose.Types.ObjectId(category);
    }

    // ðŸ· Brand filter
    if (brand) {
      match.brandId = new mongoose.Types.ObjectId(brand);
    }

    // ðŸ‘¤ Seller filter
    if (sellerId) {
      match.sellerId = new mongoose.Types.ObjectId(sellerId);
    }

    /* ---------------- SORT ---------------- */

    let sortOption = { createdAt: -1 }; // latest default

    if (sort === "oldest") {
      sortOption = { createdAt: 1 };
    }

    /* ---------------- QUERY ---------------- */

    const products = await Product.find(match)
      .select(
        "name productImage categoryId brandId sellerId isNewVariantAdd createdAt specifications keywords",
      )
      .populate("categoryId", "name")
      .populate("brandId", "name")
      .populate("sellerId", "shopName")
      .sort(sortOption)
      .skip(skip)
      .limit(pageSize)
      .lean();

    /* ---------------- COUNT ---------------- */

    const totalCount = await Product.countDocuments(match);

    return res.json({
      success: true,
      count: totalCount,
      currentPage: pageNumber,
      totalPages: Math.ceil(totalCount / pageSize),
      products,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch QC products",
      error: error.message,
    });
  }
};




/* =========================
   GET PRODUCT BY ID
   GET /api/product/:id
========================= */

export const getProductById = async (req, res) => {
  try {
    const identifier =
      extractProductId(req.params) || extractProductId(req.query);

    console.log("GET PRODUCT BY ID CALLED:", identifier);

    // 1. ID validation
    if (!identifier) {
      return res.status(400).json({
        success: false,
        message: "Product ID is required",
      });
    }

    if (!mongoose.isValidObjectId(identifier)) {
      return res.status(400).json({
        success: false,
        message: "Invalid product ID",
      });
    }

    // 2. Fetch ONLY the requested product
    const product = await Product.findOne({
      _id: new mongoose.Types.ObjectId(identifier),
      isActive: true,
    })
      .populate("brandId", "name slug logo")
      .populate("categoryId", "name slug")
      .populate("subCategoryId", "name slug")
      .lean();

    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    // 3. Fetch variants of ONLY this product
    const variants = await ProductVariant.find({
      productId: product._id,
      isActive: true,
      status: "approved",
      stock: { $gt: 0 },
    })
      .select("-pricing.costPrice")
      .sort({ "pricing.sellingPrice": 1, size: 1 })
      .lean();

    // 4. Available sizes
    const fallbackSizes = ["30", "32", "34", "36", "38"];

    const availableSizes = [
      ...new Set(
        variants.map((v) => String(v.size || "")).filter(Boolean)
      ),
    ];

    const availableSizeList = availableSizes.length
      ? availableSizes
      : fallbackSizes;

    // 5. Available colors
    const colorMap = new Map();

    for (const v of variants) {
      const color = String(v.color || "").trim().toLowerCase();

      if (!color) continue;

      if (!colorMap.has(color)) {
        colorMap.set(color, {
          name: color,
          label: color.replace(/\b\w/g, (c) => c.toUpperCase()),
          images: [],
        });
      }

      const entry = colorMap.get(color);

      const imgs = Array.isArray(v.variantImages)
        ? v.variantImages.filter(Boolean)
        : [];

      for (const img of imgs) {
        if (!entry.images.includes(img)) {
          entry.images.push(img);
        }
      }
    }

    const availableColors = Array.from(colorMap.values()).map((c) => ({
      ...c,
      images: c.images.length
        ? c.images
        : (product.productImage || []),
    }));

    // 6. Product images + variant images
    const allVariantImages = variants
      .flatMap((v) =>
        Array.isArray(v.variantImages) ? v.variantImages : []
      )
      .filter(Boolean);

    const productImages = Array.isArray(product.productImage)
      ? product.productImage.filter(Boolean)
      : [];

    const galleryImages = [
      ...new Set([...productImages, ...allVariantImages]),
    ];

    // 7. Price calculation
    const sellingPrices = variants
      .map((v) => Number(v?.pricing?.sellingPrice))
      .filter((n) => Number.isFinite(n) && n > 0);

    const mrps = variants
      .map((v) => Number(v?.pricing?.mrp))
      .filter((n) => Number.isFinite(n) && n > 0);

    const sellingPrice = sellingPrices.length
      ? Math.min(...sellingPrices)
      : 0;

    const mrp = mrps.length
      ? Math.max(...mrps)
      : sellingPrice;

    const discountPercentage =
      mrp > sellingPrice && mrp > 0
        ? Math.round(((mrp - sellingPrice) / mrp) * 100)
        : 0;

    // 8. Size guide
    const sizeGuide = {
      title: "Size Guide",
      unit: "inches",
      note: "Measurements may vary by 0.5 inch.",
      columns: ["Size", "Waist", "Hip", "Length"],
      rows: [
        { size: "30", waist: "30", hip: "36", length: "39" },
        { size: "32", waist: "32", hip: "38", length: "40" },
        { size: "34", waist: "34", hip: "40", length: "40" },
        { size: "36", waist: "36", hip: "42", length: "41" },
        { size: "38", waist: "38", hip: "44", length: "41" },
      ].filter((r) => availableSizeList.includes(r.size)),
    };

    // 9. Product specifications
    const spec =
      product.specifications &&
        typeof product.specifications === "object"
        ? product.specifications
        : {};

    const getSpec = (...keys) => {
      for (const k of keys) {
        if (
          spec[k] !== undefined &&
          spec[k] !== null &&
          String(spec[k]).trim() !== ""
        ) {
          return String(spec[k]).trim();
        }

        const lower = k.toLowerCase();

        for (const [sk, sv] of Object.entries(spec)) {
          if (
            String(sk).toLowerCase() === lower &&
            sv !== undefined &&
            sv !== null &&
            String(sv).trim() !== ""
          ) {
            return String(sv).trim();
          }
        }
      }

      return "";
    };

    const productInformation = {
      description: product.description || "",
      trend: product.trend || getSpec("Trend"),
      collectionName:
        product.collectionName ||
        getSpec("Collection Name", "Collection"),
      print: product.print || getSpec("Print"),
      fit: product.fit || getSpec("Fit"),
      fabric: product.fabric || getSpec("Fabric", "Material"),
      occasion: product.occasion || getSpec("Occasion"),
      pattern: product.pattern || getSpec("Pattern"),
      packageWeight:
        product.packageWeight || getSpec("Package Weight", "Weight"),
      careInstruction:
        product.careInstruction ||
        getSpec("Care Instruction", "Care Instructions", "Care"),
      moreInfo:
        product.moreInfo ||
        getSpec("More Info", "More Information"),
    };

    // 10. Final response - ONE PRODUCT ONLY
    return res.status(200).json({
      success: true,
      message: "Product details fetched successfully",

      product: {
        ...product,
        brand: product.brandId,
        category: product.categoryId,
        subCategory: product.subCategoryId,
      },

      variants,

      productDetails: {
        _id: product._id,
        name: product.name,
        slug: product.slug,
        description: product.description,

        trend: productInformation.trend,
        collectionName: productInformation.collectionName,
        print: productInformation.print,
        fit: productInformation.fit,
        fabric: productInformation.fabric,
        occasion: productInformation.occasion,
        pattern: productInformation.pattern,
        packageWeight: productInformation.packageWeight,
        careInstruction: productInformation.careInstruction,
        moreInfo: productInformation.moreInfo,

        productInformation,

        productImages: galleryImages,
        images: galleryImages,
        mainImage: galleryImages[0] || null,
        thumbnail: galleryImages[0] || null,
        galleryImages,

        brand: product.brandId,
        category: product.categoryId,
        subCategory: product.subCategoryId,

        sellingPrice,
        mrp,
        discountPercentage,

        availableColors,
        availableSizes: availableSizeList,
        sizeGuide,

        quantity: {
          min: 1,
          max: Math.max(
            1,
            ...variants.map((v) => Number(v.stock) || 0)
          ),
          default: 1,
        },

        addToCart: {
          endpoint: "/api/cart/add",
          method: "POST",
          requiredFields: [
            "productId",
            "variantId",
            "quantity",
          ],
        },

        variants,
      },
    });

  } catch (error) {
    console.error("GET PRODUCT BY ID ERROR:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch product details",
      error: error.message,
    });
  }
};


/* =========================
   UPDATE PRODUCT
   PUT /api/admin/products/:id 
========================= */
export const updateProduct = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);

    if (!product) {
      return res
        .status(404)
        .json({ success: false, message: "Product not found" });
    }

    if (product.sellerId.toString() !== req.user.id.toString()) {
      return res.status(403).json({ success: false, message: "Not allowed" });
    }

    const updates = {};

    const editableFields = [
      "name",
      "description",
      "specifications",
      "returnPolicyDays",
      "keywords",
      "trend",
      "collectionName",
      "print",
      "fit",
      "fabric",
      "occasion",
      "pattern",
      "packageWeight",
      "careInstruction",
      "moreInfo",
    ];

    editableFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    });

    if (req.body.keywords !== undefined) {
      if (typeof req.body.keywords === "string") {
        updates.keywords = req.body.keywords
          .split(",")
          .map((k) => k.trim())
          .filter((k) => k.length > 0);
      }
    }

    /* ------------ IMAGE ------------ */

    if (req.files?.length) {
      updates.productImage = req.files.map(
        (file) => `/uploads/${file.filename}`,
      );
    }

    /* ------------ SLUG ------------ */

    if (updates.name && updates.name !== product.name) {
      updates.slug = await generateProductSlug(updates.name, product._id);
    }

    if (req.body.specifications !== undefined) {
      let specs = req.body.specifications;
      // console.log(typeof specs)

      if (typeof specs === "string") {
        try {
          specs = JSON.parse(specs);
        } catch {
          return res.status(400).json({
            success: false,
            message: "Invalid JSON format in specifications",
          });
        }
      }

      updates.specifications = specs;
    }

    /* ------------ STATUS LOGIC ------------ */

    if (req.body.status === "draft") {
      updates.status = "draft";
    } else {
      updates.status = "pending";
    }

    const updatedProduct = await Product.findByIdAndUpdate(
      product._id,
      updates,
      { new: true, runValidators: true },
    );

    return res.json({
      success: true,
      message:
        updates.status === "draft" ? "Saved as draft" : "Product sent for QC",
      product: updatedProduct,
    });
  } catch (err) {
    console.error(err);
    res
      .status(500)
      .json({ success: false, message: err.message || "Update failed" });
  }
};

export const deleteProduct = async (req, res) => {
  try {
    const product = await Product.findByIdAndUpdate(
      req.params.id,
      { isActive: false },
      { new: true },
    );

    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Product deleted successfully",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to delete product",
    });
  }
};

export const getFilters = async (req, res) => {
  try {
    const { categoryId } = req.query;

    // ðŸ”¹ ALL PRODUCTS PAGE
    if (!categoryId) {
      return res.json({
        success: true,
        filters: {
          allowed: [
            "price",
            "brand",
            "color",
            "size",
            "discount",
            "availability",
            "rating",
          ],
          attributes: {},
        },
      });
    }

    // ðŸ”¹ CATEGORY PAGE
    const category = await Category.findById(categoryId).select(
      "allowedFilters attributeFilters",
    );

    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Category not found",
      });
    }

    return res.json({
      success: true,
      filters: {
        allowed: category.allowedFilters,
        attributes: category.attributeFilters,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to fetch filters",
    });
  }
};

export const adminUpdateProduct = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);

    if (!product) {
      return res
        .status(404)
        .json({ success: false, message: "Product not found" });
    }

    const allowedFields = [
      "status",
      "isActive",
      "isTrending",
      "isBestSelling",
      "isTopRated",
      "returnPolicyDays",
    ];

    const updates = {};

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    });

    const updatedProduct = await Product.findByIdAndUpdate(
      product._id,
      updates,
      { new: true },
    );

    return res.json({
      success: true,
      message: "Product updated by admin",
      product: updatedProduct,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Admin update failed" });
  }
};

/* =========================
   FEATURED PRODUCTS API
   GET /api/product/featured?type=trending&limit=8
========================= */

export const getFeaturedProducts = async (req, res) => {
  try {
    const { type = "trending", limit = 8 } = req.query;

    const featuredFields = {
      trending: "isTrending",
      bestSelling: "isBestSelling",
      topRated: "isTopRated",
      newArrival: "isNewArrival",
    };

    const selectedField = featuredFields[type];

    if (!selectedField) {
      return res.status(400).json({
        success: false,
        message: "Invalid type. Use trending, bestSelling, topRated or newArrival",
      });
    }

    const pageLimit = Math.min(Math.max(Number(limit) || 8, 1), 30);

    const products = await Product.aggregate([
      {
        $match: {
          isActive: true,
          [selectedField]: true,
        },
      },
      {
        $lookup: {
          from: "productvariants",
          let: { productId: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $eq: ["$productId", "$$productId"],
                },
                isActive: true,
                status: "approved",
                stock: { $gt: 0 },
              },
            },
            {
              $project: {
                sellingPrice: "$pricing.sellingPrice",
                mrp: "$pricing.mrp",
                color: 1,
                size: 1,
              },
            },
          ],
          as: "variants",
        },
      },
      {
        $match: {
          variants: { $ne: [] },
        },
      },
      {
        $addFields: {
          startingPrice: {
            $min: "$variants.sellingPrice",
          },
          mrp: {
            $max: "$variants.mrp",
          },
          colors: {
            $setUnion: [
              {
                $filter: {
                  input: "$variants.color",
                  as: "color",
                  cond: {
                    $and: [
                      { $ne: ["$$color", null] },
                      { $ne: ["$$color", ""] },
                    ],
                  },
                },
              },
              [],
            ],
          },
          totalVariants: {
            $size: "$variants",
          },
        },
      },
      {
        $project: {
          name: 1,
          productImage: 1,
          description: 1,
          categoryId: 1,
          subCategoryId: 1,
          gender: 1,
          isTrending: 1,
          isBestSelling: 1,
          isTopRated: 1,
          isNewArrival: 1,
          startingPrice: 1,
          mrp: 1,
          colors: 1,
          totalVariants: 1,
        },
      },
      {
        $limit: pageLimit,
      },
    ]);

    return res.status(200).json({
      success: true,
      type,
      count: products.length,
      products,
    });

  } catch (error) {
    console.error("FEATURED PRODUCTS ERROR:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch featured products",
    });
  }
};


/* =========================
   RELATED PRODUCTS API
   GET /api/product/related/:id
========================= */

export const getRelatedProducts = async (req, res) => {
  try {
    const { id } = req.params;

    const limit = Math.min(
      Math.max(Number(req.query.limit) || 8, 1),
      30
    );

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid product ID",
      });
    }

    const currentProduct = await Product.findOne({
      _id: id,
      isActive: true,
    }).select("categoryId subCategoryId");

    if (!currentProduct) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    const relatedProducts = await Product.aggregate([
      {
        $match: {
          _id: { $ne: currentProduct._id },
          isActive: true,
          $or: [
            { subCategoryId: currentProduct.subCategoryId },
            { categoryId: currentProduct.categoryId },
          ],
        },
      },
      {
        $lookup: {
          from: "productvariants",
          let: { productId: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $eq: ["$productId", "$$productId"],
                },
                isActive: true,
                status: "approved",
                stock: { $gt: 0 },
              },
            },
            {
              $project: {
                sellingPrice: "$pricing.sellingPrice",
                mrp: "$pricing.mrp",
                color: 1,
                size: 1,
              },
            },
          ],
          as: "variants",
        },
      },
      {
        $match: {
          "variants.0": { $exists: true },
        },
      },
      {
        $addFields: {
          startingPrice: {
            $min: "$variants.sellingPrice",
          },
          mrp: {
            $max: "$variants.mrp",
          },
          colors: {
            $setUnion: [
              {
                $map: {
                  input: "$variants",
                  as: "variant",
                  in: "$$variant.color",
                },
              },
              [],
            ],
          },
          totalVariants: {
            $size: "$variants",
          },
        },
      },
      {
        $project: {
          name: 1,
          productImage: 1,
          description: 1,
          categoryId: 1,
          subCategoryId: 1,
          gender: 1,
          startingPrice: 1,
          mrp: 1,
          colors: 1,
          totalVariants: 1,
          variants: 1,
        },
      },
      {
        $limit: limit,
      },
    ]);

    return res.status(200).json({
      success: true,
      count: relatedProducts.length,
      products: relatedProducts,
    });

  } catch (error) {
    console.error("RELATED PRODUCTS ERROR:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch related products",
    });
  }
};




