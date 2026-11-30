import mongoose from "mongoose";
import Product from "../models/product.model.js";
import Category from "../models/category.model.js";
import SubCategory from "../models/subcategory.modal.js";
import Brand from "../models/brand.modal.js";

const escapeRegex = (value = "") => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const toArray = (value) => {
  if (value === undefined || value === null || value === "") return [];
  if (Array.isArray(value)) return value.flatMap((v) => String(v).split(",")).map((v) => v.trim()).filter(Boolean);
  return String(value).split(",").map((v) => v.trim()).filter(Boolean);
};

const toPositiveInt = (value, fallback) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.floor(n);
};

const toNumberOrNull = (value) => {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : NaN;
};

const parseSort = (sort) => {
  switch (String(sort || "recommended").toLowerCase()) {
    case "new":
    case "new_arrivals":
    case "new-arrivals":
    case "newest":
      return { createdAt: -1, _id: -1 };
    case "price_low":
    case "price-low-to-high":
    case "low_to_high":
    case "low-high":
    case "price_asc":
      return { sellingPrice: 1, _id: 1 };
    case "price_high":
    case "price-high-to-low":
    case "high_to_low":
    case "high-low":
    case "price_desc":
      return { sellingPrice: -1, _id: 1 };
    case "discount":
    case "discount_high":
    case "discount-high":
      return { discountPercentage: -1, sellingPrice: 1, _id: 1 };
    case "recommended":
    default:
      return { isBestSelling: -1, isTrending: -1, isTopRated: -1, rating: -1, saleCount: -1, createdAt: -1, _id: -1 };
  }
};

const resolveBrandIds = async (brandInput) => {
  const values = toArray(brandInput);
  if (!values.length) return [];

  const objectIds = [];
  const names = [];
  for (const v of values) {
    if (mongoose.isValidObjectId(v)) objectIds.push(new mongoose.Types.ObjectId(v));
    else names.push(v);
  }

  const or = [];
  if (objectIds.length) or.push({ _id: { $in: objectIds } });
  if (names.length) {
    or.push({ slug: { $in: names.map((n) => n.toLowerCase()) } });
    or.push({ name: { $in: names.map((n) => new RegExp(`^${escapeRegex(n)}$`, "i")) } });
  }

  if (!or.length) return [];
  const brands = await Brand.find({ $or: or }).select("_id").lean();
  return brands.map((b) => b._id);
};

const resolveCategoryIds = async (categoryInput) => {
  const values = toArray(categoryInput);
  if (!values.length) return { categoryIds: [], subCategoryIds: [] };

  const objectIds = [];
  const names = [];
  for (const v of values) {
    if (mongoose.isValidObjectId(v)) objectIds.push(new mongoose.Types.ObjectId(v));
    else names.push(v);
  }

  const regexes = names.map((n) => new RegExp(`^${escapeRegex(n)}$`, "i"));
  const slugs = names.map((n) => n.toLowerCase());

  const [cats, subs] = await Promise.all([
    Category.find({
      $or: [
        ...(objectIds.length ? [{ _id: { $in: objectIds } }] : []),
        ...(slugs.length ? [{ slug: { $in: slugs } }] : []),
        ...(regexes.length ? [{ name: { $in: regexes } }] : []),
      ],
    }).select("_id").lean(),
    SubCategory.find({
      $or: [
        ...(objectIds.length ? [{ _id: { $in: objectIds } }] : []),
        ...(slugs.length ? [{ slug: { $in: slugs } }] : []),
        ...(regexes.length ? [{ name: { $in: regexes } }] : []),
      ],
    }).select("_id").lean(),
  ]);

  return {
    categoryIds: cats.map((c) => c._id),
    subCategoryIds: subs.map((s) => s._id),
  };
};

