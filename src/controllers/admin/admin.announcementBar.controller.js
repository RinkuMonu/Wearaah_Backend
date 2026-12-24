import AnnouncementBar from "../../models/announcementBar.model.js";
import { getCache, setCache, invalidateCachePrefix } from "../../utils/cache.js";

const CACHE_PREFIX = "announcement-bar:";
const SINGLETON_KEY = "default";

const parseBoolean = (value, fallback) => {
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  return fallback;
};

export const isValidAnnouncementLink = (rawLink) => {
  if (typeof rawLink !== "string") return false;
  const link = rawLink.trim();
  if (!link || /\s/.test(link)) return false;

  // Internal route path: must start with single "/" (not "//")
  if (link.startsWith("/")) {
    if (link.startsWith("//")) return false;
    try {
      const parsed = new URL(link, "https://wearaah.com");
      return parsed.pathname.startsWith("/");
    } catch {
      return false;
    }
  }

  // External URL: must be http:// or https:// with valid hostname
  try {
    const parsed = new URL(link);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      Boolean(parsed.hostname) &&
      parsed.hostname.includes(".")
    );
  } catch {
    return false;
  }
};

const validateAndNormalizeMessages = (rawMessages) => {
  if (!Array.isArray(rawMessages)) {
    return { error: "messages must be an array" };
  }

  const normalized = [];

  for (let i = 0; i < rawMessages.length; i++) {
    const item = rawMessages[i];
    if (!item || typeof item !== "object") {
      return { error: `Message at index ${i} must be an object` };
    }

    const text = String(item.text ?? "").trim();
    if (!text) {
      return { error: `Announcement text at index ${i} cannot be empty` };
    }

    const link = String(item.link ?? item.to ?? "").trim();
    if (!link) {
      return { error: `Connected link at index ${i} cannot be empty` };
    }

    if (!isValidAnnouncementLink(link)) {
      return {
        error: `Invalid link at index ${i}: "${link}". Provide a valid internal path (e.g. /mens) or http(s) URL`,
      };
    }

    const isActive = parseBoolean(item.isActive, null);
    if (item.isActive !== undefined && isActive === null) {
      return { error: `isActive at index ${i} must be a boolean` };
    }

    const orderNum =
      item.order !== undefined && item.order !== null && item.order !== ""
        ? Number(item.order)
        : i + 1;

    if (!Number.isFinite(orderNum)) {
      return { error: `order at index ${i} must be a valid number` };
    }

    normalized.push({
      ...(item._id ? { _id: item._id } : {}),
      text,
      link,
      isActive: isActive ?? true,
      order: orderNum,
    });
  }

  normalized.sort((a, b) => a.order - b.order);
  return { messages: normalized };
};

// 1. ADMIN: GET CURRENT ANNOUNCEMENT BAR CONFIGURATION
export const getAdminAnnouncementBar = async (_req, res) => {
  try {
    const doc = await AnnouncementBar.findOne({ singletonKey: SINGLETON_KEY })
      .populate("createdBy", "name email")
      .lean();

    if (!doc) {
      return res.status(200).json({
        success: true,
        isVisible: true,
        messages: [],
        announcementBar: {
          isVisible: true,
          messages: [],
        },
      });
    }

    const sortedMessages = [...(doc.messages || [])].sort(
      (a, b) => (Number(a.order) || 0) - (Number(b.order) || 0)
    );

    return res.status(200).json({
      success: true,
      isVisible: Boolean(doc.isVisible),
      messages: sortedMessages,
      announcementBar: {
        ...doc,
        messages: sortedMessages,
      },
    });
  } catch (error) {
    console.error("Get Admin Announcement Bar Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch announcement bar configuration",
    });
  }
};

