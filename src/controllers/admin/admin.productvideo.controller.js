
import mongoose from "mongoose";
import Product from "../../models/product.model.js";
import ProductCombo from "../../models/productCombo.model.js";
import { deleteLocalFile } from "../../config/multer.js";
import { getCache, setCache, invalidateCachePrefix } from "../../utils/cache.js";

// Upload Product Video
export const uploadProductVideo = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID",
            });
        }

        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: "Please select a video",
            });
        }

        const product = await Product.findById(id);

        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found",
            });
        }

        if (!req.file.mimetype.startsWith("video/")) {
            deleteLocalFile(`uploads/${req.file.filename}`);

            return res.status(400).json({
                success: false,
                message: "Only video files are allowed",
            });
        }

        const oldVideo = product.productVideo?.publicId;

        product.productVideo = {
            url: `/uploads/${req.file.filename}`,
            publicId: req.file.filename,
            originalName: req.file.originalname,
            uploadedAt: new Date(),
        };

        await product.save();

        // Delete previous video after successful update
        if (oldVideo) {
            deleteLocalFile(`uploads/${oldVideo}`);
        }

        await invalidateCachePrefix("videos:public:");

        return res.status(200).json({
            success: true,
            message: "Product video uploaded successfully",
            productVideo: product.productVideo,
        });
    } catch (error) {
        console.error("Upload Product Video Error:", error);

        if (req.file) {
            deleteLocalFile(`uploads/${req.file.filename}`);
        }

        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
};

const getPublicBaseUrl = (req) => {
    if (process.env.PUBLIC_API_URL) {
        return process.env.PUBLIC_API_URL.trim().replace(/\/+$/, "");
    }
    const protoHeader = req?.headers?.["x-forwarded-proto"];
    const proto = (typeof protoHeader === "string" ? protoHeader.split(",")[0].trim() : "") || req?.protocol || "http";
    const host = req?.get?.("host");
    return host ? `${proto}://${host}` : "";
};

const toPublicMediaUrl = (rawUrl, baseUrl) => {
    if (!rawUrl || typeof rawUrl !== "string") return "";
    const cleaned = rawUrl.trim().replace(/\\/g, "/");
    if (!cleaned) return "";
    if (/^https?:\/\//i.test(cleaned)) return cleaned;
    const normalized = cleaned.startsWith("/") ? cleaned : `/${cleaned}`;
    return baseUrl ? `${baseUrl}${normalized}` : normalized;
};

// Get All Active Public Product Videos (Shop the Look)
export const getPublicProductVideos = async (req, res) => {
    try {
        const baseUrl = getPublicBaseUrl(req);
        const cacheKey = `videos:public:${baseUrl || "rel"}`;
        const cached = await getCache(cacheKey);
        if (cached) {
            return res.status(200).json(cached);
        }

        const products = await Product.find({
            isActive: true,
            status: "approved",
            "productVideo.url": { $nin: ["", null] },
        })
            .select("name slug description productImage colorVariants productVideo isActive status createdAt updatedAt")
            .sort({ "productVideo.uploadedAt": -1, updatedAt: -1 })
            .lean();

        const videos = products.map((product) => {
            const defaultVariant =
                product.colorVariants?.find((v) => v?.isDefault) || product.colorVariants?.[0];
            const primaryVariantImg =
                defaultVariant?.images?.find((img) => img?.isPrimary)?.url ||
                defaultVariant?.images?.[0]?.url;
            const rawPrimaryImage =
                primaryVariantImg ||
                (Array.isArray(product.productImage) ? product.productImage[0] : product.productImage) ||
                "";

            const thumbnailUrl = toPublicMediaUrl(rawPrimaryImage, baseUrl);
            const videoUrl = toPublicMediaUrl(product.productVideo?.url, baseUrl);

            return {
                id: String(product._id),
                _id: product._id,
                name: product.name,
                slug: product.slug || "",
                description: product.description || "",
                productImage: thumbnailUrl,
                colorVariants: product.colorVariants || [],
                productVideo: {
                    url: videoUrl,
                    thumbnail: thumbnailUrl,
                    publicId: product.productVideo?.publicId || "",
                    originalName: product.productVideo?.originalName || "",
                    uploadedAt: product.productVideo?.uploadedAt || product.updatedAt || product.createdAt || null,
                },
            };
        });

        const payload = {
            success: true,
            count: videos.length,
            videos,
        };
        await setCache(cacheKey, payload, 60);

        return res.status(200).json(payload);
    } catch (error) {
        console.error("Get Public Product Videos Error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to fetch product videos",
        });
    }
};