export const getMensJeansProducts = async (req, res) => {
  try {
    const {
      brand,
      minPrice,
      maxPrice,
      color,
      size,
      category,
      sort = "recommended",
      page = 1,
      limit = 12,
    } = req.query;

    const min = toNumberOrNull(minPrice);
    const max = toNumberOrNull(maxPrice);
    if (Number.isNaN(min) || Number.isNaN(max)) {
      return res.status(400).json({ success: false, message: "minPrice and maxPrice must be valid numbers" });
    }
    if (min !== null && min < 0) {
      return res.status(400).json({ success: false, message: "minPrice cannot be negative" });
    }
    if (max !== null && max < 0) {
      return res.status(400).json({ success: false, message: "maxPrice cannot be negative" });
    }
    if (min !== null && max !== null && min > max) {
      return res.status(400).json({ success: false, message: "minPrice cannot be greater than maxPrice" });
    }

    const pageNumber = toPositiveInt(page, 1);
    const pageSize = Math.min(toPositiveInt(limit, 12), 50);
    const skip = (pageNumber - 1) * pageSize;

    const [brandIds, categoryFilter, jeansSubcats] = await Promise.all([
      resolveBrandIds(brand),
      resolveCategoryIds(category),
      SubCategory.find({
        isActive: true,
        $or: [{ name: { $regex: "jean", $options: "i" } }, { slug: { $regex: "jean", $options: "i" } }],
      }).select("_id categoryId name slug").lean(),
    ]);

    if (toArray(brand).length && !brandIds.length) {
      return res.status(200).json({
        success: true,
        message: "Men's jeans products fetched successfully",
        totalProducts: 0,
        totalPages: 0,
        currentPage: pageNumber,
        limit: pageSize,
        count: 0,
        products: [],
        appliedFilters: { brand: toArray(brand), minPrice: min, maxPrice: max, color: toArray(color), size: toArray(size), category: toArray(category), sort },
      });
    }

    const jeansSubCategoryIds = jeansSubcats.map((s) => s._id);

    const productMatch = {
      isActive: true,
      gender: { $in: ["Men", "Unisex"] },
    };

    const jeansOr = [];
    if (jeansSubCategoryIds.length) jeansOr.push({ subCategoryId: { $in: jeansSubCategoryIds } });
    jeansOr.push({ name: { $regex: "jean", $options: "i" } });
    jeansOr.push({ "specifications.Type": { $regex: "jean", $options: "i" } });
    jeansOr.push({ "specifications.category": { $regex: "jean", $options: "i" } });
    productMatch.$and = [{ $or: jeansOr }];

    if (brandIds.length) {
      productMatch.brandId = { $in: brandIds };
    }

    if (categoryFilter.categoryIds.length || categoryFilter.subCategoryIds.length) {
      const catOr = [];
      if (categoryFilter.categoryIds.length) catOr.push({ categoryId: { $in: categoryFilter.categoryIds } });
      if (categoryFilter.subCategoryIds.length) catOr.push({ subCategoryId: { $in: categoryFilter.subCategoryIds } });
      productMatch.$and.push({ $or: catOr });
    } else if (toArray(category).length) {
      return res.status(200).json({
        success: true,
        message: "Men's jeans products fetched successfully",
        totalProducts: 0,
        totalPages: 0,
        currentPage: pageNumber,
        limit: pageSize,
        count: 0,
        products: [],
        appliedFilters: { brand: toArray(brand), minPrice: min, maxPrice: max, color: toArray(color), size: toArray(size), category: toArray(category), sort },
      });
    }

    const requestedSizes = toArray(size);
    const requestedColors = toArray(color).map((c) => c.toLowerCase());

    const variantMatch = {
      isActive: true,
      status: "approved",
      stock: { $gt: 0 },
    };
    if (requestedSizes.length) variantMatch.size = { $in: requestedSizes };
    if (requestedColors.length) variantMatch.color = { $in: requestedColors.map((c) => c.toLowerCase()) };

    const pipeline = [
      { $match: productMatch },
      {
        $lookup: {
          from: "brands",
          localField: "brandId",
          foreignField: "_id",
          as: "brand",
        },
      },
      { $unwind: { path: "$brand", preserveNullAndEmptyArrays: true } },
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
                _id: 0,
                size: 1,
                color: 1,
                mrp: "$pricing.mrp",
                sellingPrice: "$pricing.sellingPrice",
                stock: 1,
              },
            },
          ],
          as: "variants",
        },
      },
      { $match: { "variants.0": { $exists: true } } },
      {
        $addFields: {
          sellingPrice: { $min: "$variants.sellingPrice" },
          originalPrice: { $max: "$variants.mrp" },
          availableSizes: {
            $setUnion: [
              [],
              {
                $map: {
                  input: "$variants",
                  as: "v",
                  in: "$$v.size",
                },
              },
            ],
          },
          availableColors: {
            $setUnion: [
              [],
              {
                $map: {
                  input: "$variants",
                  as: "v",
                  in: "$$v.color",
                },
              },
            ],
          },
        },
      },
      {
        $addFields: {
          discountPercentage: {
            $cond: [
              { $gt: ["$originalPrice", 0] },
              {
                $round: [
                  {
                    $multiply: [
                      { $divide: [{ $subtract: ["$originalPrice", "$sellingPrice"] }, "$originalPrice"] },
                      100,
                    ],
                  },
                  0,
                ],
              },
              0,
            ],
          },
        },
      },
    ];

    const priceMatch = {};
    if (min !== null || max !== null) {
      priceMatch.sellingPrice = {};
      if (min !== null) priceMatch.sellingPrice.$gte = min;
      if (max !== null) priceMatch.sellingPrice.$lte = max;
    }
    if (Object.keys(priceMatch).length) pipeline.push({ $match: priceMatch });

    pipeline.push({ $sort: parseSort(sort) });
    pipeline.push({
      $facet: {
        metadata: [{ $count: "totalProducts" }],
        data: [
          { $skip: skip },
          { $limit: pageSize },
          {
            $project: {
              _id: 1,
              productName: "$name",
              name: "$name",
              slug: 1,
              productImages: { $ifNull: ["$productImage", []] },
              images: { $ifNull: ["$productImage", []] },
              brand: { _id: "$brand._id", name: "$brand.name", slug: "$brand.slug" },
              brandName: "$brand.name",
              originalPrice: { $ifNull: ["$originalPrice", 0] },
              mrp: { $ifNull: ["$originalPrice", 0] },
              sellingPrice: { $ifNull: ["$sellingPrice", 0] },
              price: { $ifNull: ["$sellingPrice", 0] },
              discountPercentage: {
                $cond: [{ $lt: ["$discountPercentage", 0] }, 0, { $ifNull: ["$discountPercentage", 0] }],
              },
              availableSizes: { $ifNull: ["$availableSizes", []] },
              sizes: { $ifNull: ["$availableSizes", []] },
              availableColors: { $ifNull: ["$availableColors", []] },
              colors: { $ifNull: ["$availableColors", []] },
              category: {
                _id: "$category._id",
                name: "$category.name",
                slug: "$category.slug",
              },
              subCategory: {
                _id: "$subCategory._id",
                name: "$subCategory.name",
                slug: "$subCategory.slug",
              },
              productCategory: "$category.name",
              gender: 1,
              rating: { $ifNull: ["$rating", 0] },
              totalRatings: { $ifNull: ["$totalRatings", 0] },
              isNewArrival: { $ifNull: ["$isNewArrival", false] },
              createdAt: 1,
            },
          },
        ],
      },
    });

    const [result] = await Product.aggregate(pipeline);
    const totalProducts = result?.metadata?.[0]?.totalProducts || 0;
    const products = result?.data || [];
    const totalPages = totalProducts > 0 ? Math.ceil(totalProducts / pageSize) : 0;

    return res.status(200).json({
      success: true,
      message: "Men's jeans products fetched successfully",
      totalProducts,
      totalPages,
      currentPage: pageNumber,
      limit: pageSize,
      count: products.length,
      hasNextPage: pageNumber < totalPages,
      hasPrevPage: pageNumber > 1,
      sort: String(sort || "recommended"),
      appliedFilters: {
        brand: toArray(brand),
        minPrice: min,
        maxPrice: max,
        color: toArray(color),
        size: toArray(size),
        category: toArray(category),
      },
      products,
    });
  } catch (error) {
    console.error("GET MENS JEANS PRODUCTS ERROR:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch men's jeans products",
    });
  }
};
