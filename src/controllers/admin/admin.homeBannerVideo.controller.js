import mongoose from "mongoose";
import HomeBannerVideo from "../../models/homeBannerVideo.model.js";
import { deleteLocalFile } from "../../config/multer.js";
import { getCache, setCache, invalidateCachePrefix } from "../../utils/cache.js";

const CACHE_PREFIX = "home-banner-video:";
const VIDEO_EXT_REGEX = /\.(mp4|mov|webm|m4v|ogv|ogg|mkv|avi)$/i;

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
  return (
    String(file.mimetype || "").startsWith("video/") ||
    VIDEO_EXT_REGEX.test(file.originalname || "")
  );
};

const parseBoolean = (value, fallback) => {
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  return fallback;
};

const formatVideoResponse = (doc, baseUrl) => {
  const obj = typeof doc.toObject === "function" ? doc.toObject() : doc;
  return {
    ...obj,
    id: String(obj._id),
    videoUrl: toPublicUrl(obj.videoUrl, baseUrl),
  };
};

// 1. UPLOAD HOMEPAGE BANNER VIDEO (ADMIN)
export const uploadHomeBannerVideo = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please select a video file to upload",
      });
    }

    if (!isValidVideoFile(req.file)) {
      deleteLocalFile(`uploads/${req.file.filename}`);
      return res.status(400).json({
        success: false,
        message: "Only valid video files (MP4, MOV, WEBM, M4V, OGG) are allowed",
      });
    }

    const {
      title = "",
      subtitle = "",
      ctaText = "",
      ctaLink = "",
      displayOrder = 0,
      isActive = true,
    } = req.body;

    const created = await HomeBannerVideo.create({
      title: String(title).trim(),
      subtitle: String(subtitle).trim(),
      ctaText: String(ctaText).trim(),
      ctaLink: String(ctaLink).trim(),
      displayOrder: Number.isFinite(Number(displayOrder)) ? Number(displayOrder) : 0,
      isActive: parseBoolean(isActive, true),
      videoUrl: `/uploads/${req.file.filename}`,
      publicId: req.file.filename,
      originalName: req.file.originalname || "",
      mimeType: req.file.mimetype || "",
      fileSize: Number(req.file.size || 0),
      addedBy: req.user?._id || req.user?.id || null,
    });

    await invalidateCachePrefix(CACHE_PREFIX);

    const baseUrl = getPublicBaseUrl(req);
    return res.status(201).json({
      success: true,
      message: "Homepage banner video uploaded successfully",
      video: formatVideoResponse(created, baseUrl),
    });
  } catch (error) {
    if (req.file?.filename) {
      deleteLocalFile(`uploads/${req.file.filename}`);
    }
    console.error("Upload Home Banner Video Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to upload homepage banner video",
    });
  }
};

// 2. GET ALL HOMEPAGE BANNER VIDEOS (ADMIN)
export const getAllHomeBannerVideos = async (req, res) => {
  try {
    const { isActive, search, page = 1, limit = 20 } = req.query;
    const filter = {};

    if (isActive === "true") filter.isActive = true;
    if (isActive === "false") filter.isActive = false;

    if (search && String(search).trim()) {
      const regex = new RegExp(String(search).trim(), "i");
      filter.$or = [{ title: regex }, { originalName: regex }, { subtitle: regex }];
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
    const skip = (pageNum - 1) * limitNum;

    const [docs, total] = await Promise.all([
      HomeBannerVideo.find(filter)
        .sort({ displayOrder: 1, createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      HomeBannerVideo.countDocuments(filter),
    ]);

    const baseUrl = getPublicBaseUrl(req);
    const videos = docs.map((doc) => formatVideoResponse(doc, baseUrl));

    return res.status(200).json({
      success: true,
      count: videos.length,
      total,
      page: pageNum,
      limit: limitNum,
      videos,
    });
  } catch (error) {
    console.error("Get All Home Banner Videos Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch homepage banner videos",
    });
  }
};

// 3. GET SINGLE HOMEPAGE BANNER VIDEO (ADMIN)
export const getHomeBannerVideoById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid banner video ID",
      });
    }

    const doc = await HomeBannerVideo.findById(id).lean();
    if (!doc) {
      return res.status(404).json({
        success: false,
        message: "Homepage banner video not found",
      });
    }

    const baseUrl = getPublicBaseUrl(req);
    return res.status(200).json({
      success: true,
      video: formatVideoResponse(doc, baseUrl),
    });
  } catch (error) {
    console.error("Get Home Banner Video By ID Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch homepage banner video",
    });
  }
};

