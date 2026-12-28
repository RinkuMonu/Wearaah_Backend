
import mongoose from "mongoose";
import orderModal from "../models/order.modal.js";
import productVariantModel from "../models/productVariant.model.js";
import Review from "../models/review.model.js";
import {
  notifyNewReview,
  publishAdminNotificationSafely,
} from "../service/adminNotification.service.js";
import productQueue from "../queues/productQueues/product.queue.js";


// CREATE REVIEW
export const createReview = async (req, res) => {
  try {
    const userId = req.user.id;
    const { variantId, rating = 0, title, comment, ratingBreakdown } = req.body;

    // Temporary testing flag
    const TEST_REVIEW_WITHOUT_ORDER =
      process.env.TEST_REVIEW_WITHOUT_ORDER === "true";

    // 1. Validation
    if (!variantId || !rating || !comment?.trim()) {
      return res.status(400).json({
        success: false,
        message: "variantId, rating and comment are required"
      });
    }

    if (ratingBreakdown) {
      const { quality, fit, valueForMoney } = ratingBreakdown;

      if (quality && (quality < 1 || quality > 5)) {
        return res.status(400).json({ message: "Invalid quality rating" });
      }

      if (fit && (fit < 1 || fit > 5)) {
        return res.status(400).json({ message: "Invalid fit rating" });
      }

      if (valueForMoney && (valueForMoney < 1 || valueForMoney > 5)) {
        return res.status(400).json({ message: "Invalid value rating" });
      }
    }

    if (rating < 1 || rating > 5) {
      return res.status(400).json({
        success: false,
        message: "Rating must be between 1 to 5"
      });
    }

    if (!mongoose.Types.ObjectId.isValid(variantId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid variantId"
      });
    }

    const variant = await productVariantModel
      .findById(variantId)
      .select("productId")
      .populate("productId", "name")
      .lean();

    if (!variant) {
      return res.status(404).json({
        success: false,
        message: "Variant not found"
      });
    }

    const productId = variant.productId?._id || variant.productId;
    const productName = variant.productId?.name || "Product";

    // 2. Order validation
    let order = null;

    if (!TEST_REVIEW_WITHOUT_ORDER) {
      order = await orderModal.findOne({
        customerId: userId,
        orderStatus: "delivered",
        "items.variantId": new mongoose.Types.ObjectId(variantId)
      })
        .select("_id")
        .sort({ createdAt: -1 })
        .lean();

      if (!order) {
        return res.status(400).json({
          success: false,
          message: "You can only review purchased & delivered items"
        });
      }

      const existingReview = await Review.findOne({
        userId,
        variantId,
        orderId: order._id
      }).select("_id").lean();

      if (existingReview) {
        return res.status(400).json({
          success: false,
          message: "You already reviewed this item"
        });
      }
    }

    // 3. Review images
    let rvImages = [];

    if (req.files && req.files.length > 0) {
      rvImages = req.files.map(file => `/uploads/${file.filename}`);
    }

    // 4. Create review
    const review = await Review.create({
      userId,
      productId,
      variantId,
      orderId: order?._id || null,
      rating,
      title,
      comment,
      rvImages,
      ratingBreakdown: ratingBreakdown || {}
    });

    await publishAdminNotificationSafely(
      `review ${review._id}`,
      () => notifyNewReview({ review, customerName: req.user.name, productName })
    );

    // 5. Update product rating
    await productQueue.add(
      "product_update_rating",
      {
        productId,
        rating
      },
      {
        jobId: `productRate-${review._id}`
      }
    );

    return res.status(201).json({
      success: true,
      message: "Review submitted successfully",
      review
    });

  } catch (error) {
    console.error("Create Review Error:", error);

    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: "Duplicate review. This item has already been reviewed."
      });
    }

    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};


