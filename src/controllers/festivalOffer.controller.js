import FestivalOffer from "../models/festivalOffer.model.js";

async function ensureOfferExists() {
  let offer = await FestivalOffer.findOne().sort({ updatedAt: -1 });
  if (!offer) {
    offer = await FestivalOffer.create({});
  }
  return offer;
}

// Public: GET /api/festival-offer
export const getPublicFestivalOffer = async (_req, res) => {
  try {
    const offer = await ensureOfferExists();

    if (!offer.isActive) {
      return res.status(200).json({
        success: true,
        offer: null,
      });
    }

    return res.status(200).json({
      success: true,
      offer,
    });
  } catch (error) {
    console.error("Get Public Festival Offer Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch festival offer",
    });
  }
};

// Admin: GET /api/festival-offer/admin
export const getAdminFestivalOffer = async (_req, res) => {
  try {
    const offer = await ensureOfferExists();
    return res.status(200).json({
      success: true,
      offer,
    });
  } catch (error) {
    console.error("Get Admin Festival Offer Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch festival offer",
    });
  }
};

// Admin: PUT / POST /api/festival-offer
export const upsertFestivalOffer = async (req, res) => {
  try {
    const {
      badgeText,
      title,
      description,
      ctaText,
      ctaLink,
      accentColor,
      backgroundColor,
      backgroundImage,
      placement,
      endDate,
      isActive,
    } = req.body;

    if (title !== undefined && !String(title).trim()) {
      return res.status(400).json({
        success: false,
        message: "Festival offer title is required",
      });
    }

    const offer = await ensureOfferExists();

    if (badgeText !== undefined) offer.badgeText = String(badgeText).trim();
    if (title !== undefined) offer.title = String(title).trim();
    if (description !== undefined) offer.description = String(description).trim();
    if (ctaText !== undefined) offer.ctaText = String(ctaText).trim();
    if (ctaLink !== undefined) offer.ctaLink = String(ctaLink).trim();
    if (accentColor !== undefined) offer.accentColor = String(accentColor).trim() || "#ED1C24";
    if (backgroundColor !== undefined) offer.backgroundColor = String(backgroundColor).trim() || "#000000";
    if (placement !== undefined && String(placement).trim()) {
      offer.placement = String(placement).trim();
    }

    if (req.file) {
      offer.backgroundImage = `/uploads/${req.file.filename}`;
    } else if (backgroundImage !== undefined) {
      offer.backgroundImage = String(backgroundImage).trim();
    }

    if (endDate !== undefined && endDate !== "") {
      const parsed = new Date(endDate);
      if (Number.isNaN(parsed.getTime())) {
        return res.status(400).json({
          success: false,
          message: "Invalid end date",
        });
      }
      offer.endDate = parsed;
    }

    if (isActive !== undefined) {
      offer.isActive = isActive === true || isActive === "true";
    }

    offer.updatedBy = req.user?._id || req.user?.id || null;
    await offer.save();

    return res.status(200).json({
      success: true,
      message: "Festival offer updated successfully",
      offer,
    });
  } catch (error) {
    console.error("Upsert Festival Offer Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to save festival offer",
    });
  }
};