// Get All Product Videos (Admin)
export const getAllProductVideos = async (req, res) => {
    try {
        const products = await Product.find({
            "productVideo.url": { $nin: ["", null] }
        })
            .select("name slug isActive status productImage productVideo updatedAt")
            .sort({ "productVideo.uploadedAt": -1, updatedAt: -1 });

        return res.status(200).json({
            success: true,
            count: products.length,
            videos: products
        });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// Get Product Video
export const getProductVideo = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID",
            });
        }

        const product = await Product.findById(id)
            .select("name productVideo");

        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Product video fetched successfully",
            productVideo: product.productVideo,
        });
    } catch (error) {
        console.error("Get Product Video Error:", error);

        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
};

//update product video 
export const updateProductVideo = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID",
            });
        }

        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: "Please select a new video",
            });
        }

        const product = await Product.findById(id);

        if (!product) {
            deleteLocalFile(`uploads/${req.file.filename}`);

            return res.status(404).json({
                success: false,
                message: "Product not found",
            });
        }

        const oldVideo = product.productVideo?.publicId;

        product.productVideo = {
            url: `/uploads/${req.file.filename}`,
            publicId: req.file.filename,
            originalName: req.file.originalname,
            uploadedAt: new Date(),
        };

        await product.save();

        // Delete old video after successful replacement
        if (oldVideo) {
            deleteLocalFile(`uploads/${oldVideo}`);
        }

        await invalidateCachePrefix("videos:public:");

        return res.status(200).json({
            success: true,
            message: "Product video updated successfully",
            productVideo: product.productVideo,
        });

    } catch (error) {
        console.error("Update Product Video Error:", error);

        if (req.file) {
            deleteLocalFile(`uploads/${req.file.filename}`);
        }

        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
};


// Delete Product Video
export const deleteProductVideo = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID",
            });
        }

        const product = await Product.findById(id);

        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found",
            });
        }

        if (!product.productVideo?.publicId) {
            return res.status(404).json({
                success: false,
                message: "No product video found",
            });
        }

        const oldVideo = product.productVideo.publicId;

        product.productVideo = {
            url: "",
            publicId: "",
            originalName: "",
            uploadedAt: null,
        };

        await product.save();

        deleteLocalFile(`uploads/${oldVideo}`);
        await invalidateCachePrefix("videos:public:");

        return res.status(200).json({
            success: true,
            message: "Product video deleted successfully",
        });
    } catch (error) {
        console.error("Delete Product Video Error:", error);

        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
};

// Public: Get All Product Videos for Shop the Look (with linked combo if any)
export const getPublicProductVideos = async (req, res) => {
    try {
        const products = await Product.find({
            "productVideo.url": { $nin: ["", null] },
        })
            .select("name slug description productImage colorVariants productVideo")
            .sort({ "productVideo.uploadedAt": -1, updatedAt: -1 })
            .lean();

        const activeCombos = await ProductCombo.find({ isActive: true })
            .select("_id name products")
            .lean();

        const comboByProductId = new Map();
        activeCombos.forEach((combo) => {
            (combo.products || []).forEach((pid) => {
                const key = String(pid);
                if (!comboByProductId.has(key)) {
                    comboByProductId.set(key, {
                        comboId: String(combo._id),
                        comboName: combo.name || "",
                    });
                }
            });
        });

        const videos = products.map((p) => {
            const comboInfo = comboByProductId.get(String(p._id)) || null;
            const cvImg = p.colorVariants?.[0]?.images?.[0];
            const posterUrl =
                (typeof cvImg === "string" ? cvImg : cvImg?.url) ||
                (Array.isArray(p.productImage) ? p.productImage[0] : p.productImage) ||
                "";

            return {
                _id: String(p._id),
                id: String(p._id),
                productId: String(p._id),
                title: p.name || "Wearaah Look",
                name: p.name || "Wearaah Look",
                slug: p.slug || "",
                description: p.description || "",
                videoUrl: p.productVideo?.url || "",
                originalName: p.productVideo?.originalName || "",
                uploadedAt: p.productVideo?.uploadedAt || null,
                poster: posterUrl,
                comboId: comboInfo?.comboId || null,
                comboName: comboInfo?.comboName || "",
                targetUrl: comboInfo?.comboId
                    ? `/combo/${comboInfo.comboId}`
                    : `/product/${p._id}`,
            };
        });

        return res.status(200).json({
            success: true,
            count: videos.length,
            videos,
        });
    } catch (error) {
        console.error("Get Public Product Videos Error:", error);
        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
};
