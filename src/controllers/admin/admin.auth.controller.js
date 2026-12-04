
import crypto from "crypto";
import jwt from "jsonwebtoken";
import userModal from "../../models/roleWiseModal/user.modal.js";

// ======================================
// ADMIN LOGIN
// ======================================
export const adminLogin = async (req, res) => {
    try {
        const { email, password } = req.body;

        // Check required fields
        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: "Email and password are required",
            });
        }

        // Find admin by email
        const admin = await userModal
            .findOne({
                email: email.toLowerCase().trim(),
                role: "superadmin",
            })
            .select("+password");

        if (!admin || !admin.password) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password",
            });
        }

        // Check account status
        if (!admin.isActive || admin.forceLogout) {
            return res.status(403).json({
                success: false,
                message: "Admin account is inactive. Please contact support.",
            });
        }

        // Verify password
        const isPasswordCorrect = await admin.comparePassword(password);

        if (!isPasswordCorrect) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password",
            });
        }

        // Generate session ID
        const sessionId = crypto.randomUUID();

        // Generate JWT token
        const token = jwt.sign(
            {
                id: admin._id,
                role: admin.role,
                email: admin.email,
                sessionId,
            },
            process.env.JWT_SECRET,
            { expiresIn: "7d" }
        );

        // Update last login
        admin.lastLogin = new Date();
        admin.sessionId = sessionId;
        admin.forceLogout = false;

        await admin.save();

        return res.status(200).json({
            success: true,
            message: "Admin login successful",
            token,
            admin: {
                id: admin._id,
                name: admin.name,
                email: admin.email,
                role: admin.role,
            },
        });
    } catch (error) {
        console.log("Admin Login Error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message,
        });
    }
};

// ======================================
// GET ADMIN PROFILE
// ======================================
export const getAdminProfile = async (req, res) => {
    try {
        return res.status(200).json({
            success: true,
            message: "Admin profile fetched successfully",
            admin: req.user,
        });
    } catch (error) {
        console.log("Admin Profile Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to fetch admin profile",
        });
    }
};
