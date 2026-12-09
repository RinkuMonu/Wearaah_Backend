
import mongoose from "mongoose";

const productComboSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true,
        },

        slug: {
            type: String,
            required: true,
            unique: true,
            trim: true,
        },

        products: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: "Product",
                required: true,
            },
        ],

        image: {
            type: String,
            default: "",
        },

        isActive: {
            type: Boolean,
            default: true,
        },
    },
    { timestamps: true }
);

// Exactly two different products required
productComboSchema.path("products").validate(
    function (products) {
        return (
            Array.isArray(products) &&
            products.length === 2 &&
            products[0].toString() !== products[1].toString()
        );
    },
    "A combo must contain exactly two different products."
);

export default mongoose.model("ProductCombo", productComboSchema);
