
import mongoose from "mongoose";
import Product from "./models/product.model.js";
import ProductVariant from "./models/productVariant.model.js";
import Seller from "./models/roleWiseModal/seller.modal.js";
import dotenv from "dotenv";

dotenv.config();

const OLD_SELLER_ID = "6b11ba9078c537e685b8878e";
const CORRECT_SELLER_ID = "6b0d1f16d91e331b60501796";

const fixSellerIds = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);

        console.log("MongoDB connected");

        // Verify the correct seller exists
        const seller = await Seller.findById(CORRECT_SELLER_ID);

        if (!seller) {
            throw new Error("Correct Seller ID does not exist");
        }

        // Update products
        const productResult = await Product.updateMany(
            { sellerId: OLD_SELLER_ID },
            { $set: { sellerId: seller._id } }
        );

        // Update product variants
        const variantResult = await ProductVariant.updateMany(
            { sellerId: OLD_SELLER_ID },
            { $set: { sellerId: seller._id } }
        );

        console.log("Seller ID correction completed");

        console.log("Products updated:", productResult.modifiedCount);
        console.log("Variants updated:", variantResult.modifiedCount);
    } catch (error) {
        console.error("Seller ID correction failed:", error.message);
    } finally {
        await mongoose.disconnect();
    }
};

fixSellerIds();
