import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import User from "../models/roleWiseModal/user.modal.js";
import Seller from "../models/roleWiseModal/seller.modal.js";
import Category from "../models/category.model.js";
import SubCategory from "../models/subcategory.modal.js";
import Brand from "../models/brand.modal.js";
import Product from "../models/product.model.js";
import ProductVariant from "../models/productVariant.model.js";

const slug = "randb-men-mid-blue-solid-mid-rise-skater-fit-jeans-526-2416mn003-2mid-blue";

async function ensureSeedUserSeller() {
  let user = await User.findOne({ mobile: "9999900001" }).select("_id role");
  if (!user) {
    user = await User.create({ name: "Seed Seller", email: "seed.seller@wearaah.local", mobile: "9999900001", password: await bcrypt.hash("Seed@12345", 10), role: "seller", isVerified: true, isActive: true });
  }
  let seller = await Seller.findOne({ userId: user._id }).select("_id");
  if (!seller) {
    seller = await Seller.create({ userId: user._id, shopName: "Wearaah Seed Store", businessType: "individual", yearOfExperience: "1-3", GSTIN: "08ABCDE1234F1Z5", PAN: "ABCDE1234F", aadhaarNumber: "123412341234", pickupDelivery: { street: "Seed Street", city: "Jaipur", state: "Rajasthan", pincode: "302021", country: "India" }, bankDetails: { accountHolderName: "Seed Seller", accountNumber: "123456789012", IFSC: "SBIN0000001", bankName: "SBI" }, kycStatus: "verified", kycStep: 4 });
  }
  return { user, seller };
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI);
  const { user, seller } = await ensureSeedUserSeller();
  const category = await Category.findOne({ slug: "western-wear" }) || await Category.create({ createBy: user._id, name: "Western Wear", slug: "western-wear", isActive: true, showOnHome: true, smallimage: "https://images.unsplash.com/photo-1542272604-787c3835535d?w=900&q=80&auto=format&fit=crop", bannerimage: "https://images.unsplash.com/photo-1541099649105-f69ad21f3246?w=900&q=80&auto=format&fit=crop" });
  const subCategory = await SubCategory.findOne({ slug: "mens-jeans" }) || await SubCategory.create({ categoryId: category._id, name: "Jeans", slug: "mens-jeans", smallimage: "https://images.unsplash.com/photo-1475178626620-a4d074967452?w=900&q=80&auto=format&fit=crop", bannerimage: "https://images.unsplash.com/photo-1514311548104-ae305aac4688?w=900&q=80&auto=format&fit=crop", sizeType: "numeric", wearType: "bottomwear", gender: ["Men", "Unisex"], isActive: true, attributes: {}, variantAttributes: ["size", "color"] });
  let brand = await Brand.findOne({ slug: "randb-fashion" });
  if (!brand) brand = await Brand.create({ sellerId: seller._id, name: "R&B Fashion", slug: "randb-fashion", tagline: "Everyday denim", description: "R&B Fashion denim collection", logo: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=300&q=80&auto=format&fit=crop", brandType: "own", supportEmail: "randbfashion@wearaah.local", status: "active", isActive: true, createdBy: user._id, countryOfOrigin: "India" });

  const imagesByColor = {
    "mid blue": [
      "https://images.unsplash.com/photo-1542272604-787c3835535d?w=1000&q=80&auto=format&fit=crop",
      "https://images.unsplash.com/photo-1541099649105-f69ad21f3246?w=1000&q=80&auto=format&fit=crop",
      "https://images.unsplash.com/photo-1475178626620-a4d074967452?w=1000&q=80&auto=format&fit=crop",
      "https://images.unsplash.com/photo-1514311548104-ae305aac4688?w=1000&q=80&auto=format&fit=crop"
    ],
    "dark blue": [
      "https://images.unsplash.com/photo-1511196044526-5cb3b0a8e9f8?w=1000&q=80&auto=format&fit=crop",
      "https://images.unsplash.com/photo-1582552938357-32b906df40cb?w=1000&q=80&auto=format&fit=crop",
      "https://images.unsplash.com/photo-1624378439575-d8705ad7ae80?w=1000&q=80&auto=format&fit=crop",
      "https://images.unsplash.com/photo-1604176354204-9268737828e4?w=1000&q=80&auto=format&fit=crop"
    ],
    "black": [
      "https://images.unsplash.com/photo-1511196044526-5cb3b0a8e9f8?w=1000&q=80&auto=format&fit=crop",
      "https://images.unsplash.com/photo-1475178626620-a4d074967452?w=1000&q=80&auto=format&fit=crop",
      "https://images.unsplash.com/photo-1541099649105-f69ad21f3246?w=1000&q=80&auto=format&fit=crop",
      "https://images.unsplash.com/photo-1542272604-787c3835535d?w=1000&q=80&auto=format&fit=crop"
    ]
  };

  const allImages = [...new Set(Object.values(imagesByColor).flat())];
  const productPayload = {
    sellerId: seller._id,
    brandId: brand._id,
    categoryId: category._id,
    subCategoryId: subCategory._id,
    name: "R&B Men Mid Blue Solid Mid Rise Skater Fit Jeans",
    slug,
    hsnCode: "62034200",
    description: "A mid-rise skater fit jean in mid blue with a solid finish. Made from durable cotton-blend denim for everyday comfort, featuring classic 5-pocket styling, zip fly, and a relaxed skater silhouette.",
    gender: ["Men"],
    productImage: allImages,
    sizeType: "numeric",
    sizeValue: [30,32,34,36,38],
    colorValue: ["mid blue","dark blue","black"],
    keywords: ["jeans","men jeans","skater fit","mid rise","seed:mens-jeans-detail-v1"],
    specifications: { Fit: "Skater Fit", Rise: "Mid Rise", Fabric: "Cotton Blend Denim", Occasion: "Casual", Pattern: "Solid" },
    status: "approved",
    rating: 4.4,
    totalRatings: 128,
    isNewArrival: true,
    isTopRated: true,
    isTrending: true,
    isBestSelling: true,
    saleCount: 320,
    isActive: true,
  };

  let product = await Product.findOne({ slug });
  if (!product) product = await Product.create(productPayload);
  else Object.assign(product, productPayload), await product.save();

  const sizes = ["30","32","34","36","38"];
  const colors = ["mid blue", "dark blue", "black"];
  const priceByColor = { "mid blue": { mrp: 2499, sp: 1499 }, "dark blue": { mrp: 2599, sp: 1699 }, "black": { mrp: 2699, sp: 1799 } };
  let createdVariants = 0;
  for (const color of colors) {
    for (const size of sizes) {
      const sku = `MJ-DETAIL-${color.replace(/\s+/g,'').toUpperCase()}-${size}`;
      const exists = await ProductVariant.findOne({ sku }).select('_id');
      if (exists) continue;
      await ProductVariant.create({
        productId: product._id,
        sellerId: seller._id,
        variantTitle: `${product.name} - ${color} / ${size}`,
        variantDiscription: `${color} skater fit jeans, size ${size}.`,
        size,
        color,
        pricing: { costPrice: Math.round(priceByColor[color].sp * 0.6), mrp: priceByColor[color].mrp, sellingPrice: priceByColor[color].sp, taxPercent: 5 },
        returnable: true,
        stock: 10 + (Number(size) % 7),
        sku,
        variantImages: imagesByColor[color],
        status: "approved",
        isActive: true,
      });
      createdVariants++;
    }
  }

  console.log(JSON.stringify({ productId: String(product._id), slug: product.slug, createdVariants }, null, 2));
  await mongoose.disconnect();
}

main().catch(async (e) => { console.error(e); try { await mongoose.disconnect(); } catch {} process.exit(1); });
