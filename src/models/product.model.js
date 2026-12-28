
import mongoose from "mongoose";

const productSchema = new mongoose.Schema(
  {
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Seller",
      required: true,
    },
    brandId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Brand",
      required: true,
    },
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      required: true,
    },
    subCategoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SubCategory",
      required: true,
    },
    name: {
      type: String,
      required: true,
    },
    slug: {
      type: String,
      unique: true,
    },

    hsnCode: { type: String, required: true },

    description: {
      type: String,
      required: true,
      minlength: 20,
      maxlength: 2000,
    },
    gender: {
      type: [String],
      enum: ["Men", "Women", "Boys", "Girls", "Kids", "Unisex"],
      required: true,
      index: true,
    },
    defaultVariantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ProductVariant",
    },
    lowStockThreshold: {
      type: Number,
      default: 10,
      min: 0,
    },
    totalStock: {
      type: Number,
      default: 0,
      min: 0,
    },
    lowStockAlertActive: { type: Boolean, default: false, select: false },
    lowStockAlertCycle: { type: Number, default: 0, select: false },
    outOfStockAlertActive: { type: Boolean, default: false, select: false },
    outOfStockAlertCycle: { type: Number, default: 0, select: false },
    countryOfOrigin: {
      type: String,
      default: "india",
    },
    productImage: [String],

    // Product Video
    productVideo: {
      url: {
        type: String,
        default: "",
      },
      publicId: {
        type: String,
        default: "",
      },
      originalName: {
        type: String,
        default: "",
      },
      uploadedAt: {
        type: Date,
        default: null,
      },
    },

    colorVariants: [
      {
        colorName: { type: String, required: true, trim: true },
        colorCode: { type: String, required: true, trim: true },
        isDefault: { type: Boolean, default: false },
        images: [
          {
            url: { type: String, required: true },
            isPrimary: { type: Boolean, default: false },
            position: { type: Number, default: 1 },
          },
        ],
      },
    ],

    sizeType: {
      type: String,
      enum: ["alpha", "numeric", "free"],
    },
    sizeValue: {
      type: Array,
      default: [],
    },
    colorValue: {
      type: Array,
      default: [],
    },
    keywords: {
      type: [String],
      default: [],
      index: true,
    },
    manufacturerDetails: {
      name: String,
      address: String,
    },

    status: {
      type: String,
      enum: ["draft", "pending", "approved", "rejected"],
      default: "pending",
    },

    isNewVariantAdd: {
      type: Boolean,
      default: false,
    },
    specifications: {
      type: Map,
      of: String,
    },

    trend: { type: String, trim: true, default: "" },
    collectionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Collection",
      default: null,
      index: true,
    },
    collectionName: { type: String, trim: true, default: "" },
    print: { type: String, trim: true, default: "" },
    fit: { type: String, trim: true, default: "" },
    fabric: { type: String, trim: true, default: "" },
    occasion: { type: String, trim: true, default: "" },
    pattern: { type: String, trim: true, default: "" },
    packageWeight: { type: String, trim: true, default: "" },
    careInstruction: { type: String, trim: true, default: "" },
    moreInfo: { type: String, trim: true, default: "" },

    isdeliveryFree: {
      type: Boolean,
      default: true,
    },

    returnPolicyDays: {
      type: Number,
      default: 7,
    },
    rating: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    totalRatings: {
      type: Number,
      default: 0,
    },
    isNewArrival: {
      type: Boolean,
      default: true,
    },
    isTopRated: {
      type: Boolean,
      default: false,
    },
    isTrending: {
      type: Boolean,
      default: false,
    },
    isBestSelling: {
      type: Boolean,
      default: false,
    },
    isTopCategory: {
      type: Boolean,
      default: false,
    },
    isFiftyPercentDiscount: {
      type: Boolean,
      default: false,
    },
    saleCount: {
      type: Number,
      default: 0,
    },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

productSchema.index({ categoryId: 1, subCategoryId: 1, brandId: 1 });
productSchema.index({ sellerId: 1 });
productSchema.index({ name: "text", description: "text", keywords: "text" });
productSchema.index({ rating: -1 });
productSchema.index({ isActive: 1, createdAt: -1, _id: -1 });
productSchema.index({ isActive: 1, status: 1, "productVideo.uploadedAt": -1 });
productSchema.index({ isActive: 1, categoryId: 1, createdAt: -1 });
productSchema.index({ isActive: 1, subCategoryId: 1, createdAt: -1 });
productSchema.index({ isActive: 1, isTrending: 1, createdAt: -1 });
productSchema.index({ isActive: 1, isNewArrival: 1, createdAt: -1 });

export default mongoose.model("Product", productSchema);
