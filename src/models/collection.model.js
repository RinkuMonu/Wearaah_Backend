import mongoose from "mongoose";
import slugify from "slugify";

const collectionSchema = new mongoose.Schema(
  {
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    slug: {
      type: String,
      unique: true,
      lowercase: true,
    },
    description: {
      type: String,
      default: "",
      trim: true,
    },
    season: {
      type: String,
      enum: ["summer", "winter", "all"],
      default: "all",
      index: true,
    },
    image: {
      type: String,
      default: "/uploads/collection-placeholder.png",
    },
    displayOrder: {
      type: Number,
      default: 0,
    },
    showOnHome: {
      type: Boolean,
      default: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  { timestamps: true }
);

collectionSchema.pre("validate", function (next) {
  if (this.isModified("name") || !this.slug) {
    this.slug = slugify(this.name || "", {
      lower: true,
      strict: true,
      trim: true,
    });
  }
  next();
});

export default mongoose.model("Collection", collectionSchema);
