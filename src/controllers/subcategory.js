import slugify from "slugify";
import mongoose from "mongoose";
import { deleteLocalFile } from "../config/multer.js";
import SubCategory from "../models/subcategory.modal.js";
import Category from "../models/category.model.js";
import Product from "../models/product.model.js";
import { getCache, setCache, invalidateCachePrefix } from "../utils/cache.js";

const CATALOG_BLUEPRINT = [
  {
    categoryNames: ["Shirt", "Shirts"],
    defaultCategory: {
      name: "Shirt",
      description: "Formal, Casual, Printed, Linen, Checked & Denim Shirts",
      displayOrder: 1,
      showOnHome: true,
    },
    sizeType: "alpha",
    wearType: "topwear",
    subcategories: [
      "Formal Shirts",
      "Casual Shirts",
      "Printed Shirts",
      "Linen Shirts",
      "Checked Shirts",
      "Denim Shirts",
    ],
  },
  {
    categoryNames: ["T-shirt", "T-Shirts", "Tshirt", "Tshirts"],
    defaultCategory: {
      name: "T-shirt",
      description: "Round Neck, Polo, Oversized, Printed, Plain & Premium T-Shirts",
      displayOrder: 2,
      showOnHome: true,
    },
    sizeType: "alpha",
    wearType: "topwear",
    subcategories: [
      "Round Neck T-Shirts",
      "Polo T-Shirts",
      "Oversized T-Shirts",
      "Printed T-Shirts",
      "Plain T-Shirts",
      "Premium T-Shirts",
    ],
  },
  {
    categoryNames: ["Jeans"],
    defaultCategory: {
      name: "Jeans",
      description: "Slim Fit, Regular Fit, Straight Fit, Baggy Fit, Cargo & Stretchable Jeans",
      displayOrder: 3,
      showOnHome: true,
    },
    sizeType: "numeric",
    wearType: "bottomwear",
    subcategories: [
      "Slim Fit Jeans",
      "Regular Fit Jeans",
      "Straight Fit Jeans",
      "Baggy Fit Jeans",
      "Cargo Jeans",
      "Stretchable Jeans",
    ],
  },
  {
    categoryNames: ["Trousers", "Trouser"],
    defaultCategory: {
      name: "Trousers",
      description: "Formal Trousers, Casual Trousers, Chinos, Slim Fit & Cotton Trousers",
      displayOrder: 4,
      showOnHome: true,
    },
    sizeType: "numeric",
    wearType: "bottomwear",
    subcategories: [
      "Formal Trousers",
      "Casual Trousers",
      "Chinos",
      "Slim Fit Trousers",
      "Cotton Trousers",
    ],
  },
  {
    categoryNames: ["Lower & Shorts", "Lowers & Shorts", "Shorts"],
    defaultCategory: {
      name: "Lower & Shorts",
      description: "Track Pants, Joggers, Cargo Lowers, Cotton Shorts & Denim Shorts",
      displayOrder: 5,
      showOnHome: true,
    },
    sizeType: "alpha",
    wearType: "bottomwear",
    subcategories: [
      "Track Pants",
      "Joggers",
      "Cargo Lowers",
      "Cotton Shorts",
      "Denim Shorts",
    ],
  },
  {
    categoryNames: ["Winter Wear", "Winterwear"],
    defaultCategory: {
      name: "Winter Wear",
      description: "Hoodies, Sweatshirts, Casual Jackets, Denim Jackets & Sweaters",
      displayOrder: 6,
      showOnHome: true,
    },
    sizeType: "alpha",
    wearType: "topwear",
    subcategories: [
      "Hoodies",
      "Sweatshirts",
      "Casual Jackets",
      "Denim Jackets",
      "Sweaters",
    ],
  },
];

let hasEnsuredCatalogSubCategories = false;

