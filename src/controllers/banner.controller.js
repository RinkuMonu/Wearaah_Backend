import mongoose from "mongoose";
import Banner from "../models/banner.model.js";
import { getCache, setCache, invalidateCachePrefix } from "../utils/cache.js";

// Allowed fields for create/update
const allowedFields = [
  "bannerName",
  "description",
  "heading",
  "subheading",
  "hideOverlayContent",
  "deviceType",
  "position",
  "category",
  "subcategory",
  "redirectType",
  "ctaText",
  "ctaLink",
  "displayOrder",
  "startDate",
  "endDate",
  "targetGender",
  "isActive",
];

// Validate MongoDB ObjectId
const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

// Build image path
const getImagePath = (file) => {
  return file ? `/uploads/${file.filename}` : null;
};

// Validate category and subcategory IDs
const validateReferences = (body) => {
  if (body.category && !isValidId(body.category)) {
    return "Invalid category ID";
  }

  if (
    body.subcategory &&
    body.subcategory !== "null" &&
    !isValidId(body.subcategory)
  ) {
    return "Invalid subcategory ID";
  }

  return null;
};

// Only accept allowed fields
const pickAllowedFields = (body) => {
  const data = {};

  allowedFields.forEach((field) => {
    if (body[field] !== undefined) {
      data[field] = body[field];
    }
  });

  if (data.category === "null" || data.category === "") {
    data.category = null;
  }

  if (data.subcategory === "null" || data.subcategory === "") {
    data.subcategory = null;
  }

  if (data.startDate === "") data.startDate = null;
  if (data.endDate === "") {
    data.endDate = null;
  } else if (typeof data.endDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.endDate)) {
    data.endDate = `${data.endDate}T23:59:59.999Z`;
  }

  if (data.isActive !== undefined) {
    data.isActive = data.isActive === true || data.isActive === "true";
  }

  if (data.hideOverlayContent !== undefined) {
    data.hideOverlayContent =
      data.hideOverlayContent === true || data.hideOverlayContent === "true";
  }

  return data;
};