// 4. UPDATE VIDEO DETAILS (AND OPTIONAL VIDEO REPLACEMENT) (ADMIN)
export const updateHomeBannerVideo = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      if (req.file?.filename) deleteLocalFile(`uploads/${req.file.filename}`);
      return res.status(400).json({
        success: false,
        message: "Invalid banner video ID",
      });
    }

    const doc = await HomeBannerVideo.findById(id);
    if (!doc) {
      if (req.file?.filename) deleteLocalFile(`uploads/${req.file.filename}`);
      return res.status(404).json({
        success: false,
        message: "Homepage banner video not found",
      });
    }

    if (req.file && !isValidVideoFile(req.file)) {
      deleteLocalFile(`uploads/${req.file.filename}`);
      return res.status(400).json({
        success: false,
        message: "Only valid video files (MP4, MOV, WEBM, M4V, OGG) are allowed",
      });
    }

    const { title, subtitle, ctaText, ctaLink, displayOrder, isActive } = req.body;

    if (title !== undefined) doc.title = String(title).trim();
    if (subtitle !== undefined) doc.subtitle = String(subtitle).trim();
    if (ctaText !== undefined) doc.ctaText = String(ctaText).trim();
    if (ctaLink !== undefined) doc.ctaLink = String(ctaLink).trim();
    if (displayOrder !== undefined && Number.isFinite(Number(displayOrder))) {
      doc.displayOrder = Number(displayOrder);
    }
    if (isActive !== undefined) {
      doc.isActive = parseBoolean(isActive, doc.isActive);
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
      message: "Homepage banner video updated successfully",
      video: formatVideoResponse(doc, baseUrl),
    });
  } catch (error) {
    if (req.file?.filename) {
      deleteLocalFile(`uploads/${req.file.filename}`);
    }
    console.error("Update Home Banner Video Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to update homepage banner video",
    });
  }
};

// 5. REPLACE UPLOADED VIDEO FILE ONLY (ADMIN)
export const replaceHomeBannerVideoFile = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      if (req.file?.filename) deleteLocalFile(`uploads/${req.file.filename}`);
      return res.status(400).json({
        success: false,
        message: "Invalid banner video ID",
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please select a new video file",
      });
    }

    if (!isValidVideoFile(req.file)) {
      deleteLocalFile(`uploads/${req.file.filename}`);
      return res.status(400).json({
        success: false,
        message: "Only valid video files (MP4, MOV, WEBM, M4V, OGG) are allowed",
      });
    }

    const doc = await HomeBannerVideo.findById(id);
    if (!doc) {
      deleteLocalFile(`uploads/${req.file.filename}`);
      return res.status(404).json({
        success: false,
        message: "Homepage banner video not found",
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
      message: "Homepage banner video replaced successfully",
      video: formatVideoResponse(doc, baseUrl),
    });
  } catch (error) {
    if (req.file?.filename) {
      deleteLocalFile(`uploads/${req.file.filename}`);
    }
    console.error("Replace Home Banner Video Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to replace homepage banner video",
    });
  }
};

// 6. ACTIVATE / DEACTIVATE HOMEPAGE BANNER VIDEO (ADMIN)
export const updateHomeBannerVideoStatus = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid banner video ID",
      });
    }

    const parsedStatus = parseBoolean(req.body?.isActive, null);
    if (parsedStatus === null) {
      return res.status(400).json({
        success: false,
        message: "isActive must be true or false",
      });
    }

    const doc = await HomeBannerVideo.findByIdAndUpdate(
      id,
      { isActive: parsedStatus },
      { new: true, runValidators: true }
    );

    if (!doc) {
      return res.status(404).json({
        success: false,
        message: "Homepage banner video not found",
      });
    }

    await invalidateCachePrefix(CACHE_PREFIX);

    const baseUrl = getPublicBaseUrl(req);
    return res.status(200).json({
      success: true,
      message: `Homepage banner video ${parsedStatus ? "activated" : "deactivated"} successfully`,
      video: formatVideoResponse(doc, baseUrl),
    });
  } catch (error) {
    console.error("Update Home Banner Video Status Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to update banner video status",
    });
  }
};

// 7. DELETE HOMEPAGE BANNER VIDEO (ADMIN)
export const deleteHomeBannerVideo = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid banner video ID",
      });
    }

    const doc = await HomeBannerVideo.findByIdAndDelete(id);
    if (!doc) {
      return res.status(404).json({
        success: false,
        message: "Homepage banner video not found",
      });
    }

    if (doc.publicId) {
      deleteLocalFile(`uploads/${doc.publicId}`);
    }

    await invalidateCachePrefix(CACHE_PREFIX);

    return res.status(200).json({
      success: true,
      message: "Homepage banner video deleted successfully",
    });
  } catch (error) {
    console.error("Delete Home Banner Video Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to delete homepage banner video",
    });
  }
};

// 8. PUBLIC: GET ACTIVE HOMEPAGE BANNER VIDEO(S) FOR STOREFRONT
export const getActiveHomeBannerVideos = async (req, res) => {
  try {
    const baseUrl = getPublicBaseUrl(req);
    const cacheKey = `${CACHE_PREFIX}active:${baseUrl || "rel"}`;
    const cached = await getCache(cacheKey);
    if (cached) {
      return res.status(200).json(cached);
    }

    const docs = await HomeBannerVideo.find({ isActive: true })
      .sort({ displayOrder: 1, createdAt: -1 })
      .lean();

    const videos = docs.map((doc) => formatVideoResponse(doc, baseUrl));
    const payload = {
      success: true,
      count: videos.length,
      video: videos[0] || null,
      videos,
    };

    await setCache(cacheKey, payload, 60);
    return res.status(200).json(payload);
  } catch (error) {
    console.error("Get Active Home Banner Videos Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch active homepage banner video",
    });
  }
};
