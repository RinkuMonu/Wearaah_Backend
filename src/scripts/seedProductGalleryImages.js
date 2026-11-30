import mongoose from "mongoose";
import Product from "../models/product.model.js";
import ProductVariant from "../models/productVariant.model.js";

const JEANS_IMAGES = [
  // front, back, side, model, detail
  ["https://images.unsplash.com/photo-1542272604-787c3835535d?w=1200&q=80&auto=format&fit=crop","https://images.unsplash.com/photo-1541099649105-f69ad21f3246?w=1200&q=80&auto=format&fit=crop","https://images.unsplash.com/photo-1475178626620-a4d074967452?w=1200&q=80&auto=format&fit=crop","https://images.unsplash.com/photo-1514311548104-ae305aac4688?w=1200&q=80&auto=format&fit=crop","https://images.unsplash.com/photo-1582552938357-32b906df40cb?w=1200&q=80&auto=format&fit=crop"],
  ["https://images.unsplash.com/photo-1624378439575-d8705ad7ae80?w=1200&q=80&auto=format&fit=crop","https://images.unsplash.com/photo-1604176354204-9268737828e4?w=1200&q=80&auto=format&fit=crop","https://images.unsplash.com/photo-1511196044526-5cb3b0a8e9f8?w=1200&q=80&auto=format&fit=crop","https://images.unsplash.com/photo-1541099649105-f69ad21f3246?w=1200&q=80&auto=format&fit=crop","https://images.unsplash.com/photo-1542272604-787c3835535d?w=1200&q=80&auto=format&fit=crop"],
  ["https://images.unsplash.com/photo-1475178626620-a4d074967452?w=1200&q=80&auto=format&fit=crop","https://images.unsplash.com/photo-1514311548104-ae305aac4688?w=1200&q=80&auto=format&fit=crop","https://images.unsplash.com/photo-1582552938357-32b906df40cb?w=1200&q=80&auto=format&fit=crop","https://images.unsplash.com/photo-1624378439575-d8705ad7ae80?w=1200&q=80&auto=format&fit=crop","https://images.unsplash.com/photo-1604176354204-9268737828e4?w=1200&q=80&auto=format&fit=crop"],
  ["https://images.unsplash.com/photo-1511196044526-5cb3b0a8e9f8?w=1200&q=80&auto=format&fit=crop","https://images.unsplash.com/photo-1542272604-787c3835535d?w=1200&q=80&auto=format&fit=crop","https://images.unsplash.com/photo-1541099649105-f69ad21f3246?w=1200&q=80&auto=format&fit=crop","https://images.unsplash.com/photo-1475178626620-a4d074967452?w=1200&q=80&auto=format&fit=crop","https://images.unsplash.com/photo-1514311548104-ae305aac4688?w=1200&q=80&auto=format&fit=crop"]
];

const pick = (i) => JEANS_IMAGES[i % JEANS_IMAGES.length];

async function main() {
  await mongoose.connect(process.env.MONGO_URI);
  const products = await Product.find({}).select("_id name").lean();
  let updatedProducts = 0;
  let updatedVariants = 0;

  for (let i = 0; i < products.length; i++) {
    const images = pick(i);
    await Product.updateOne({ _id: products[i]._id }, { $set: { productImage: images } });
    updatedProducts++;

    const variants = await ProductVariant.find({ productId: products[i]._id }).select("_id color variantImages").lean();
    for (let j = 0; j < variants.length; j++) {
      const vImgs = [images[(j) % images.length], images[(j + 1) % images.length], images[(j + 2) % images.length], images[(j + 3) % images.length]];
      await ProductVariant.updateOne({ _id: variants[j]._id }, { $set: { variantImages: [...new Set(vImgs)] } });
      updatedVariants++;
    }
  }

  console.log(JSON.stringify({ matchedProducts: products.length, updatedProducts, updatedVariants }));
  await mongoose.disconnect();
}
main().catch(async (e) => { console.error(e); try { await mongoose.disconnect(); } catch {} process.exit(1); });
