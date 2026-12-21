
import mongoose from "mongoose";
import Product from "../../models/product.model.js";
import ProductCombo from "../../models/productCombo.model.js";
import { deleteLocalFile } from "../../config/multer.js";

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

// Get All Product Videos
export const getAllProductVideos = async (req, res) => {
    try {
        const products = await Product.find({
            "productVideo.url": { $nin: ["", null] }
        }).select("name productVideo");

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