// 2. ADMIN: SAVE & PUBLISH ANNOUNCEMENT BAR CONFIGURATION (SINGLETON UPSERT)
export const upsertAnnouncementBar = async (req, res) => {
  try {
    const { messages: rawMessages, isVisible: rawIsVisible } = req.body || {};

    if (rawMessages === undefined) {
      return res.status(400).json({
        success: false,
        message: "messages array is required",
      });
    }

    const { messages, error } = validateAndNormalizeMessages(rawMessages);
    if (error) {
      return res.status(400).json({
        success: false,
        message: error,
      });
    }

    let isVisibleUpdate;
    if (rawIsVisible !== undefined) {
      const parsed = parseBoolean(rawIsVisible, null);
      if (parsed === null) {
        return res.status(400).json({
          success: false,
          message: "isVisible must be true or false",
        });
      }
      isVisibleUpdate = parsed;
    }

    const updateDoc = {
      $set: {
        messages,
        ...(isVisibleUpdate !== undefined ? { isVisible: isVisibleUpdate } : {}),
      },
      $setOnInsert: {
        singletonKey: SINGLETON_KEY,
        createdBy: req.user?._id || req.user?.id || null,
        ...(isVisibleUpdate === undefined ? { isVisible: true } : {}),
      },
    };

    const saved = await AnnouncementBar.findOneAndUpdate(
      { singletonKey: SINGLETON_KEY },
      updateDoc,
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    ).lean();

    await invalidateCachePrefix(CACHE_PREFIX);

    const sortedMessages = [...(saved.messages || [])].sort(
      (a, b) => (Number(a.order) || 0) - (Number(b.order) || 0)
    );

    return res.status(200).json({
      success: true,
      message: "Announcement bar configuration saved and published",
      isVisible: Boolean(saved.isVisible),
      messages: sortedMessages,
      announcementBar: {
        ...saved,
        messages: sortedMessages,
      },
    });
  } catch (error) {
    console.error("Upsert Announcement Bar Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to save announcement bar configuration",
    });
  }
};

// 3. ADMIN: ENABLE / DISABLE ANNOUNCEMENT BAR VISIBILITY
export const updateAnnouncementBarStatus = async (req, res) => {
  try {
    const parsedVisibility = parseBoolean(req.body?.isVisible, null);
    if (parsedVisibility === null) {
      return res.status(400).json({
        success: false,
        message: "isVisible must be true or false",
      });
    }

    const updated = await AnnouncementBar.findOneAndUpdate(
      { singletonKey: SINGLETON_KEY },
      {
        $set: { isVisible: parsedVisibility },
        $setOnInsert: {
          singletonKey: SINGLETON_KEY,
          messages: [],
          createdBy: req.user?._id || req.user?.id || null,
        },
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    ).lean();

    await invalidateCachePrefix(CACHE_PREFIX);

    return res.status(200).json({
      success: true,
      message: `Announcement bar ${parsedVisibility ? "enabled" : "disabled"} successfully`,
      isVisible: Boolean(updated.isVisible),
      announcementBar: updated,
    });
  } catch (error) {
    console.error("Update Announcement Bar Status Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to update announcement bar status",
    });
  }
};

// 4. PUBLIC: GET ACTIVE ANNOUNCEMENT BAR MESSAGES FOR STOREFRONT
export const getPublicAnnouncementBar = async (_req, res) => {
  try {
    const cacheKey = `${CACHE_PREFIX}public`;
    const cached = await getCache(cacheKey);
    if (cached) {
      return res.status(200).json(cached);
    }

    const doc = await AnnouncementBar.findOne({ singletonKey: SINGLETON_KEY })
      .select("messages isVisible -_id")
      .lean();

    if (!doc) {
      const emptyPayload = {
        success: true,
        isVisible: false,
        count: 0,
        messages: [],
      };
      await setCache(cacheKey, emptyPayload, 60);
      return res.status(200).json(emptyPayload);
    }

    const activeMessages = (doc.messages || [])
      .filter((m) => m.isActive === true)
      .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))
      .map((m) => ({
        _id: m._id,
        text: m.text,
        link: m.link,
        order: m.order,
      }));

    const payload = {
      success: true,
      isVisible: Boolean(doc.isVisible),
      count: activeMessages.length,
      messages: activeMessages,
    };

    await setCache(cacheKey, payload, 60);
    return res.status(200).json(payload);
  } catch (error) {
    console.error("Get Public Announcement Bar Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch announcement bar",
    });
  }
};
