import mongoose from "mongoose";
import NavbarMenuBanner, {
  ALLOWED_MENU_TYPES,
} from "../../models/navbarMenuBanner.model.js";
import { deleteLocalFile } from "../../config/multer.js";
import { getCache, setCache, invalidateCachePrefix } from "../../utils/cache.js";

const CACHE_PREFIX = "navbar-menu-banner:";
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);
const ALLOWED_IMAGE_EXT = /\.(jpg|jpeg|png|webp)$/i;

const ALLOWED_VIDEO_MIMES = new Set([
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-m4v",
]);
const ALLOWED_VIDEO_EXT = /\.(mp4|mov|webm|m4v)$/i;

const parseBoolean = (value, fallback) => {
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  return fallback;
};

export const detectNavbarMediaType = (file) => {
  if (!file) return null;
  const mime = String(file.mimetype || "").toLowerCase();
  const name = String(file.originalname || "");

  if (ALLOWED_IMAGE_MIMES.has(mime) || ALLOWED_IMAGE_EXT.test(name)) {
    return "image";
  }
  if (ALLOWED_VIDEO_MIMES.has(mime) || ALLOWED_VIDEO_EXT.test(name)) {
    return "video";
  }
  return null;
};

const cleanupFile = (file) => {
  if (file?.filename) {
    deleteLocalFile(`uploads/${file.filename}`);
  }
};

// 1. ADMIN: GET ALL NAVBAR MENU BANNERS (ALL 4 SLOTS, INCLUDING INACTIVE)
export const getAllNavbarMenuBanners = async (_req, res) => {
  try {
    const banners = await NavbarMenuBanner.find()
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      count: banners.length,
      banners,
    });
  } catch (error) {
    console.error("Get All Navbar Menu Banners Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch navbar menu banners",
    });
  }
};

// 2. ADMIN: GET SINGLE NAVBAR MENU BANNER BY ID
export const getNavbarMenuBannerById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid navbar menu banner ID",
      });
    }

    const banner = await NavbarMenuBanner.findById(id).lean();
    if (!banner) {
      return res.status(404).json({
        success: false,
        message: "Navbar menu banner not found",
      });
    }

    return res.status(200).json({
      success: true,
      banner,
    });
  } catch (error) {
    console.error("Get Navbar Menu Banner By ID Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch navbar menu banner",
    });
  }
};

// 3. ADMIN: CREATE NAVBAR MENU BANNER (IMAGE OR VIDEO)
export const createNavbarMenuBanner = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please upload an image or video file in the 'media' field",
      });
    }

    const mediaType = detectNavbarMediaType(req.file);
    if (!mediaType) {
      cleanupFile(req.file);
      return res.status(400).json({
        success: false,
        message:
          "Unsupported file format. Allowed images: JPG, JPEG, PNG, WEBP. Allowed videos: MP4, MOV, WEBM, M4V",
      });
    }

    if (mediaType === "image" && Number(req.file.size || 0) > MAX_IMAGE_BYTES) {
      cleanupFile(req.file);
      return res.status(400).json({
        success: false,
        message: "Image size must not exceed 10MB",
      });
    }

    const menuType = String(req.body?.menuType || "").trim();
    if (!menuType || !ALLOWED_MENU_TYPES.includes(menuType)) {
      cleanupFile(req.file);
      return res.status(400).json({
        success: false,
        message: `Invalid menuType. Allowed values: ${ALLOWED_MENU_TYPES.join(", ")}`,
      });
    }

    const existing = await NavbarMenuBanner.findOne({ menuType })
      .select("_id")
      .lean();
    if (existing) {
      cleanupFile(req.file);
      return res.status(409).json({
        success: false,
        message: `A media banner already exists for menuType '${menuType}'. Use media replacement instead.`,
      });
    }

    const banner = await NavbarMenuBanner.create({
      menuType,
      mediaType,
      mediaUrl: `/uploads/${req.file.filename}`,
      publicId: req.file.filename,
      originalName: req.file.originalname || "",
      mimeType: req.file.mimetype || "",
      fileSize: Number(req.file.size || 0),
      isActive: parseBoolean(req.body?.isActive, true),
      createdBy: req.user?._id || req.user?.id || null,
    });

    await invalidateCachePrefix(CACHE_PREFIX);

    return res.status(201).json({
      success: true,
      message: "Navbar menu banner created successfully",
      banner,
    });
  } catch (error) {
    cleanupFile(req.file);
    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "A media banner already exists for this menuType",
      });
    }
    console.error("Create Navbar Menu Banner Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to create navbar menu banner",
    });
  }
};

// 4. ADMIN: UPDATE METADATA
export const updateNavbarMenuBanner = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid navbar menu banner ID",
      });
    }

    const banner = await NavbarMenuBanner.findById(id);
    if (!banner) {
      return res.status(404).json({
        success: false,
        message: "Navbar menu banner not found",
      });
    }

    if (req.body?.menuType !== undefined) {
      const nextMenuType = String(req.body.menuType).trim();
      if (!ALLOWED_MENU_TYPES.includes(nextMenuType)) {
        return res.status(400).json({
          success: false,
          message: `Invalid menuType. Allowed values: ${ALLOWED_MENU_TYPES.join(", ")}`,
        });
      }
      if (nextMenuType !== banner.menuType) {
        const dup = await NavbarMenuBanner.findOne({
          menuType: nextMenuType,
          _id: { $ne: banner._id },
        })
          .select("_id")
          .lean();
        if (dup) {
          return res.status(409).json({
            success: false,
            message: `Another banner already exists for menuType '${nextMenuType}'`,
          });
        }
        banner.menuType = nextMenuType;
      }
    }

    if (req.body?.isActive !== undefined) {
      const parsed = parseBoolean(req.body.isActive, null);
      if (parsed === null) {
        return res.status(400).json({
          success: false,
          message: "isActive must be true or false",
        });
      }
      banner.isActive = parsed;
    }

    await banner.save();
    await invalidateCachePrefix(CACHE_PREFIX);

    return res.status(200).json({
      success: true,
      message: "Navbar menu banner updated successfully",
      banner,
    });
  } catch (error) {
    console.error("Update Navbar Menu Banner Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to update navbar menu banner",
    });
  }
};

