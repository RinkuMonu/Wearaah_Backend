import express from "express";
import {
  createReview,
  deleteReview,
  deleteReviewAdmin,
  getAllReviewsAdmin,
  getMyReviews,
  getReviewsByOrder,
  getReviewsByVariant,
  toggleReaction,
  updateReview,
  updateReviewStatusAdmin,
} from "../controllers/review.controller.js";

import { protect } from "../middlewares/auth.middleware.js";
import { isSuperAdmin } from "../middlewares/role.middleware.js";
import { upload } from "../config/multer.js";


const reviewRoute = express.Router();

/* USER */
reviewRoute.post(
  "/",
  protect,
  upload.array("rvImages", 5),
  createReview
);

reviewRoute.get("/getreviews", protect, getMyReviews);
reviewRoute.post("/like/:reviewId", protect, toggleReaction);
reviewRoute.get("/", getReviewsByVariant);
reviewRoute.get("/byorderID", protect, getReviewsByOrder);
reviewRoute.put("/update/:reviewId", protect, updateReview);
reviewRoute.delete("/delete/:reviewId", protect, deleteReview);

/* ADMIN */
reviewRoute.get("/admin/all", protect, isSuperAdmin, getAllReviewsAdmin);
reviewRoute.put("/admin/:reviewId/status", protect, isSuperAdmin, updateReviewStatusAdmin);
reviewRoute.delete("/admin/:reviewId", protect, isSuperAdmin, deleteReviewAdmin);

export default reviewRoute;