export async function ensureCatalogSubCategories() {
  const [existingCats, existingSubs] = await Promise.all([
    Category.find().select("_id name displayOrder").lean(),
    SubCategory.find().select("_id categoryId name slug").lean(),
  ]);

  const catByLowerName = new Map(
    existingCats.map((c) => [String(c.name || "").trim().toLowerCase(), c])
  );
  let maxOrder = existingCats.reduce(
    (max, c) => Math.max(max, Number(c.displayOrder) || 0),
    0
  );

  const subSlugSet = new Set(existingSubs.map((s) => String(s.slug || "").toLowerCase()));
  const subKeySet = new Set(
    existingSubs.map((s) => `${String(s.categoryId)}:${String(s.name || "").trim().toLowerCase()}`)
  );

  const subsToInsert = [];

  for (const group of CATALOG_BLUEPRINT) {
    let category = null;
    for (const candidateName of group.categoryNames) {
      category = catByLowerName.get(candidateName.toLowerCase());
      if (category) break;
    }

    if (!category) {
      maxOrder += 1;
      const createdCat = await Category.create({
        name: group.defaultCategory.name,
        description: group.defaultCategory.description,
        displayOrder: maxOrder,
        showOnHome: group.defaultCategory.showOnHome,
        smallimage: "/uploads/category-placeholder.png",
        isActive: true,
      });
      category = createdCat.toObject();
      catByLowerName.set(group.defaultCategory.name.toLowerCase(), category);
    }

    for (let i = 0; i < group.subcategories.length; i++) {
      const subName = group.subcategories[i];
      const subSlug = slugify(subName, { lower: true, strict: true });
      const key = `${String(category._id)}:${subName.toLowerCase()}`;

      if (!subKeySet.has(key) && !subSlugSet.has(subSlug)) {
        subKeySet.add(key);
        subSlugSet.add(subSlug);
        subsToInsert.push({
          categoryId: category._id,
          name: subName,
          slug: subSlug,
          sizeType: group.sizeType,
          wearType: group.wearType,
          gender: ["Men"],
          showOnHome: true,
          displayOrder: i + 1,
          isActive: true,
        });
      }
    }
  }

  if (subsToInsert.length > 0) {
    await SubCategory.insertMany(subsToInsert, { ordered: false }).catch(() => {});
  }
  return subsToInsert.length;
}

export const seedCatalogSubCategories = async (_req, res) => {
  try {
    const createdCount = await ensureCatalogSubCategories();
    hasEnsuredCatalogSubCategories = true;
    const total = await SubCategory.countDocuments();
    return res.status(200).json({
      success: true,
      message: `Catalog subcategories synced (${createdCount} added, ${total} total).`,
      createdCount,
      total,
    });
  } catch (error) {
    console.error("SEED SUBCATEGORIES ERROR:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to seed catalog subcategories",
    });
  }
};

/* =========================
   CREATE CATEGORY
   POST /api/admin/categories
========================= */
export const subcreateCategory = async (req, res) => {
  try {
    const {
      name,
      categoryId,
      sizeType = "alpha",
      variantAttributes,
      displayOrder,
      wearType = "topwear",
      gender,
    } = req.body;
    const trimmedName = String(name || "").trim();

    if (!trimmedName || !categoryId) {
      return res.status(400).json({
        success: false,
        message: "name and categoryId are required",
      });
    }

    let parsedGender = ["Men"];
    if (gender !== undefined && gender !== "") {
      parsedGender = typeof gender === "string" ? JSON.parse(gender) : gender;
    }
    if (!Array.isArray(parsedGender) || parsedGender.length === 0) {
      parsedGender = ["Men"];
    }

    const showOnHome =
      req.body.showOnHome === undefined
        ? true
        : req.body.showOnHome === "true" || req.body.showOnHome === true;

    const escaped = trimmedName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const slug = slugify(trimmedName, { lower: true, strict: true });

    const exists = await SubCategory.findOne({
      $or: [
        { categoryId, name: new RegExp(`^${escaped}$`, "i") },
        { slug },
      ],
    })
      .select("name slug")
      .lean();

    if (exists) {
      return res.status(409).json({
        success: false,
        message: "Subcategory already exists",
      });
    }

    let resolvedOrder = Number(displayOrder);
    if (!Number.isFinite(resolvedOrder) || resolvedOrder <= 0) {
      const lastSub = await SubCategory.findOne({ categoryId })
        .sort({ displayOrder: -1 })
        .select("displayOrder")
        .lean();
      resolvedOrder = (Number(lastSub?.displayOrder) || 0) + 1;
    }

    // 🔹 PARSE ATTRIBUTES
    let attributes = {};
    if (req.body.attributes) {
      attributes =
        typeof req.body.attributes === "string"
          ? JSON.parse(req.body.attributes)
          : req.body.attributes;
    }

    // 🔹 PARSE VARIANT ATTRIBUTES
    let parsedVariantAttributes = [];
    if (variantAttributes) {
      parsedVariantAttributes =
        typeof variantAttributes === "string"
          ? JSON.parse(variantAttributes)
          : variantAttributes;
    }

    // 🔹 IMAGES
    const bannerimage = req.files?.bannerimage?.[0]
      ? `/uploads/${req.files.bannerimage[0].filename}`
      : null;

    const smallimage = req.files?.smallimage?.[0]
      ? `/uploads/${req.files.smallimage[0].filename}`
      : null;

    const subCategory = await SubCategory.create({
      name: trimmedName,
      slug,
      categoryId,
      showOnHome,
      sizeType,
      displayOrder: resolvedOrder,
      attributes,
      variantAttributes: parsedVariantAttributes,
      bannerimage,
      smallimage,
      wearType,
      gender: parsedGender,
    });

    return res.status(201).json({
      success: true,
      subCategory,
    });
  } catch (error) {
    console.log("SUBCATEGORY CREATE ERROR", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to create subcategory",
    });
  }
};

