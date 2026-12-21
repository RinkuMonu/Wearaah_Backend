
import jwt from "jsonwebtoken";
import redis from "./redis.js";
import userModal from "../models/roleWiseModal/user.modal.js";

// Authentication Middleware
export const protect = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Authorization token missing",
      });
    }

    const token = authHeader.split(" ")[1];

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Token not provided",
      });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const user = await userModal
      .findById(decoded.id)
      .select("_id name email role forceLogout")
      .lean();

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User not found or token invalid",
      });
    }

    if (user.forceLogout) {
      return res.status(401).json({
        success: false,
        code: "FORCE_LOGOUT",
        message: "Session expired. Please login again",
      });
    }

    req.user = {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
    };

    next();
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      return res.status(401).json({
        success: false,
        message: "Token expired",
      });
    }

    if (error.name === "JsonWebTokenError") {
      return res.status(401).json({
        success: false,
        message: "Invalid token",
      });
    }

    console.log(error.message);

    return res.status(500).json({
      success: false,
      message: "Authentication failed",
    });
  }
};

// Super Admin Authorization Middleware
export const isSuperAdmin = (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    if (req.user.role !== "superadmin") {
      return res.status(403).json({
        success: false,
        message: "Access denied. Super Admin permission required",
      });
    }

    next();
  } catch (error) {
    console.log("AUTH ERROR:", error);

    return res.status(500).json({
      success: false,
      message: error.message
    });
  }
};