// 1. CREATE BANNER
export const createBanner = async (req, res) => {
  try {
    const data = pickAllowedFields(req.body);

    if (!data.bannerName) {
      return res.status(400).json({
        success: false,
        message: "Banner name is required",
      });
    }

    const referenceError = validateReferences(data);

    if (referenceError) {
      return res.status(400).json({
        success: false,
        message: referenceError,
      });
    }

    const image = getImagePath(req.file) || req.body.imageUrl;

    if (!image) {
      return res.status(400).json({
        success: false,
        message: "Banner image is required",
      });
    }

    const banner = await Banner.create({
      ...data,
      images: image,
      addedBy: req.user?._id || req.user?.id || null,
    });

    await invalidateCachePrefix("banner:");

    return res.status(201).json({
      success: true,
      message: "Banner created successfully",
      banner,
    });
  } catch (error) {
    console.error("Create Banner Error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

const NAVBAR_POSITIONS = ["navbar-mens", "navbar-new-arrivals", "navbar-sale"];

const applyPositionFilter = (filter, position) => {
  if (typeof position === "string" && position.trim()) {
    const list = position
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    filter.position = list.length > 1 ? { $in: list } : list[0];
  } else {
    filter.position = { $nin: NAVBAR_POSITIONS };
  }
};

// 2. GET PUBLIC BANNERS
export const getBanners = async (req, res) => {
  try {
    const {
      deviceType,
      position,
      targetGender,
      category,
      subcategory,
    } = req.query;

    const now = new Date();

    const filter = {
      isActive: true,
      $and: [
        {
          $or: [
            { startDate: null },
            { startDate: { $exists: false } },
            { startDate: { $lte: now } },
          ],
        },
        {
          $or: [
            { endDate: null },
            { endDate: { $exists: false } },
            { endDate: { $gte: now } },
          ],
        },
      ],
    };

    if (deviceType) {
      filter.deviceType = { $in: [deviceType, "both"] };
    }

    applyPositionFilter(filter, position);
    if (category) filter.category = category;
    if (subcategory) filter.subcategory = subcategory;

    if (targetGender && targetGender !== "all") {
      filter.targetGender = { $in: [targetGender, "all"] };
    }

    const banners = await Banner.find(filter)
      .populate("category", "name slug")
      .populate("subcategory", "name slug")
      .sort({ displayOrder: 1, createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: banners.length,
      banners,
    });
  } catch (error) {
    console.error("Get Banners Error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// 3. GET ACTIVE BANNERS
export const getActiveBanners = async (req, res) => {
  try {
    req.query = {
      ...req.query,
    };

    const now = new Date();

    const filter = {
      isActive: true,
      $and: [
        {
          $or: [
            { startDate: null },
            { startDate: { $exists: false } },
            { startDate: { $lte: now } },
          ],
        },
        {
          $or: [
            { endDate: null },
            { endDate: { $exists: false } },
            { endDate: { $gte: now } },
          ],
        },
      ],
    };

    const { deviceType, position, targetGender } = req.query;
    const cacheKey = `banner:active:${deviceType || "all"}:${position || "all"}:${targetGender || "all"}`;
    const cached = await getCache(cacheKey);
    if (cached) {
      return res.status(200).json(cached);
    }

    if (deviceType) filter.deviceType = { $in: [deviceType, "both"] };
    applyPositionFilter(filter, position);

    if (targetGender && targetGender !== "all") {
      filter.targetGender = { $in: [targetGender, "all"] };
    }

    const banners = await Banner.find(filter)
      .populate("category", "name slug")
      .populate("subcategory", "name slug")
      .sort({ displayOrder: 1, createdAt: -1 })
      .lean();

    const payload = {
      success: true,
      count: banners.length,
      banners,
    };
    await setCache(cacheKey, payload, 60);
    return res.status(200).json(payload);
  } catch (error) {
    console.error("Get Active Banners Error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// 4. GET SINGLE BANNER
export const getBannerById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid banner ID",
      });
    }

    const banner = await Banner.findById(id)
      .populate("category", "name slug")
      .populate("subcategory", "name slug");

    if (!banner) {
      return res.status(404).json({
        success: false,
        message: "Banner not found",
      });
    }

    return res.status(200).json({
      success: true,
      banner,
    });
  } catch (error) {
    console.error("Get Banner Error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// 5. UPDATE BANNER
export const updateBanner = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid banner ID",
      });
    }

    const banner = await Banner.findById(id);

    if (!banner) {
      return res.status(404).json({
        success: false,
        message: "Banner not found",
      });
    }

    const updates = pickAllowedFields(req.body);

    const referenceError = validateReferences(updates);

    if (referenceError) {
      return res.status(400).json({
        success: false,
        message: referenceError,
      });
    }

    // Replace image only if a new image is uploaded or imageUrl is supplied
    if (req.file) {
      updates.images = getImagePath(req.file);
    } else if (req.body.imageUrl) {
      updates.images = req.body.imageUrl;
    }

    Object.assign(banner, updates);

    await banner.save();
    await invalidateCachePrefix("banner:");

    return res.status(200).json({
      success: true,
      message: "Banner updated successfully",
      banner,
    });
  } catch (error) {
    console.error("Update Banner Error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// 6. UPDATE BANNER STATUS
export const updateBannerStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { isActive } = req.body;

    if (!isValidId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid banner ID",
      });
    }

    if (typeof isActive !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "isActive must be true or false",
      });
    }

    const banner = await Banner.findByIdAndUpdate(
      id,
      { isActive },
      { new: true, runValidators: true }
    );

    if (!banner) {
      return res.status(404).json({
        success: false,
        message: "Banner not found",
      });
    }

    await invalidateCachePrefix("banner:");

    return res.status(200).json({
      success: true,
      message: `Banner ${isActive ? "activated" : "deactivated"} successfully`,
      banner,
    });
  } catch (error) {
    console.error("Update Banner Status Error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// 7. ADMIN BANNER LIST WITH SEARCH & PAGINATION
export const getAdminBanners = async (req, res) => {
  try {
    const {
      search,
      status,
      deviceType,
      position,
      category,
      page = 1,
      limit = 10,
      sort = "newest",
    } = req.query;

    const currentPage = Math.max(parseInt(page, 10) || 1, 1);
    const perPage = Math.min(Math.max(parseInt(limit, 10) || 10, 1), 100);

    const filter = {};

    if (search) {
      filter.bannerName = { $regex: search, $options: "i" };
    }

    if (status === "active") filter.isActive = true;
    if (status === "inactive") filter.isActive = false;

    if (deviceType) filter.deviceType = deviceType;
    applyPositionFilter(filter, position);
    if (category) filter.category = category;

    const sortOption =
      sort === "oldest"
        ? { createdAt: 1 }
        : { createdAt: -1 };

    const [banners, total] = await Promise.all([
      Banner.find(filter)
        .populate("category", "name slug")
        .populate("subcategory", "name slug")
        .populate("addedBy", "name email")
        .sort(sortOption)
        .skip((currentPage - 1) * perPage)
        .limit(perPage),

      Banner.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      count: banners.length,
      total,
      currentPage,
      totalPages: Math.ceil(total / perPage),
      banners,
    });
  } catch (error) {
    console.error("Admin Get Banners Error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// 8. DELETE BANNER
export const deleteBanner = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid banner ID",
      });
    }

    const banner = await Banner.findByIdAndDelete(id);

    if (!banner) {
      return res.status(404).json({
        success: false,
        message: "Banner not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Banner deleted successfully",
      banner,
    });
  } catch (error) {
    console.error("Delete Banner Error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};