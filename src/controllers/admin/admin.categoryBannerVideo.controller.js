import mongoose from "mongoose";
import CategoryBannerVideo, {
  ALLOWED_CLOTHING_ITEMS,
} from "../../models/categoryBannerVideo.model.js";
import { deleteLocalFile } from "../../config/multer.js";
import { getCache, setCache, invalidateCachePrefix } from "../../utils/cache.js";

const CACHE_PREFIX = "category-banner-video:";
const ALLOWED_VIDEO_MIME = new Set([
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-m4v",
  "video/ogg",
]);
const ALLOWED_VIDEO_EXT = /\.(mp4|mov|webm|m4v|ogg|ogv)$/i;

const getPublicBaseUrl = (req) => {
  if (process.env.PUBLIC_API_URL) {
    return process.env.PUBLIC_API_URL.trim().replace(/\/+$/, "");
  }
  const protoHeader = req?.headers?.["x-forwarded-proto"];
  const proto =
    (typeof protoHeader === "string"
      ? protoHeader.split(",")[0].trim()
      : "") ||
    req?.protocol ||
    "http";
  const host = req?.get?.("host");
  return host ? `${proto}://${host}` : "";
};

const toPublicUrl = (rawUrl, baseUrl) => {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  const cleaned = rawUrl.trim().replace(/\\/g, "/");
  if (!cleaned) return "";
  if (/^https?:\/\//i.test(cleaned)) return cleaned;
  const normalized = cleaned.startsWith("/") ? cleaned : `/${cleaned}`;
  return baseUrl ? `${baseUrl}${normalized}` : normalized;
};

const isValidVideoFile = (file) => {
  if (!file) return false;
  const mime = String(file.mimetype || "").toLowerCase();
  return ALLOWED_VIDEO_MIME.has(mime) || ALLOWED_VIDEO_EXT.test(file.originalname || "");
};

const parseBoolean = (value, fallback) => {
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  return fallback;
};

const parseDateValue = (value, isEndDate = false) => {
  if (value === undefined) return undefined;
  if (value === null || value === "" || value === "null") return null;
  const raw = String(value).trim();
  const normalized =
    isEndDate && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T23:59:59.999Z` : raw;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? "INVALID" : parsed;
};

const formatBannerResponse = (doc, baseUrl) => {
  const obj = typeof doc.toObject === "function" ? doc.toObject() : doc;
  return {
    ...obj,
    id: String(obj._id),
    videoUrl: toPublicUrl(obj.videoUrl, baseUrl),
  };
};

// 1. CREATE CATEGORY BANNER VIDEO (ADMIN)
export const createCategoryBannerVideo = async (req, res) => {
  const cleanupUploadedFile = () => {
    if (req.file?.filename) {
      deleteLocalFile(`uploads/${req.file.filename}`);
    }
  };

  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please select a video file to upload",
      });
    }

    if (!isValidVideoFile(req.file)) {
      cleanupUploadedFile();
      return res.status(400).json({
        success: false,
        message: "Only MP4, MOV, WEBM, M4V, and OGG videos are allowed",
      });
    }

    const category =
      req.body?.category !== undefined && String(req.body.category).trim() !== ""
        ? String(req.body.category).trim()
        : "Menswear";

    if (category !== "Menswear") {
      cleanupUploadedFile();
      return res.status(400).json({
        success: false,
        message: 'Invalid category. Only "Menswear" is supported',
      });
    }

    const clothingItem = String(req.body?.clothingItem || "").trim();
    if (!clothingItem) {
      cleanupUploadedFile();
      return res.status(400).json({
        success: false,
        message: "clothingItem is required",
      });
    }

    if (!ALLOWED_CLOTHING_ITEMS.includes(clothingItem)) {
      cleanupUploadedFile();
      return res.status(400).json({
        success: false,
        message: `Invalid clothingItem. Allowed values: ${ALLOWED_CLOTHING_ITEMS.join(", ")}`,
      });
    }

    const placement =
      req.body?.placement !== undefined && String(req.body.placement).trim() !== ""
        ? String(req.body.placement).trim()
        : "category_page";

    if (placement !== "category_page") {
      cleanupUploadedFile();
      return res.status(400).json({
        success: false,
        message: 'Invalid placement. Only "category_page" is supported',
      });
    }

    const startDate = parseDateValue(req.body?.startDate, false);
    const endDate = parseDateValue(req.body?.endDate, true);

    if (startDate === "INVALID" || endDate === "INVALID") {
      cleanupUploadedFile();
      return res.status(400).json({
        success: false,
        message: "Invalid startDate or endDate format",
      });
    }

    if (startDate && endDate && startDate > endDate) {
      cleanupUploadedFile();
      return res.status(400).json({
        success: false,
        message: "startDate cannot be after endDate",
      });
    }

    const displayOrderRaw = req.body?.displayOrder;
    const displayOrder =
      displayOrderRaw !== undefined && Number.isFinite(Number(displayOrderRaw))
        ? Number(displayOrderRaw)
        : 0;

    const created = await CategoryBannerVideo.create({
      category,
      clothingItem,
      videoUrl: `/uploads/${req.file.filename}`,
      publicId: req.file.filename,
      originalName: req.file.originalname || "",
      mimeType: req.file.mimetype || "",
      fileSize: Number(req.file.size || 0),
      placement,
      displayOrder,
      startDate: startDate ?? null,
      endDate: endDate ?? null,
      isActive: parseBoolean(req.body?.isActive, true),
      createdBy: req.user?._id || req.user?.id || null,
    });

    await invalidateCachePrefix(CACHE_PREFIX);

    const baseUrl = getPublicBaseUrl(req);
    return res.status(201).json({
      success: true,
      message: "Category banner video uploaded successfully",
      banner: formatBannerResponse(created, baseUrl),
    });
  } catch (error) {
    cleanupUploadedFile();
    console.error("Create Category Banner Video Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to upload category banner video",
    });
  }
};

// 2. GET ALL CATEGORY BANNER VIDEOS (ADMIN)
export const getAllCategoryBannerVideos = async (req, res) => {
  try {
    const { clothingItem, isActive, search, page = 1, limit = 20 } = req.query;
    const filter = {};

    if (clothingItem && String(clothingItem).trim()) {
      filter.clothingItem = String(clothingItem).trim();
    }
    if (isActive === "true") filter.isActive = true;
    if (isActive === "false") filter.isActive = false;

    if (search && String(search).trim()) {
      const regex = new RegExp(String(search).trim(), "i");
      filter.$or = [{ clothingItem: regex }, { originalName: regex }, { category: regex }];
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
    const skip = (pageNum - 1) * limitNum;

    const [docs, total] = await Promise.all([
      CategoryBannerVideo.find(filter)
        .sort({ displayOrder: 1, createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      CategoryBannerVideo.countDocuments(filter),
    ]);

    const baseUrl = getPublicBaseUrl(req);
    const banners = docs.map((doc) => formatBannerResponse(doc, baseUrl));

    return res.status(200).json({
      success: true,
      count: banners.length,
      total,
      page: pageNum,
      limit: limitNum,
      banners,
    });
  } catch (error) {
    console.error("Get All Category Banner Videos Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch category banner videos",
    });
  }
};

// 3. GET SINGLE CATEGORY BANNER VIDEO BY ID (ADMIN)
export const getCategoryBannerVideoById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid category banner video ID",
      });
    }

    const doc = await CategoryBannerVideo.findById(id).lean();
    if (!doc) {
      return res.status(404).json({
        success: false,
        message: "Category banner video not found",
      });
    }

    const baseUrl = getPublicBaseUrl(req);
    return res.status(200).json({
      success: true,
      banner: formatBannerResponse(doc, baseUrl),
    });
  } catch (error) {
    console.error("Get Category Banner Video By ID Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch category banner video",
    });
  }
};

// 4. UPDATE CATEGORY BANNER VIDEO DETAILS (AND OPTIONAL VIDEO) (ADMIN)
export const updateCategoryBannerVideo = async (req, res) => {
  const cleanupUploadedFile = () => {
    if (req.file?.filename) {
      deleteLocalFile(`uploads/${req.file.filename}`);
    }
  };

  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      cleanupUploadedFile();
      return res.status(400).json({
        success: false,
        message: "Invalid category banner video ID",
      });
    }

    const doc = await CategoryBannerVideo.findById(id);
    if (!doc) {
      cleanupUploadedFile();
      return res.status(404).json({
        success: false,
        message: "Category banner video not found",
      });
    }

    if (req.file && !isValidVideoFile(req.file)) {
      cleanupUploadedFile();
      return res.status(400).json({
        success: false,
        message: "Only MP4, MOV, WEBM, M4V, and OGG videos are allowed",
      });
    }

    if (req.body?.category !== undefined) {
      const cat = String(req.body.category).trim();
      if (cat !== "Menswear") {
        cleanupUploadedFile();
        return res.status(400).json({
          success: false,
          message: 'Invalid category. Only "Menswear" is supported',
        });
      }
      doc.category = cat;
    }

    if (req.body?.clothingItem !== undefined) {
      const item = String(req.body.clothingItem).trim();
      if (!ALLOWED_CLOTHING_ITEMS.includes(item)) {
        cleanupUploadedFile();
        return res.status(400).json({
          success: false,
          message: `Invalid clothingItem. Allowed values: ${ALLOWED_CLOTHING_ITEMS.join(", ")}`,
        });
      }
      doc.clothingItem = item;
    }

    if (req.body?.placement !== undefined) {
      const pl = String(req.body.placement).trim();
      if (pl !== "category_page") {
        cleanupUploadedFile();
        return res.status(400).json({
          success: false,
          message: 'Invalid placement. Only "category_page" is supported',
        });
      }
      doc.placement = pl;
    }

    if (req.body?.displayOrder !== undefined && Number.isFinite(Number(req.body.displayOrder))) {
      doc.displayOrder = Number(req.body.displayOrder);
    }

    if (req.body?.isActive !== undefined) {
      doc.isActive = parseBoolean(req.body.isActive, doc.isActive);
    }

    const nextStart = parseDateValue(req.body?.startDate, false);
    const nextEnd = parseDateValue(req.body?.endDate, true);

    if (nextStart === "INVALID" || nextEnd === "INVALID") {
      cleanupUploadedFile();
      return res.status(400).json({
        success: false,
        message: "Invalid startDate or endDate format",
      });
    }

    if (nextStart !== undefined) doc.startDate = nextStart;
    if (nextEnd !== undefined) doc.endDate = nextEnd;

    if (doc.startDate && doc.endDate && doc.startDate > doc.endDate) {
      cleanupUploadedFile();
      return res.status(400).json({
        success: false,
        message: "startDate cannot be after endDate",
      });
    }

    let oldPublicId = "";
    if (req.file) {
      oldPublicId = doc.publicId;
      doc.videoUrl = `/uploads/${req.file.filename}`;
      doc.publicId = req.file.filename;
      doc.originalName = req.file.originalname || "";
      doc.mimeType = req.file.mimetype || "";
      doc.fileSize = Number(req.file.size || 0);
    }

    await doc.save();

    if (oldPublicId) {
      deleteLocalFile(`uploads/${oldPublicId}`);
    }

    await invalidateCachePrefix(CACHE_PREFIX);

    const baseUrl = getPublicBaseUrl(req);
    return res.status(200).json({
      success: true,
      message: "Category banner video updated successfully",
      banner: formatBannerResponse(doc, baseUrl),
    });
  } catch (error) {
    cleanupUploadedFile();
    console.error("Update Category Banner Video Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to update category banner video",
    });
  }
};

// 5. REPLACE BANNER VIDEO FILE (ADMIN)
export const replaceCategoryBannerVideoFile = async (req, res) => {
  const cleanupUploadedFile = () => {
    if (req.file?.filename) {
      deleteLocalFile(`uploads/${req.file.filename}`);
    }
  };

  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      cleanupUploadedFile();
      return res.status(400).json({
        success: false,
        message: "Invalid category banner video ID",
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please select a new video file",
      });
    }

    if (!isValidVideoFile(req.file)) {
      cleanupUploadedFile();
      return res.status(400).json({
        success: false,
        message: "Only MP4, MOV, WEBM, M4V, and OGG videos are allowed",
      });
    }

    const doc = await CategoryBannerVideo.findById(id);
    if (!doc) {
      cleanupUploadedFile();
      return res.status(404).json({
        success: false,
        message: "Category banner video not found",
      });
    }

    const oldPublicId = doc.publicId;
    doc.videoUrl = `/uploads/${req.file.filename}`;
    doc.publicId = req.file.filename;
    doc.originalName = req.file.originalname || "";
    doc.mimeType = req.file.mimetype || "";
    doc.fileSize = Number(req.file.size || 0);

    await doc.save();

    if (oldPublicId) {
      deleteLocalFile(`uploads/${oldPublicId}`);
    }

    await invalidateCachePrefix(CACHE_PREFIX);

    const baseUrl = getPublicBaseUrl(req);
    return res.status(200).json({
      success: true,
      message: "Category banner video replaced successfully",
      banner: formatBannerResponse(doc, baseUrl),
    });
  } catch (error) {
    cleanupUploadedFile();
    console.error("Replace Category Banner Video Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to replace category banner video",
    });
  }
};

// 6. ENABLE / DISABLE CATEGORY BANNER VIDEO (ADMIN)
export const updateCategoryBannerVideoStatus = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid category banner video ID",
      });
    }

    const parsedStatus = parseBoolean(req.body?.isActive, null);
    if (parsedStatus === null) {
      return res.status(400).json({
        success: false,
        message: "isActive must be true or false",
      });
    }

    const doc = await CategoryBannerVideo.findByIdAndUpdate(
      id,
      { isActive: parsedStatus },
      { new: true, runValidators: true }
    );

    if (!doc) {
      return res.status(404).json({
        success: false,
        message: "Category banner video not found",
      });
    }

    await invalidateCachePrefix(CACHE_PREFIX);

    const baseUrl = getPublicBaseUrl(req);
    return res.status(200).json({
      success: true,
      message: `Category banner video ${parsedStatus ? "enabled" : "disabled"} successfully`,
      banner: formatBannerResponse(doc, baseUrl),
    });
  } catch (error) {
    console.error("Update Category Banner Video Status Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to update category banner video status",
    });
  }
};

// 7. DELETE CATEGORY BANNER VIDEO (ADMIN)
export const deleteCategoryBannerVideo = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid category banner video ID",
      });
    }

    const doc = await CategoryBannerVideo.findByIdAndDelete(id);
    if (!doc) {
      return res.status(404).json({
        success: false,
        message: "Category banner video not found",
      });
    }

    if (doc.publicId) {
      deleteLocalFile(`uploads/${doc.publicId}`);
    }

    await invalidateCachePrefix(CACHE_PREFIX);

    return res.status(200).json({
      success: true,
      message: "Category banner video deleted successfully",
    });
  } catch (error) {
    console.error("Delete Category Banner Video Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to delete category banner video",
    });
  }
};

// 8. PUBLIC: FETCH ACTIVE CATEGORY BANNER VIDEOS FOR STOREFRONT
export const getPublicCategoryBannerVideos = async (req, res) => {
  try {
    const baseUrl = getPublicBaseUrl(req);
    const clothingItem = req.query?.clothingItem
      ? String(req.query.clothingItem).trim()
      : "";

    const cacheKey = `${CACHE_PREFIX}public:${baseUrl || "rel"}:${clothingItem || "all"}`;
    const cached = await getCache(cacheKey);
    if (cached) {
      return res.status(200).json(cached);
    }

    const now = new Date();
    const filter = {
      isActive: true,
      placement: "category_page",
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

    if (clothingItem) {
      filter.clothingItem = clothingItem;
    }

    const docs = await CategoryBannerVideo.find(filter)
      .sort({ displayOrder: 1, createdAt: -1 })
      .lean();

    const banners = docs.map((doc) => formatBannerResponse(doc, baseUrl));
    const payload = {
      success: true,
      count: banners.length,
      category: "Menswear",
      clothingItem: clothingItem || null,
      banners,
    };

    await setCache(cacheKey, payload, 60);
    return res.status(200).json(payload);
  } catch (error) {
    console.error("Get Public Category Banner Videos Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch category banner videos",
    });
  }
};
