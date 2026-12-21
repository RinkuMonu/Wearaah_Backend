
import mongoose from "mongoose";

const bannerSchema = new mongoose.Schema(
  {
    bannerName: {
      type: String,
      required: true,
      trim: true,
    },
    description: { type: String, trim: true },

    deviceType: {
      type: String,
      enum: ["mobile", "desktop", "both"],
      default: "both",
      index: true,
    },

    images: {
      type: String,
      required: true,
    },

    position: {
      type: String,
      enum: [
        // New unique placements
        "homepage-top",
        "homepage-promo",
        "homepage-middle",
        "homepage-bottom",
        "category-page",
        "sale-promo",
        "login-banner",

        // Existing legacy placements
        "summer-sale",
        "delivery",
        "sidebar",
        "footer",
        "custom",

        // Navbar placements
        "navbar-mens",
        "navbar-new-arrivals",
        "navbar-sale",
      ],
      default: "homepage-top",
      index: true,
    },

    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      default: null,
      index: true,
    },

    subcategory: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SubCategory",
      default: null,
      index: true,
    },

    redirectType: {
      type: String,
      enum: ["category", "subcategory", "product", "brand", "external", "none"],
      default: "none",
    },

    ctaText: { type: String, trim: true },
    ctaLink: { type: String, trim: true, default: "" },
    heading: { type: String, trim: true, default: "" },
    subheading: { type: String, trim: true, default: "" },
    hideOverlayContent: { type: Boolean, default: false },
    displayOrder: { type: Number, default: 0, index: true },
    startDate: { type: Date, default: null },
    endDate: { type: Date, default: null },

    targetGender: {
      type: String,
      enum: ["men", "women", "kids", "unisex", "all"],
      default: "all",
    },

    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },

    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  },
  { timestamps: true }
);

bannerSchema.index({ isActive: 1, position: 1, deviceType: 1, displayOrder: 1, createdAt: -1 });

const Banner = mongoose.model("Banner", bannerSchema);

export default Banner;
