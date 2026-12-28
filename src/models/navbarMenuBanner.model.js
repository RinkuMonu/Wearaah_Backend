import mongoose from "mongoose";

export const ALLOWED_MENU_TYPES = [
  "mens",
  "new_arrivals",
  "sale",
  "combos",
];

export const ALLOWED_MEDIA_TYPES = ["image", "video"];

const navbarMenuBannerSchema = new mongoose.Schema(
  {
    menuType: {
      type: String,
      required: true,
      unique: true,
      enum: ALLOWED_MENU_TYPES,
      trim: true,
    },
    mediaType: {
      type: String,
      enum: ALLOWED_MEDIA_TYPES,
      required: true,
    },
    mediaUrl: {
      type: String,
      required: true,
      trim: true,
    },
    publicId: {
      type: String,
      required: true,
      trim: true,
    },
    originalName: {
      type: String,
      trim: true,
      default: "",
    },
    mimeType: {
      type: String,
      trim: true,
      default: "",
    },
    fileSize: {
      type: Number,
      default: 0,
      min: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

navbarMenuBannerSchema.index({ isActive: 1, menuType: 1 });

const NavbarMenuBanner = mongoose.model(
  "NavbarMenuBanner",
  navbarMenuBannerSchema
);

export default NavbarMenuBanner;
