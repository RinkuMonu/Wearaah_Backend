import mongoose from "mongoose";

const homeBannerVideoSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      trim: true,
      default: "",
      maxlength: 160,
    },
    subtitle: {
      type: String,
      trim: true,
      default: "",
      maxlength: 300,
    },
    ctaText: {
      type: String,
      trim: true,
      default: "",
      maxlength: 80,
    },
    ctaLink: {
      type: String,
      trim: true,
      default: "",
      maxlength: 300,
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
    displayOrder: {
      type: Number,
      default: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

homeBannerVideoSchema.index({ isActive: 1, displayOrder: 1, createdAt: -1 });

const HomeBannerVideo = mongoose.model("HomeBannerVideo", homeBannerVideoSchema);

export default HomeBannerVideo;
