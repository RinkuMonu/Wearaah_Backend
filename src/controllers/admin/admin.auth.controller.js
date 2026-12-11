
import crypto from "crypto";
import jwt from "jsonwebtoken";
import userModal from "../../models/roleWiseModal/user.modal.js";

// ======================================
// ADMIN LOGIN WITH EMAIL & PASSWORD
// ======================================
export const adminLogin = async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: "Email and password are required",
            });
        }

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

        if (!admin.isActive || admin.forceLogout) {
            return res.status(403).json({
                success: false,
                message: "Admin account is inactive. Please contact support.",
            });
        }

        const isPasswordCorrect = await admin.comparePassword(password);

        if (!isPasswordCorrect) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password",
            });
        }

        const sessionId = crypto.randomUUID();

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
        console.error("ADMIN LOGIN ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error",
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
        console.error("ADMIN PROFILE ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to fetch admin profile",
        });
    }
};
