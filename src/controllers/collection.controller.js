import Collection from "../models/collection.model.js";
import Product from "../models/product.model.js";

const DEFAULT_COLLECTIONS = [
  {
    name: "Summer Collection",
    slug: "summer-collection",
    description: "Lightweight linen shirts, breathable tees, and warm-weather essentials.",
    season: "summer",
    image: "/uploads/collection-placeholder.png",
    displayOrder: 1,
    showOnHome: true,
    isActive: true,
  },
  {
    name: "Winter Collection",
    slug: "winter-collection",
    description: "Merino wool coats, heavyweight hoodies, blazers, and cold-weather layers.",
    season: "winter",
    image: "/uploads/collection-placeholder.png",
    displayOrder: 2,
    showOnHome: true,
    isActive: true,
  },
];

export const getCollections = async (req, res) => {
  try {
    const count = await Collection.countDocuments();
    if (count === 0) {
      await Collection.insertMany(DEFAULT_COLLECTIONS);
    }

    const { isActive, showOnHome, season, search } = req.query;
    const filter = {};
    if (isActive !== undefined) filter.isActive = isActive === "true";
    if (showOnHome !== undefined) filter.showOnHome = showOnHome === "true";
    if (season && ["summer", "winter", "all"].includes(String(season))) {
      filter.season = String(season);
    }
    if (search) {
      filter.$or = [
        { name: { $regex: String(search), $options: "i" } },
        { description: { $regex: String(search), $options: "i" } },
      ];
    }

    const collections = await Collection.find(filter)
      .sort({ displayOrder: 1, createdAt: -1 })
      .lean();

    const productCounts = await Product.aggregate([
      { $match: { collectionId: { $ne: null } } },
      { $group: { _id: "$collectionId", count: { $sum: 1 } } },
    ]);
    const countMap = new Map(productCounts.map((c) => [String(c._id), c.count]));

    const enriched = collections.map((col) => ({
      ...col,
      productCount: countMap.get(String(col._id)) || 0,
    }));

    return res.status(200).json({
      success: true,
      collections: enriched,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch collections",
    });
  }
};

export const createCollection = async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    if (!name) {
      return res.status(400).json({
        success: false,
        message: "Collection name is required",
      });
    }

    const exists = await Collection.findOne({ name: new RegExp(`^${name}$`, "i") }).lean();
    if (exists) {
      return res.status(409).json({
        success: false,
        message: "Collection already exists",
      });
    }

    const last = await Collection.findOne().sort({ displayOrder: -1 }).select("displayOrder").lean();
    const nextOrder = (Number(last?.displayOrder) || 0) + 1;
    const season = ["summer", "winter", "all"].includes(String(req.body.season))
      ? String(req.body.season)
      : "all";

    const image = req.file
      ? `/uploads/${req.file.filename}`
      : req.body.imageUrl
        ? String(req.body.imageUrl).trim()
        : "/uploads/collection-placeholder.png";

    const collection = await Collection.create({
      createdBy: req.user?.id,
      name,
      description: String(req.body.description || name).trim(),
      season,
      image,
      displayOrder: nextOrder,
      showOnHome: req.body.showOnHome !== "false" && req.body.showOnHome !== false,
      isActive: req.body.status !== "hidden" && req.body.isActive !== "false",
    });

    return res.status(201).json({
      success: true,
      message: "Collection created successfully",
      collection,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to create collection",
    });
  }
};

export const updateCollection = async (req, res) => {
  try {
    const updates = {};
    if (req.body.name !== undefined) updates.name = String(req.body.name).trim();
    if (req.body.description !== undefined) updates.description = String(req.body.description).trim();
    if (req.body.season && ["summer", "winter", "all"].includes(String(req.body.season))) {
      updates.season = String(req.body.season);
    }
    if (req.body.showOnHome !== undefined) {
      updates.showOnHome = req.body.showOnHome === true || req.body.showOnHome === "true";
    }
    if (req.body.isActive !== undefined) {
      updates.isActive = req.body.isActive === true || req.body.isActive === "true";
    } else if (req.body.status !== undefined) {
      updates.isActive = req.body.status !== "hidden";
    }
    if (req.file) {
      updates.image = `/uploads/${req.file.filename}`;
    }

    const collection = await Collection.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    });

    if (!collection) {
      return res.status(404).json({
        success: false,
        message: "Collection not found",
      });
    }

    return res.status(200).json({
      success: true,
      collection,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to update collection",
    });
  }
};

export const deleteCollection = async (req, res) => {
  try {
    const collection = await Collection.findByIdAndDelete(req.params.id);
    if (!collection) {
      return res.status(404).json({
        success: false,
        message: "Collection not found",
      });
    }
    return res.status(200).json({
      success: true,
      message: "Collection deleted successfully",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to delete collection",
    });
  }
};
