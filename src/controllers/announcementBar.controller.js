import AnnouncementBar from "../models/announcementBar.model.js";

const DEFAULT_ITEMS = [
  {
    text: "DISCOVER THE LATEST MEN'S COLLECTION",
    to: "/shop-the-look",
    isActive: true,
  },
  {
    text: "UPGRADE YOUR STYLE WITH WEARAAH",
    to: "/mens",
    isActive: true,
  },
  {
    text: "BUY JEANS ONLY ₹2599",
    to: "/mens?category=jeans",
    isActive: true,
  },
];

async function getOrCreateDoc() {
  let doc = await AnnouncementBar.findOne().sort({ updatedAt: -1 });
  if (!doc) {
    doc = await AnnouncementBar.create({
      isEnabled: true,
      items: DEFAULT_ITEMS,
    });
  }
  return doc;
}

export const getPublicAnnouncements = async (_req, res) => {
  try {
    const doc = await getOrCreateDoc();
    const activeItems = doc.isEnabled
      ? doc.items.filter((item) => item.isActive !== false && item.text?.trim())
      : [];

    return res.status(200).json({
      success: true,
      isEnabled: doc.isEnabled,
      items: activeItems,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to load announcement bar",
    });
  }
};

export const getAdminAnnouncements = async (_req, res) => {
  try {
    const doc = await getOrCreateDoc();
    return res.status(200).json({
      success: true,
      announcementBar: doc,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to load admin announcement bar",
    });
  }
};

export const upsertAnnouncements = async (req, res) => {
  try {
    const { isEnabled = true, items } = req.body ?? {};
    if (!Array.isArray(items)) {
      return res.status(400).json({
        success: false,
        message: "items array is required",
      });
    }

    const sanitizedItems = items
      .map((item) => ({
        text: String(item?.text || "").trim(),
        to: String(item?.to || "/mens").trim() || "/mens",
        isActive: item?.isActive !== false,
      }))
      .filter((item) => item.text.length > 0);

    let doc = await AnnouncementBar.findOne().sort({ updatedAt: -1 });
    if (!doc) {
      doc = await AnnouncementBar.create({
        isEnabled: Boolean(isEnabled),
        items: sanitizedItems,
      });
    } else {
      doc.isEnabled = Boolean(isEnabled);
      doc.items = sanitizedItems;
      await doc.save();
    }

    return res.status(200).json({
      success: true,
      message: "Announcement bar updated successfully",
      announcementBar: doc,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to save announcement bar",
    });
  }
};
