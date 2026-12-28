
import mongoose from "mongoose";
import ProductCombo from "../../models/productCombo.model.js";
import Product from "../../models/product.model.js";
import ProductVariant from "../../models/productVariant.model.js";
import { getCache, setCache, invalidateCachePrefix } from "../../utils/cache.js";

// Generate unique slug
const generateSlug = async (name, excludeId = null) => {
    const slug = name
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");

    let uniqueSlug = slug;
    let count = 1;

    while (
        await ProductCombo.findOne({
            slug: uniqueSlug,
            ...(excludeId ? { _id: { $ne: excludeId } } : {}),
        })
    ) {
        uniqueSlug = `${slug}-${count}`;
        count++;
    }

    return uniqueSlug;
};

// Validate two product IDs
const validateProducts = async (productIds) => {
    if (!Array.isArray(productIds) || productIds.length !== 2) {
        return {
            valid: false,
            message: "Please select exactly two products.",
        };
    }

    if (!productIds.every((id) => mongoose.isValidObjectId(id))) {
        return {
            valid: false,
            message: "Invalid product ID.",
        };
    }

    if (productIds[0].toString() === productIds[1].toString()) {
        return {
            valid: false,
            message: "Please select two different products.",
        };
    }

    const products = await Product.find({
        _id: { $in: productIds },
        isActive: true,
    });

    if (products.length !== 2) {
        return {
            valid: false,
            message: "One or both products are not available.",
        };
    }

    return { valid: true };
};

// CREATE PRODUCT COMBO
export const createProductCombo = async (req, res) => {
    try {
        const { name, isActive } = req.body;
        const productIds = req.body.products || req.body.productIds;

        if (!name || !name.trim()) {
            return res.status(400).json({
                success: false,
                message: "Combo name is required.",
            });
        }

        const validation = await validateProducts(productIds);

        if (!validation.valid) {
            return res.status(400).json({
                success: false,
                message: validation.message,
            });
        }

        const slug = await generateSlug(name);

        const combo = await ProductCombo.create({
            name: name.trim(),
            slug,
            products: productIds,
            isActive: isActive !== undefined ? isActive : true,
        });

        // Automatically fetch both products with their images
        const result = await ProductCombo.findById(combo._id)
            .populate("products", "name productImage status isActive");

        await invalidateCachePrefix("combos:");
        return res.status(201).json({
            success: true,
            message: "Product combo created successfully.",
            combo: result,
        });

    } catch (error) {
        console.error("Create Combo Error:", error);

        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
};

// GET ALL PRODUCT COMBOS
export const getAllProductCombos = async (req, res) => {
    try {
        const combos = await ProductCombo.find()
            .populate("products", "name productImage status isActive")
            .sort({ createdAt: -1 });

        return res.status(200).json({
            success: true,
            count: combos.length,
            combos,
        });

    } catch (error) {
        console.error("Get Combos Error:", error);

        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
};

// GET PRODUCTS FOR COMBO SELECTION
export const getProductsForCombo = async (req, res) => {
    try {
        const products = await Product.find({
            isActive: true,
        })
            .select("_id name productImage status")
            .sort({ createdAt: -1 });

        return res.status(200).json({
            success: true,
            count: products.length,
            products,
        });

    } catch (error) {
        console.error("Get Combo Products Error:", error);

        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
};

// GET SINGLE PRODUCT COMBO
export const getProductComboById = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid combo ID.",
            });
        }

        const combo = await ProductCombo.findById(id)
            .populate("products", "name productImage status isActive");

        if (!combo) {
            return res.status(404).json({
                success: false,
                message: "Product combo not found.",
            });
        }

        return res.status(200).json({
            success: true,
            combo,
        });

    } catch (error) {
        console.error("Get Combo Error:", error);

        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
};

// UPDATE PRODUCT COMBO
export const updateProductCombo = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, isActive } = req.body;

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid combo ID.",
            });
        }

        const combo = await ProductCombo.findById(id);

        if (!combo) {
            return res.status(404).json({
                success: false,
                message: "Product combo not found.",
            });
        }

        const productIds = req.body.products || req.body.productIds;

        if (productIds !== undefined) {
            const validation = await validateProducts(productIds);

            if (!validation.valid) {
                return res.status(400).json({
                    success: false,
                    message: validation.message,
                });
            }

            combo.products = productIds;
        }

        if (name !== undefined) {
            if (!name.trim()) {
                return res.status(400).json({
                    success: false,
                    message: "Combo name cannot be empty.",
                });
            }

            combo.name = name.trim();
            combo.slug = await generateSlug(name, id);
        }

        if (isActive !== undefined) {
            combo.isActive = isActive;
        }

        await combo.save();

        // Automatically fetch updated products with their images
        const updatedCombo = await ProductCombo.findById(id)
            .populate("products", "name productImage status isActive");

        await invalidateCachePrefix("combos:");
        return res.status(200).json({
            success: true,
            message: "Product combo updated successfully.",
            combo: updatedCombo,
        });

    } catch (error) {
        console.error("Update Combo Error:", error);

        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
};

// DELETE PRODUCT COMBO
export const deleteProductCombo = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid combo ID.",
            });
        }

        const combo = await ProductCombo.findByIdAndDelete(id);

        if (!combo) {
            return res.status(404).json({
                success: false,
                message: "Product combo not found.",
            });
        }

        await invalidateCachePrefix("combos:");
        return res.status(200).json({
            success: true,
            message: "Product combo deleted successfully.",
        });

    } catch (error) {
        console.error("Delete Combo Error:", error);

        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
};

// PUBLIC: GET ACTIVE PRODUCT COMBOS FOR WEBSITE
export const getPublicProductCombos = async (_req, res) => {
    try {
        const cacheKey = "combos:public";
        const cached = await getCache(cacheKey);
        if (cached) {
            return res.status(200).json(cached);
        }

        const combos = await ProductCombo.find({ isActive: true })
            .populate(
                "products",
                "name slug productImage colorVariants isActive"
            )
            .sort({ createdAt: -1 })
            .lean();

        const validCombos = combos.filter(
            (c) =>
                Array.isArray(c.products) &&
                c.products.length === 2 &&
                c.products.every((p) => p && p.isActive !== false)
        );

        const productIds = Array.from(
            new Set(
                validCombos.flatMap((c) =>
                    c.products.map((p) => String(p._id))
                )
            )
        );

        const variants = productIds.length
            ? await ProductVariant.find({
                  productId: { $in: productIds },
                  isActive: true,
              })
                  .select("productId pricing attributes stock sku")
                  .lean()
            : [];

        const variantMap = new Map();
        for (const v of variants) {
            const key = String(v.productId);
            if (!variantMap.has(key)) {
                variantMap.set(key, v);
            }
        }

        const enrichedCombos = validCombos.map((c) => ({
            ...c,
            products: c.products.map((p) => {
                const v = variantMap.get(String(p._id));
                const sellingPrice = Number(v?.pricing?.sellingPrice ?? 0);
                const mrp = Number(v?.pricing?.mrp ?? sellingPrice);
                return {
                    ...p,
                    variantId: v?._id || null,
                    price: sellingPrice,
                    mrp,
                    size: v?.attributes?.size || "",
                    color: v?.attributes?.color || "",
                };
            }),
        }));

        const payload = {
            success: true,
            count: enrichedCombos.length,
            combos: enrichedCombos,
        };
        await setCache(cacheKey, payload, 60);

        return res.status(200).json(payload);
    } catch (error) {
        console.error("Get Public Combos Error:", error);
        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
};