// GET MY REVIEWS
export const getMyReviews = async (req, res) => {
  try {
    const userId = req.user.id;

    const reviews = await Review.find({ userId, isActive: true })
      .populate("productId", "name")
      .populate("variantId", "size color")
      .populate("orderId", "orderNumber createdAt")
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      count: reviews.length,
      reviews
    });

  } catch (error) {
    console.error("Get My Reviews Error:", error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};


// GET REVIEWS BY VARIANT ID
export const getReviewsByVariant = async (req, res) => {
  try {
    const { variantId, page = 1, limit = 10 } = req.query;

    if (!variantId) {
      return res.status(400).json({
        success: false,
        message: "variantId is required"
      });
    }

    if (!mongoose.Types.ObjectId.isValid(variantId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid variantId"
      });
    }

    const pageNumber = Math.max(1, Number(page) || 1);
    const limitNumber = Math.min(100, Math.max(1, Number(limit) || 10));
    const skip = (pageNumber - 1) * limitNumber;

    const result = await Review.aggregate([
      {
        $match: {
          variantId: new mongoose.Types.ObjectId(variantId),
          isActive: true,
          moderationStatus: "approved"
        }
      },
      {
        $facet: {
          reviews: [
            { $sort: { createdAt: -1 } },
            { $skip: skip },
            { $limit: limitNumber },
            {
              $lookup: {
                from: "users",
                localField: "userId",
                foreignField: "_id",
                as: "user"
              }
            },
            {
              $unwind: {
                path: "$user",
                preserveNullAndEmptyArrays: true
              }
            },
            {
              $project: {
                rating: 1,
                comment: 1,
                title: 1,
                rvImages: 1,
                likes: 1,
                dislikes: 1,
                ratingBreakdown: 1,
                createdAt: 1,
                "user.name": 1,
                "user.email": 1
              }
            }
          ],
          stats: [
            {
              $group: {
                _id: null,
                avgRating: { $avg: "$rating" },
                totalReviews: { $sum: 1 },
                avgQuality: { $avg: "$ratingBreakdown.quality" },
                avgFit: { $avg: "$ratingBreakdown.fit" },
                avgValue: { $avg: "$ratingBreakdown.valueForMoney" }
              }
            }
          ]
        }
      }
    ]);

    const reviews = result[0]?.reviews || [];
    const stats = result[0]?.stats[0] || {
      avgRating: 0,
      totalReviews: 0,
      avgQuality: 0,
      avgFit: 0,
      avgValue: 0
    };

    res.json({
      success: true,
      reviews,
      stats,
      page: pageNumber,
      limit: limitNumber
    });

  } catch (error) {
    console.error("Get Reviews Error:", error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};


// GET REVIEW BY ORDER ID
export const getReviewsByOrder = async (req, res) => {
  try {
    const { orderId } = req.query;

    if (!orderId) {
      return res.status(400).json({
        success: false,
        message: "orderId is required"
      });
    }

    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid orderId"
      });
    }

    const review = await Review.findOne({ orderId })
      .populate("userId", "name email mobile");

    return res.json({
      success: true,
      review
    });

  } catch (error) {
    console.error("Get Reviews Error:", error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};


// LIKE / DISLIKE TOGGLE
export const toggleReaction = async (req, res) => {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id);
    const { reviewId } = req.params;
    const { action } = req.body;

    if (!["like", "dislike"].includes(action)) {
      return res.status(400).json({
        success: false,
        message: "Invalid action"
      });
    }

    if (!mongoose.Types.ObjectId.isValid(reviewId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid reviewId"
      });
    }

    let update = {};

    if (action === "like") {
      update = [
        {
          $set: {
            likedBy: {
              $cond: [
                { $in: [userId, "$likedBy"] },
                { $setDifference: ["$likedBy", [userId]] },
                { $concatArrays: ["$likedBy", [userId]] }
              ]
            },
            dislikedBy: {
              $setDifference: ["$dislikedBy", [userId]]
            }
          }
        },
        {
          $set: {
            likes: { $size: "$likedBy" },
            dislikes: { $size: "$dislikedBy" }
          }
        }
      ];
    }

    if (action === "dislike") {
      update = [
        {
          $set: {
            dislikedBy: {
              $cond: [
                { $in: [userId, "$dislikedBy"] },
                { $setDifference: ["$dislikedBy", [userId]] },
                { $concatArrays: ["$dislikedBy", [userId]] }
              ]
            },
            likedBy: {
              $setDifference: ["$likedBy", [userId]]
            }
          }
        },
        {
          $set: {
            likes: { $size: "$likedBy" },
            dislikes: { $size: "$dislikedBy" }
          }
        }
      ];
    }

    const updated = await Review.findByIdAndUpdate(
      reviewId,
      update,
      { new: true }
    );

    if (!updated) {
      return res.status(404).json({
        success: false,
        message: "Review not found"
      });
    }

    res.json({
      success: true,
      likes: updated.likes,
      dislikes: updated.dislikes,
      isLiked: updated.likedBy.includes(userId),
      isDisliked: updated.dislikedBy.includes(userId)
    });

  } catch (error) {
    console.error("Reaction Error:", error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};


// UPDATE REVIEW
export const updateReview = async (req, res) => {
  try {
    const userId = req.user.id;
    const { reviewId } = req.params;
    const { rating, comment, title, ratingBreakdown } = req.body;

    if (!mongoose.Types.ObjectId.isValid(reviewId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid reviewId"
      });
    }

    const review = await Review.findById(reviewId);

    if (!review) {
      return res.status(404).json({
        success: false,
        message: "Review not found"
      });
    }

    if (review.userId.toString() !== userId.toString()) {
      return res.status(403).json({
        success: false,
        message: "Unauthorized"
      });
    }

    if (rating !== undefined && (rating < 1 || rating > 5)) {
      return res.status(400).json({
        success: false,
        message: "Rating must be between 1 to 5"
      });
    }

    if (ratingBreakdown) {
      const { quality, fit, valueForMoney } = ratingBreakdown;

      if (quality !== undefined && (quality < 1 || quality > 5)) {
        return res.status(400).json({
          success: false,
          message: "Invalid quality rating"
        });
      }

      if (fit !== undefined && (fit < 1 || fit > 5)) {
        return res.status(400).json({
          success: false,
          message: "Invalid fit rating"
        });
      }

      if (valueForMoney !== undefined && (valueForMoney < 1 || valueForMoney > 5)) {
        return res.status(400).json({
          success: false,
          message: "Invalid value rating"
        });
      }
    }

    if (rating !== undefined) review.rating = rating;
    if (comment !== undefined) review.comment = comment;
    if (title !== undefined) review.title = title;
    if (ratingBreakdown !== undefined) {
      review.ratingBreakdown = ratingBreakdown;
    }

    await review.save();

    res.json({
      success: true,
      message: "Review updated successfully",
      review
    });

  } catch (error) {
    console.error("Update Review Error:", error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};


// DELETE REVIEW (SOFT DELETE)
export const deleteReview = async (req, res) => {
  try {
    const userId = req.user.id;
    const { reviewId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(reviewId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid reviewId"
      });
    }

    const review = await Review.findById(reviewId).select("userId isActive");

    if (!review) {
      return res.status(404).json({
        success: false,
        message: "Review not found"
      });
    }

    if (review.userId.toString() !== userId.toString()) {
      return res.status(403).json({
        success: false,
        message: "Unauthorized"
      });
    }

    review.isActive = false;
    await review.save();

    res.json({
      success: true,
      message: "Review deleted successfully"
    });

  } catch (error) {
    console.error("Delete Review Error:", error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};


/* ================= ADMIN REVIEWS ================= */

// GET ALL REVIEWS (ADMIN)
export const getAllReviewsAdmin = async (req, res) => {
  try {
    const reviews = await Review.find()
      .populate("userId", "name email")
      .populate("productId", "name")
      .populate("orderId", "orderNumber")
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      success: true,
      reviews
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};


// UPDATE REVIEW STATUS (ADMIN)
export const updateReviewStatusAdmin = async (req, res) => {
  try {
    const { reviewId } = req.params;
    const { status } = req.body;

    if (!["pending", "approved", "rejected"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid moderation status"
      });
    }

    const isActive = status === "approved";

    const review = await Review.findByIdAndUpdate(
      reviewId,
      { isActive, moderationStatus: status },
      { new: true, runValidators: true }
    )
      .populate("userId", "name email")
      .populate("productId", "name")
      .populate("orderId", "orderNumber");

    if (!review) {
      return res.status(404).json({
        success: false,
        message: "Review not found"
      });
    }

    res.json({
      success: true,
      review
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};


// DELETE REVIEW (ADMIN)
export const deleteReviewAdmin = async (req, res) => {
  try {
    const { reviewId } = req.params;

    const review = await Review.findByIdAndDelete(reviewId);

    if (!review) {
      return res.status(404).json({
        success: false,
        message: "Review not found"
      });
    }

    res.json({
      success: true,
      message: "Review deleted permanently"
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};