// 5. ADMIN: REPLACE EXISTING IMAGE OR VIDEO WITH NEW IMAGE OR VIDEO
export const replaceNavbarMenuBannerMedia = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      cleanupFile(req.file);
      return res.status(400).json({
        success: false,
        message: "Invalid navbar menu banner ID",
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please upload a replacement image or video in the 'media' field",
      });
    }

    const mediaType = detectNavbarMediaType(req.file);
    if (!mediaType) {
      cleanupFile(req.file);
      return res.status(400).json({
        success: false,
        message:
          "Unsupported file format. Allowed images: JPG, JPEG, PNG, WEBP. Allowed videos: MP4, MOV, WEBM, M4V",
      });
    }

    if (mediaType === "image" && Number(req.file.size || 0) > MAX_IMAGE_BYTES) {
      cleanupFile(req.file);
      return res.status(400).json({
        success: false,
        message: "Image size must not exceed 10MB",
      });
    }

    const banner = await NavbarMenuBanner.findById(id);
    if (!banner) {
      cleanupFile(req.file);
      return res.status(404).json({
        success: false,
        message: "Navbar menu banner not found",
      });
    }

    const oldPublicId = banner.publicId;

    banner.mediaType = mediaType;
    banner.mediaUrl = `/uploads/${req.file.filename}`;
    banner.publicId = req.file.filename;
    banner.originalName = req.file.originalname || "";
    banner.mimeType = req.file.mimetype || "";
    banner.fileSize = Number(req.file.size || 0);

    await banner.save();

    if (oldPublicId && oldPublicId !== banner.publicId) {
      deleteLocalFile(`uploads/${oldPublicId}`);
    }

    await invalidateCachePrefix(CACHE_PREFIX);

    return res.status(200).json({
      success: true,
      message: "Navbar menu banner media replaced successfully",
      banner,
    });
  } catch (error) {
    cleanupFile(req.file);
    console.error("Replace Navbar Menu Banner Media Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to replace navbar menu banner media",
    });
  }
};

// 6. ADMIN: ENABLE / DISABLE SLOT
export const updateNavbarMenuBannerStatus = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid navbar menu banner ID",
      });
    }

    const parsedStatus = parseBoolean(req.body?.isActive, null);
    if (parsedStatus === null) {
      return res.status(400).json({
        success: false,
        message: "isActive must be true or false",
      });
    }

    const banner = await NavbarMenuBanner.findByIdAndUpdate(
      id,
      { isActive: parsedStatus },
      { new: true, runValidators: true }
    );

    if (!banner) {
      return res.status(404).json({
        success: false,
        message: "Navbar menu banner not found",
      });
    }

    await invalidateCachePrefix(CACHE_PREFIX);

    return res.status(200).json({
      success: true,
      message: `Navbar menu banner ${parsedStatus ? "activated" : "deactivated"} successfully`,
      banner,
    });
  } catch (error) {
    console.error("Update Navbar Menu Banner Status Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to update navbar menu banner status",
    });
  }
};

// 7. ADMIN: DELETE RECORD AND ASSOCIATED MEDIA FILE
export const deleteNavbarMenuBanner = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid navbar menu banner ID",
      });
    }

    const banner = await NavbarMenuBanner.findByIdAndDelete(id);
    if (!banner) {
      return res.status(404).json({
        success: false,
        message: "Navbar menu banner not found",
      });
    }

    if (banner.publicId) {
      deleteLocalFile(`uploads/${banner.publicId}`);
    }

    await invalidateCachePrefix(CACHE_PREFIX);

    return res.status(200).json({
      success: true,
      message: "Navbar menu banner deleted successfully",
    });
  } catch (error) {
    console.error("Delete Navbar Menu Banner Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to delete navbar menu banner",
    });
  }
};

// 8. PUBLIC: GET ALL ACTIVE NAVBAR MENU BANNERS
export const getPublicNavbarMenuBanners = async (_req, res) => {
  try {
    const cacheKey = `${CACHE_PREFIX}public`;
    const cached = await getCache(cacheKey);
    if (cached) {
      return res.status(200).json(cached);
    }

    const docs = await NavbarMenuBanner.find({ isActive: true })
      .select("menuType mediaType mediaUrl isActive -_id")
      .lean();

    const orderMap = new Map(
      ALLOWED_MENU_TYPES.map((type, idx) => [type, idx])
    );
    const banners = docs.sort(
      (a, b) => (orderMap.get(a.menuType) ?? 99) - (orderMap.get(b.menuType) ?? 99)
    );

    const payload = {
      success: true,
      count: banners.length,
      banners,
    };

    await setCache(cacheKey, payload, 60);
    return res.status(200).json(payload);
  } catch (error) {
    console.error("Get Public Navbar Menu Banners Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch navbar menu banners",
    });
  }
};
