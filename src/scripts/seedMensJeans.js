import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import User from "../models/roleWiseModal/user.modal.js";
import Seller from "../models/roleWiseModal/seller.modal.js";
import Category from "../models/category.model.js";
import SubCategory from "../models/subcategory.modal.js";
import Brand from "../models/brand.modal.js";
import Product from "../models/product.model.js";
import ProductVariant from "../models/productVariant.model.js";

const SEED_TAG = "seed:mens-jeans-v1";

const imagePool = [
  "https://images.unsplash.com/photo-1542272604-787c3835535d?w=900&q=80&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1541099649105-f69ad21f3246?w=900&q=80&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1475178626620-a4d074967452?w=900&q=80&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1514311548104-ae305aac4688?w=900&q=80&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1624378439575-d8705ad7ae80?w=900&q=80&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1582552938357-32b906df40cb?w=900&q=80&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1604176354204-9268737828e4?w=900&q=80&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1511196044526-5cb3b0a8e9f8?w=900&q=80&auto=format&fit=crop"
];

const brandDefs = [
  { name: "Levi's", tagline: "Iconic denim", logo: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=300&q=80&auto=format&fit=crop" },
  { name: "Wrangler", tagline: "Rugged everyday jeans", logo: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=300&q=80&auto=format&fit=crop" },
  { name: "Lee", tagline: "Classic fits", logo: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=300&q=80&auto=format&fit=crop" },
  { name: "Pepe Jeans", tagline: "Modern denim", logo: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=300&q=80&auto=format&fit=crop" }
];

const colorMap = {
  Blue: "#1D4ED8",
  Black: "#111827",
  "Light Blue": "#60A5FA",
  Grey: "#6B7280",
  Navy: "#1E3A8A"
};

const productsDef = [
  { n: "Men Slim Fit Mid Rise Stretch Jeans", b: "Levi's", mrp: 2999, sp: 1799, colors: ["Blue", "Black"], sizes: ["30","32","34","36"], fit: "Slim", discount: 40, arrival: true },
  { n: "Men Regular Fit Dark Wash Jeans", b: "Wrangler", mrp: 2599, sp: 1699, colors: ["Navy", "Black"], sizes: ["30","32","34","36","38"], fit: "Regular", discount: 35, arrival: false },
  { n: "Men Tapered Fit Light Blue Jeans", b: "Lee", mrp: 2799, sp: 1959, colors: ["Light Blue", "Blue"], sizes: ["30","32","34","36"], fit: "Tapered", discount: 30, arrival: true },
  { n: "Men Skinny Fit Stretchable Jeans", b: "Pepe Jeans", mrp: 3199, sp: 1919, colors: ["Black", "Grey"], sizes: ["28","30","32","34","36"], fit: "Skinny", discount: 40, arrival: true },
  { n: "Men Straight Fit Classic Blue Jeans", b: "Levi's", mrp: 2899, sp: 2174, colors: ["Blue", "Navy"], sizes: ["30","32","34","36","38"], fit: "Straight", discount: 25, arrival: false },
  { n: "Men Relaxed Fit Comfort Jeans", b: "Wrangler", mrp: 2499, sp: 1749, colors: ["Blue", "Grey"], sizes: ["32","34","36","38","40"], fit: "Relaxed", discount: 30, arrival: false },
  { n: "Men Slim Fit Washed Black Jeans", b: "Lee", mrp: 2699, sp: 1619, colors: ["Black", "Grey"], sizes: ["30","32","34","36"], fit: "Slim", discount: 40, arrival: true },
  { n: "Men Regular Fit Mid Blue Jeans", b: "Pepe Jeans", mrp: 2899, sp: 2029, colors: ["Blue", "Light Blue"], sizes: ["30","32","34","36","38"], fit: "Regular", discount: 30, arrival: false },
  { n: "Men Bootcut Fit Indigo Jeans", b: "Levi's", mrp: 3299, sp: 2309, colors: ["Navy", "Blue"], sizes: ["30","32","34","36"], fit: "Bootcut", discount: 30, arrival: false },
  { n: "Men Slim Tapered Ankle Length Jeans", b: "Wrangler", mrp: 2799, sp: 1679, colors: ["Light Blue", "Grey"], sizes: ["28","30","32","34","36"], fit: "Tapered", discount: 40, arrival: true },
  { n: "Men Straight Fit Heavy Fade Jeans", b: "Lee", mrp: 2999, sp: 2099, colors: ["Light Blue", "Blue"], sizes: ["30","32","34","36","38"], fit: "Straight", discount: 30, arrival: false },
  { n: "Men Skinny Fit Midnight Black Jeans", b: "Pepe Jeans", mrp: 3099, sp: 1859, colors: ["Black", "Navy"], sizes: ["28","30","32","34"], fit: "Skinny", discount: 40, arrival: true },
  { n: "Men Regular Fit Vintage Wash Jeans", b: "Levi's", mrp: 3499, sp: 2449, colors: ["Blue", "Grey"], sizes: ["30","32","34","36","38"], fit: "Regular", discount: 30, arrival: false },
  { n: "Men Slim Fit Clean Look Jeans", b: "Wrangler", mrp: 2399, sp: 1679, colors: ["Navy", "Black"], sizes: ["30","32","34","36"], fit: "Slim", discount: 30, arrival: true },
  { n: "Men Relaxed Fit Light Wash Jeans", b: "Lee", mrp: 2599, sp: 1819, colors: ["Light Blue", "Blue"], sizes: ["32","34","36","38","40"], fit: "Relaxed", discount: 30, arrival: false },
  { n: "Men Tapered Fit Urban Grey Jeans", b: "Pepe Jeans", mrp: 2999, sp: 1799, colors: ["Grey", "Black"], sizes: ["30","32","34","36"], fit: "Tapered", discount: 40, arrival: true },
  { n: "Men Straight Fit Everyday Denim Jeans", b: "Levi's", mrp: 2699, sp: 1889, colors: ["Blue", "Navy"], sizes: ["30","32","34","36","38"], fit: "Straight", discount: 30, arrival: false },
  { n: "Men Slim Fit Dark Indigo Jeans", b: "Wrangler", mrp: 2899, sp: 1739, colors: ["Navy", "Blue"], sizes: ["28","30","32","34","36"], fit: "Slim", discount: 40, arrival: true },
  { n: "Men Regular Fit Comfort Stretch Jeans", b: "Lee", mrp: 2799, sp: 1959, colors: ["Black", "Grey"], sizes: ["30","32","34","36","38"], fit: "Regular", discount: 30, arrival: false },
  { n: "Men Skinny Fit Light Grey Jeans", b: "Pepe Jeans", mrp: 2899, sp: 1739, colors: ["Grey", "Light Blue"], sizes: ["28","30","32","34"], fit: "Skinny", discount: 40, arrival: true },
  { n: "Men Slim Fit Rugged Blue Jeans", b: "Wrangler", mrp: 3099, sp: 2169, colors: ["Blue", "Black"], sizes: ["30","32","34","36","38"], fit: "Slim", discount: 30, arrival: false },
  { n: "Men Straight Fit Classic Black Jeans", b: "Levi's", mrp: 3199, sp: 2239, colors: ["Black", "Grey"], sizes: ["30","32","34","36","38"], fit: "Straight", discount: 30, arrival: true },
  { n: "Men Tapered Fit Deep Navy Jeans", b: "Lee", mrp: 2899, sp: 1739, colors: ["Navy", "Blue"], sizes: ["30","32","34","36"], fit: "Tapered", discount: 40, arrival: false },
  { n: "Men Regular Fit Stonewash Jeans", b: "Pepe Jeans", mrp: 2699, sp: 1889, colors: ["Light Blue", "Grey"], sizes: ["30","32","34","36","38"], fit: "Regular", discount: 30, arrival: true }
];

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

async function ensureSeedUserSeller() {
  let user = await User.findOne({ mobile: "9999900001" }).select("_id role mobile name email");
  if (!user) {
    user = await User.create({
      name: "Seed Seller",
      email: "seed.seller@wearaah.local",
      mobile: "9999900001",
      password: await bcrypt.hash("Seed@12345", 10),
      role: "seller",
      isVerified: true,
      isActive: true,
    });
  }
  let seller = await Seller.findOne({ userId: user._id }).select("_id userId");
  if (!seller) {
    seller = await Seller.create({
      userId: user._id,
      shopName: "Wearaah Seed Store",
      businessType: "individual",
      yearOfExperience: "1-3",
      GSTIN: "08ABCDE1234F1Z5",
      PAN: "ABCDE1234F",
      aadhaarNumber: "123412341234",
      pickupDelivery: { street: "Seed Street", city: "Jaipur", state: "Rajasthan", pincode: "302021", country: "India" },
      bankDetails: { accountHolderName: "Seed Seller", accountNumber: "123456789012", IFSC: "SBIN0000001", bankName: "SBI" },
      kycStatus: "verified",
      kycStep: 4,
    });
  }
  return { user, seller };
}

async function ensureCategory(userId) {
  let cat = await Category.findOne({ slug: "western-wear" });
  if (!cat) cat = await Category.findOne({ name: "Western Wear" });
  if (!cat) {
    cat = await Category.create({
      createBy: userId,
      name: "Western Wear",
      description: "Western wear category",
      slug: "western-wear",
      displayOrder: 1,
      showOnHome: true,
      smallimage: imagePool[0],
      bannerimage: imagePool[1],
      isActive: true,
    });
  }
  return cat;
}

async function ensureSubCategory(categoryId) {
  let sub = await SubCategory.findOne({ slug: "mens-jeans" });
  if (!sub) sub = await SubCategory.findOne({ name: "Jeans", categoryId });
  if (!sub) {
    sub = await SubCategory.create({
      categoryId,
      name: "Jeans",
      slug: "mens-jeans",
      smallimage: imagePool[2],
      bannerimage: imagePool[3],
      sizeType: "numeric",
      wearType: "bottomwear",
      gender: ["Men", "Unisex"],
      showOnHome: true,
      displayOrder: 1,
      attributes: {
        Fit: { values: ["Slim", "Regular", "Straight", "Skinny", "Tapered", "Relaxed", "Bootcut"], required: false, filterable: true },
        Fabric: { values: ["Denim", "Stretch Denim"], required: false, filterable: true },
      },
      variantAttributes: ["size", "color"],
      isActive: true,
    });
  }
  return sub;
}

async function ensureBrands(sellerId, userId) {
  const out = {};
  for (const b of brandDefs) {
    const slug = slugify(b.name);
    let doc = await Brand.findOne({ $or: [{ slug }, { name: b.name }] });
    if (!doc) {
      doc = await Brand.create({
        sellerId,
        name: b.name,
        slug,
        tagline: b.tagline,
        description: `${b.name} men's denim collection`,
        logo: b.logo,
        ownerName: "Seed Seller",
        brandType: "own",
        supportEmail: `${slug.replace(/[^a-z0-9]/g, "")}@wearaah.local`,
        status: "active",
        isActive: true,
        createdBy: userId,
        countryOfOrigin: "India",
      });
    } else if (!doc.isActive || doc.status !== "active") {
      doc.isActive = true;
      doc.status = "active";
      await doc.save();
    }
    out[b.name] = doc;
  }
  return out;
}

async function main() {
  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) throw new Error("MONGO_URI missing");
  await mongoose.connect(mongoUri);
  console.log("Connected to MongoDB");

  const { user, seller } = await ensureSeedUserSeller();
  const category = await ensureCategory(user._id);
  const subCategory = await ensureSubCategory(category._id);
  const brands = await ensureBrands(seller._id, user._id);

  let createdProducts = 0;
  let createdVariants = 0;

  for (let i = 0; i < productsDef.length; i++) {
    const p = productsDef[i];
    const slug = `${slugify(p.n)}-seed-${i + 1}`;
    let product = await Product.findOne({ slug });
    const images = [imagePool[i % imagePool.length], imagePool[(i + 2) % imagePool.length], imagePool[(i + 4) % imagePool.length]];
    const sizeValues = p.sizes.map((s) => Number(s)).filter((n) => !Number.isNaN(n));
    const colorValues = p.colors.map((c) => c.toLowerCase());

    if (!product) {
      product = await Product.create({
        sellerId: seller._id,
        brandId: brands[p.b]._id,
        categoryId: category._id,
        subCategoryId: subCategory._id,
        name: p.n,
        slug,
        hsnCode: "62034200",
        description: `${p.n} crafted for everyday comfort with durable denim, a modern ${p.fit.toLowerCase()} fit, and reliable stitching. Designed for men who want style and comfort in daily wear.`,
        gender: ["Men"],
        productImage: images,
        sizeType: "numeric",
        sizeValue: sizeValues,
        colorValue: colorValues,
        keywords: ["jeans", "men jeans", "denim", p.fit.toLowerCase(), SEED_TAG],
        specifications: { Fit: p.fit, Fabric: "Denim", Occasion: "Casual", Type: "Jeans" },
        status: "approved",
        rating: Number((3.8 + (i % 12) * 0.1).toFixed(1)),
        totalRatings: 20 + i * 3,
        isNewArrival: !!p.arrival,
        isTopRated: i % 5 === 0,
        isTrending: i % 4 === 0,
        isBestSelling: i % 3 === 0,
        saleCount: 25 + i * 7,
        isActive: true,
      });
      createdProducts++;
    }

    for (let si = 0; si < p.sizes.length; si++) {
      for (let ci = 0; ci < p.colors.length; ci++) {
        const size = p.sizes[si];
        const color = p.colors[ci];
        const sku = `MJ-SEED-${String(i + 1).padStart(2, "0")}-${size}-${color.replace(/\s+/g, "").toUpperCase()}`;
        const exists = await ProductVariant.findOne({ sku }).select("_id");
        if (exists) continue;
        await ProductVariant.create({
          productId: product._id,
          sellerId: seller._id,
          variantTitle: `${p.n} - ${color} / ${size}`,
          variantDiscription: `${p.fit} fit men's jeans in ${color}, size ${size}.`,
          size,
          color: color.toLowerCase(),
          pricing: {
            costPrice: Math.max(499, Math.round(p.sp * 0.6)),
            mrp: p.mrp,
            sellingPrice: p.sp,
            taxPercent: 5,
          },
          returnable: true,
          stock: 15 + ((i + si + ci) % 20),
          sku,
          variantImages: [images[ci % images.length]],
          status: "approved",
          isActive: true,
        });
        createdVariants++;
      }
    }
  }

  const totalSeedProducts = await Product.countDocuments({ keywords: SEED_TAG });
  const jeansProducts = await Product.countDocuments({ isActive: true, gender: { $in: ["Men", "Unisex"] }, name: { $regex: "jean", $options: "i" } });
  console.log(JSON.stringify({ createdProducts, createdVariants, totalSeedProducts, jeansProducts }, null, 2));
  await mongoose.disconnect();
}

main().catch(async (e) => {
  console.error(e);
  try { await mongoose.disconnect(); } catch {}
  process.exit(1);
});
