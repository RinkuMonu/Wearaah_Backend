import mongoose from "mongoose";

const festivalOfferSchema = new mongoose.Schema(
  {
    badgeText: {
      type: String,
      trim: true,
      default: "FLASH DEAL ENDS SOON",
    },
    title: {
      type: String,
      required: true,
      trim: true,
      default: "BLACK FRIDAY",
    },
    description: {
      type: String,
      trim: true,
      default:
        "Don't miss an additional 10% off your order when you spend ₹500 or more",
    },
    ctaText: {
      type: String,
      trim: true,
      default: "Shop Black Friday Deals",
    },
    ctaLink: {
      type: String,
      trim: true,
      default: "/productlist?category=sale",
    },
    accentColor: {
      type: String,
      trim: true,
      default: "#ED1C24",
    },
    backgroundColor: {
      type: String,
      trim: true,
      default: "#000000",
    },
    backgroundImage: {
      type: String,
      trim: true,
      default: "/images/31.webp",
    },
    placement: {
      type: String,
      enum: [
        "after-hero",
        "after-categories-strip",
        "after-top-products",
        "after-top-categories",
        "after-trending",
        "after-popular",
        "after-joggers",
        "after-hoodies",
        "after-trousers",
        "after-blazers",
        "after-shirts",
        "before-faq",
      ],
      default: "after-joggers",
    },
    endDate: {
      type: Date,
      default: () => new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

const FestivalOffer = mongoose.model("FestivalOffer", festivalOfferSchema);

export default FestivalOffer;
