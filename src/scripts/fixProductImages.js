
import mongoose from "mongoose";
import Product from "../models/product.model.js";

const pool = [
  "https://images.unsplash.com/photo-1542272604-787c3835535d?w=1200&q=80&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1541099649105-f69ad21f3246?w=1200&q=80&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1475178626620-a4d074967452?w=1200&q=80&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1514311548104-ae305aac4688?w=1200&q=80&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1624378439575-d8705ad7ae80?w=1200&q=80&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1582552938357-32b906df40cb?w=1200&q=80&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1604176354204-9268737828e4?w=1200&q=80&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1511196044526-5cb3b0a8e9f8?w=1200&q=80&auto=format&fit=crop"
];

async function main() {
  await mongoose.connect(process.env.MONGO_URI);
  const products = await Product.find({}).select("_id name productImage").lean();
  let updated = 0;
  for (let i = 0; i < products.length; i++) {
    const imgs = [0, 1, 2, 3].map((k) => pool[(i + k) % pool.length]);
    await Product.updateOne({ _id: products[i]._id }, { $set: { productImage: imgs } });
    updated++;
  }
  console.log(JSON.stringify({ matched: products.length, updated }));
  await mongoose.disconnect();
}
main().catch(async (e) => { console.error(e); try { await mongoose.disconnect(); } catch { } process.exit(1); });