/* =========================
   GET ALL CATEGORIES
   GET /api/categories
========================= */
export const subgetCategories = async (req, res) => {
  try {
    if (!hasEnsuredCatalogSubCategories) {
      hasEnsuredCatalogSubCategories = true;
      await ensureCatalogSubCategories().catch(() => {});
    }

    const {
      pareId,
      categoryId,
      search,
      isActive,
      dateFrom,
      dateTo,
      page = 1,
      limit = 100,
      sort = "createdAt",
    } = req.query;

    const filter = {};

    if (isActive !== undefined) {
      filter.isActive = isActive === "true";
    }
    if (pareId || categoryId) {
      filter.categoryId = pareId || categoryId;
    }

    // search
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: "i" } },
        { slug: { $regex: search, $options: "i" } },
      ];
    }

    // date filter
    if (dateFrom || dateTo) {
      filter.createdAt = {};

      if (dateFrom) filter.createdAt.$gte = new Date(dateFrom);
      if (dateTo) filter.createdAt.$lte = new Date(dateTo);
    }

    const skip = (Number(page) - 1) * Number(limit);

    const categories = await SubCategory.find(filter)
      .populate({
        path: "categoryId",
        select: "name slug",
      })
      .sort({ displayOrder: 1, [sort]: -1 })
      .skip(skip)
      .limit(Number(limit))
      .lean();

    const subIds = categories.map((sc) => sc._id);
    const [counts, total] = await Promise.all([
      subIds.length
        ? Product.aggregate([
            { $match: { subCategoryId: { $in: subIds } } },
            { $group: { _id: "$subCategoryId", count: { $sum: 1 } } },
          ])
        : Promise.resolve([]),
      SubCategory.countDocuments(filter),
    ]);
    const countMap = Object.fromEntries(
      counts.map((item) => [String(item._id), item.count])
    );

    const enrichedCategories = categories.map((sc) => ({
      ...sc,
      productCount: countMap[String(sc._id)] || 0,
    }));

    return res.status(200).json({
      success: true,
      total,
      page: Number(page),
      limit: Number(limit),
      categories: enrichedCategories,
    });
  } catch (error) {
    console.error("GET CATEGORY ERROR:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch categories",
    });
  }
};

export const getsubCategoriesOnlyIdName = async (req, res) => {
  try {
    const categories = await SubCategory.find().sort().select("name").lean();
    return res.status(200).json({
      success: true,
      categories,
    });
  } catch (error) {
    console.error("GET CATEGORY ERROR:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch categories",
    });
  }
};

export const getSubCategoriesByCategory = async (req, res) => {
  try {
    if (!hasEnsuredCatalogSubCategories) {
      hasEnsuredCatalogSubCategories = true;
      await ensureCatalogSubCategories().catch(() => {});
    }

    const { categoryId } = req.params;
    const { gender } = req.query;
    const cacheKey = `subcategory:byCat:${categoryId}:${gender || "all"}`;
    const cached = await getCache(cacheKey);
    if (cached) {
      return res.status(200).json(cached);
    }

    let targetCatId = categoryId;
    if (!mongoose.isValidObjectId(categoryId)) {
      const cat = await Category.findOne({ slug: categoryId }).select("_id").lean();
      if (cat) {
        targetCatId = cat._id;
      } else {
        return res.status(200).json({
          success: true,
          subcategories: [],
        });
      }
    }

    // base filter
    let filter = {
      categoryId: targetCatId,
      isActive: true,
    };

    // add gender condition only if valid
    if (
      gender &&
      gender !== "undefined" &&
      gender !== "null" &&
      gender !== "all"
    ) {
      filter.gender = gender;
    }

    const subcategories = await SubCategory.find(filter)
      .sort({ displayOrder: 1, createdAt: -1 })
      .lean();

    const payload = {
      success: true,
      subcategories,
    };
    await setCache(cacheKey, payload, 60);
    return res.status(200).json(payload);
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch subcategories",
    });
  }
};

