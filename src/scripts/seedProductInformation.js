import mongoose from "mongoose";
import Product from "../models/product.model.js";

const defaults = (i, name = "") => {
  const fits = ["Slim Fit", "Regular Fit", "Straight Fit", "Tapered Fit", "Relaxed Fit", "Skater Fit"];
  const fabrics = ["98% Cotton, 2% Elastane", "100% Cotton Denim", "99% Cotton, 1% Lycra"];
  const occasions = ["Casual", "Smart Casual", "Everyday Wear"];
  const patterns = ["Solid", "Washed", "Faded"];
  const trends = ["Core Denim", "Streetwear", "Modern Essentials"];
  return {
    trend: trends[i % trends.length],
    collectionName: /skater/i.test(name) ? "Urban Motion" : "Denim Classics",
    print: "Solid",
    fit: fits[i % fits.length],
    fabric: fabrics[i % fabrics.length],
    occasion: occasions[i % occasions.length],
    pattern: patterns[i % patterns.length],
    packageWeight: `${(0.55 + (i % 6) * 0.05).toFixed(2)} kg`,
    careInstruction: "Machine wash cold with like colors. Do not bleach. Tumble dry low. Warm iron if needed.",
    moreInfo: "This product is quality checked before dispatch. Actual color may vary slightly due to screen settings. For best fit, refer to the size guide before ordering.",
  };
};

async function main() {
  await mongoose.connect(process.env.MONGO_URI);
  const products = await Product.find({ isActive: true }).select("name description trend collectionName print fit fabric occasion pattern packageWeight careInstruction moreInfo").lean();
  let updated = 0;
  for (let i = 0; i < products.length; i++) {
    const p = products[i];
    const d = defaults(i, p.name || "");
    const set = {};
    for (const [k, v] of Object.entries(d)) {
      if (!p[k] || String(p[k]).trim() === "") set[k] = v;
    }
    if (Object.keys(set).length) {
      await Product.updateOne({ _id: p._id }, { $set: set });
      updated++;
    }
  }
  console.log(JSON.stringify({ matched: products.length, updated }, null, 2));
  await mongoose.disconnect();
}
main().catch(async (e) => { console.error(e); try { await mongoose.disconnect(); } catch {} process.exit(1); });
