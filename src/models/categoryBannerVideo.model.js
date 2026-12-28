import mongoose from "mongoose";

export const ALLOWED_CLOTHING_ITEMS = [
  "Jeans",
  "Shirt",
  "T-Shirt",
  "Formal Pant",
  "Blazer",
  "Jacket",
  "Track Pant & Joggers",
  "Cargo Pant",
];

const categoryBannerVideoSchema = new mongoose.Schema(
  {
    category: {
      type: String,
      enum: ["Menswear"],
      default: "Menswear",
      required: true,
      trim: true,
    },
    clothingItem: {
      type: String,
      enum: ALLOWED_CLOTHING_ITEMS,
      required: true,
      trim: true,
      index: true,
    },
    videoUrl: {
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
    placement: {
      type: String,
      enum: ["category_page"],
      default: "category_page",
      required: true,
      trim: true,
    },
    displayOrder: {
      type: Number,
      default: 0,
    },
    startDate: {
      type: Date,
      default: null,
    },
    endDate: {
      type: Date,
      default: null,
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

categoryBannerVideoSchema.index({
  isActive: 1,
  clothingItem: 1,
  displayOrder: 1,
  createdAt: -1,
});
categoryBannerVideoSchema.index({ startDate: 1, endDate: 1 });

const CategoryBannerVideo = mongoose.model(
  "CategoryBannerVideo",
  categoryBannerVideoSchema
);

export default CategoryBannerVideo;
