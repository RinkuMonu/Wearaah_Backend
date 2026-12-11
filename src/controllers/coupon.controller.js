
import Coupon from "../models/coupon.model.js";

/* =========================
   CREATE COUPON (ADMIN)
========================= */
export const createCoupon = async (req, res) => {
  try {
    const coupon = await Coupon.create({
      ...req.body,
      code: req.body.code?.trim().toUpperCase()
    });

    res.status(201).json({
      success: true,
      coupon
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message
    });
  }
};


/* =========================
   APPLY COUPON (USER)
========================= */
export const applyCoupon = async (req, res) => {
  try {
    const {
      code,
      subtotal,
      productIds = [],
      categoryIds = [],
      sellerIds = [],
      deliveryCharge = 0
    } = req.body;

    const userId = req.user.id;

    if (!code || !Number.isFinite(Number(subtotal)) || Number(subtotal) < 0) {
      return res.status(400).json({
        success: false,
        message: "Valid coupon code and subtotal are required"
      });
    }

    const coupon = await Coupon.findOne({
      code: code.trim().toUpperCase()
    });

    if (!coupon || !coupon.isActive) {
      return res.status(400).json({
        success: false,
        message: "Invalid coupon"
      });
    }

    // Date validation
    const now = new Date();

    if (now < coupon.startDate || now > coupon.expiryDate) {
      return res.status(400).json({
        success: false,
        message: "Coupon expired or inactive"
      });
    }

    const orderSubtotal = Number(subtotal);

    // Minimum order validation
    if (orderSubtotal < coupon.minimumOrderValue) {
      return res.status(400).json({
        success: false,
        message: `Minimum order ₹${coupon.minimumOrderValue} required`
      });
    }

    // Total usage limit
    if (
      coupon.usageLimit > 0 &&
      coupon.totalUsedCount >= coupon.usageLimit
    ) {
      return res.status(400).json({
        success: false,
        message: "Coupon usage limit reached"
      });
    }

    // Specific user validation
    if (
      coupon.applicableScope === "specific_users" &&
      !coupon.applicableUsers.some(
        id => id.toString() === userId.toString()
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Coupon not valid for you"
      });
    }

    // Product validation
    if (coupon.applicableScope === "product") {
      const allowedProducts = coupon.applicableProducts.map(
        id => id.toString()
      );

      const matched = productIds.some(
        id => allowedProducts.includes(id.toString())
      );

      if (!matched || allowedProducts.length === 0) {
        return res.status(400).json({
          success: false,
          message: "Coupon not valid for these products"
        });
      }
    }

    // Category validation
    if (coupon.applicableScope === "category") {
      const allowedCategories = coupon.applicableCategories.map(
        id => id.toString()
      );

      const matched = categoryIds.some(
        id => allowedCategories.includes(id.toString())
      );

      if (!matched || allowedCategories.length === 0) {
        return res.status(400).json({
          success: false,
          message: "Coupon not valid for these categories"
        });
      }
    }

    // Seller validation
    if (coupon.applicableScope === "seller") {
      const allowedSellers = coupon.applicableSellers.map(
        id => id.toString()
      );

      const matched = sellerIds.some(
        id => allowedSellers.includes(id.toString())
      );

      if (!matched || allowedSellers.length === 0) {
        return res.status(400).json({
          success: false,
          message: "Coupon not valid for these sellers"
        });
      }
    }

    // Per-user usage validation
    const userUsage = coupon.userUsage.find(
      item => item.user.toString() === userId.toString()
    );

    if (
      userUsage &&
      userUsage.usedCount >= coupon.perUserLimit
    ) {
      return res.status(400).json({
        success: false,
        message: "You have already used this coupon"
      });
    }

    // Calculate discount
    let discountAmount = 0;
    let shippingDiscount = 0;

    if (coupon.discountType === "percentage") {
      discountAmount =
        (orderSubtotal * coupon.discountValue) / 100;

      if (coupon.maxDiscountAmount !== null) {
        discountAmount = Math.min(
          discountAmount,
          coupon.maxDiscountAmount
        );
      }
    } else if (coupon.discountType === "fixed") {
      discountAmount = coupon.discountValue;
    } else if (coupon.discountType === "free_shipping") {
      shippingDiscount = Number(deliveryCharge);
    }

    discountAmount = Math.min(
      Math.max(0, discountAmount),
      orderSubtotal
    );

    shippingDiscount = Math.max(0, shippingDiscount);

    const totalDiscount = discountAmount + shippingDiscount;

    const finalAmount = Math.max(
      0,
      orderSubtotal + Number(deliveryCharge) - totalDiscount
    );

    return res.json({
      success: true,
      message: "Coupon applied successfully",
      coupon: {
        id: coupon._id,
        code: coupon.code,
        discountType: coupon.discountType
      },
      discountAmount,
      shippingDiscount,
      totalDiscount,
      finalAmount
    });

  } catch (error) {
    console.error("Apply Coupon Error:", error);

    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};


/* =========================
   GET COUPONS (ADMIN)
========================= */
export const getCoupons = async (req, res) => {
  try {
    const coupons = await Coupon.find().sort({ createdAt: -1 });

    res.json({
      success: true,
      coupons
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};


/* =========================
   GET VALID COUPONS (USER)
========================= */
export const getValidCoupons = async (req, res) => {
  try {
    const now = new Date();

    const coupons = await Coupon.find({
      isActive: true,
      startDate: { $lte: now },
      expiryDate: { $gte: now }
    });

    res.json({
      success: true,
      coupons
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};


/* =========================
   UPDATE COUPON (ADMIN)
========================= */
export const updateCoupon = async (req, res) => {
  try {
    const updateData = { ...req.body };

    if (updateData.code) {
      updateData.code = updateData.code.trim().toUpperCase();
    }

    const coupon = await Coupon.findByIdAndUpdate(
      req.params.id,
      updateData,
      {
        new: true,
        runValidators: true
      }
    );

    if (!coupon) {
      return res.status(404).json({
        success: false,
        message: "Coupon not found"
      });
    }

    res.json({
      success: true,
      coupon
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message
    });
  }
};


/* =========================
   DELETE COUPON (ADMIN)
========================= */
export const deleteCoupon = async (req, res) => {
  try {
    const coupon = await Coupon.findByIdAndDelete(req.params.id);

    if (!coupon) {
      return res.status(404).json({
        success: false,
        message: "Coupon not found"
      });
    }

    res.json({
      success: true,
      message: "Coupon deleted"
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};