/* =========================
   GET CATEGORY BY ID
   GET /api/categories/:id
========================= */
export const subgetCategoryById = async (req, res) => {
  try {
    const category = await SubCategory.findById(req.params.id);

    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Category not found",
      });
    }

    return res.status(200).json({
      success: true,
      category,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to fetch category",
    });
  }
};

/* =========================
   UPDATE CATEGORY
   PUT /api/admin/categories/:id
========================= */
export const subupdateCategory = async (req, res) => {
  try {
    const subCategory = await SubCategory.findById(req.params.id);

    if (!subCategory) {
      return res.status(404).json({
        success: false,
        message: "Subcategory not found",
      });
    }

    const updates = { ...req.body };

    // 🔹 NAME → SLUG UPDATE
    if (updates.name) {
      updates.slug = slugify(updates.name, {
        lower: true,
        strict: true,
      });
    }
    if (req.body.displayOrder)
      updates.displayOrder = Number(req.body.displayOrder);
    if (req.body.showOnHome !== undefined) {
      updates.showOnHome =
        req.body.showOnHome === "true" || req.body.showOnHome === true;
    }

    // 🔹 ATTRIBUTES PARSE
    if (updates.attributes) {
      updates.attributes =
        typeof updates.attributes === "string"
          ? JSON.parse(updates.attributes)
          : updates.attributes;
    }

    // 🔹 VARIANT ATTRIBUTES PARSE
    if (updates.variantAttributes) {
      updates.variantAttributes =
        typeof updates.variantAttributes === "string"
          ? JSON.parse(updates.variantAttributes)
          : updates.variantAttributes;
    }

    // 🔹 IMAGE UPDATE
    if (req.files?.bannerimage?.[0]) {
      deleteLocalFile(subCategory.bannerimage);
      updates.bannerimage = `/uploads/${req.files.bannerimage[0].filename}`;
    }

    if (req.files?.smallimage?.[0]) {
      deleteLocalFile(subCategory.smallimage);
      updates.smallimage = `/uploads/${req.files.smallimage[0].filename}`;
    }
    // 🔹 GENDER PARSE
    if (updates.gender) {
      try {
        updates.gender =
          typeof updates.gender === "string"
            ? JSON.parse(updates.gender)
            : updates.gender;
      } catch (err) {
        return res.status(400).json({
          success: false,
          message: "Invalid gender format",
        });
      }

      if (!Array.isArray(updates.gender) || updates.gender.length === 0) {
        return res.status(400).json({
          success: false,
          message: "At least one gender is required",
        });
      }
    }
    if (updates.wearType !== undefined) {
      const allowed = ["topwear", "bottomwear", "fullwear", "innerwear"];

      if (!allowed.includes(updates.wearType)) {
        return res.status(400).json({
          success: false,
          message: "Invalid wearType",
        });
      }
    }

    const updated = await SubCategory.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true },
    );

    return res.status(200).json({
      success: true,
      subCategory: updated,
    });
  } catch (error) {
    console.log("SUBCATEGORY UPDATE ERROR", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update subcategory",
    });
  }
};

/* =========================
   DELETE CATEGORY (SOFT)
   DELETE /api/admin/categories/:id
========================= */
export const subdeleteCategory = async (req, res) => {
  try {
    const subCategory = await SubCategory.findById(req.params.id);

    if (!subCategory) {
      return res.status(404).json({
        success: false,
        message: "Category not found",
      });
    }

    // 🔥 TOGGLE LOGIC
    subCategory.isActive = !subCategory?.isActive;
    console.log(subCategory);

    await subCategory.save();

    return res.status(200).json({
      success: true,
      message: `Category ${subCategory.isActive ? "activated" : "deactivated"} successfully`,
      subCategory,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to update category status",
    });
  }
};

export const hardDeleteSubCategory = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid subcategory ID",
      });
    }

    const deleted = await SubCategory.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: "Subcategory not found",
      });
    }

    if (deleted.smallimage) deleteLocalFile(deleted.smallimage.replace(/^\//, ""));
    if (deleted.bannerimage) deleteLocalFile(deleted.bannerimage.replace(/^\//, ""));

    return res.status(200).json({
      success: true,
      message: "Subcategory deleted successfully",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to delete subcategory",
    });
  }
};
