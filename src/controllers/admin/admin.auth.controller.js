
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { OAuth2Client } from "google-auth-library";
import userModal from "../../models/roleWiseModal/user.modal.js";

const googleOAuthClient = new OAuth2Client();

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
        console.log("Admin Login Error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

// ======================================
// ADMIN GOOGLE LOGIN
// ======================================
export const adminGoogleLogin = async (req, res) => {
    try {
        const { credential } = req.body;

        const clientId = process.env.GOOGLE_CLIENT_ID;

        if (!clientId) {
            return res.status(503).json({
                success: false,
                message: "Google authentication is not configured.",
            });
        }

        if (!credential) {
            return res.status(400).json({
                success: false,
                message: "Google credential is required.",
            });
        }

        // Verify Google ID Token
        let ticket;

        try {
            ticket = await googleOAuthClient.verifyIdToken({
                idToken: credential,
                audience: clientId,
            });
        } catch {
            return res.status(401).json({
                success: false,
                message: "Google authentication failed. Please try again.",
            });
        }

        const payload = ticket.getPayload();

        if (
            !payload?.sub ||
            !payload?.email ||
            payload.email_verified !== true
        ) {
            return res.status(401).json({
                success: false,
                message: "Verified Google email is required.",
            });
        }

        const email = payload.email.toLowerCase().trim();

        // Only existing Super Admin can login
        const admin = await userModal.findOne({
            email,
            role: "superadmin",
        });

        if (!admin) {
            return res.status(403).json({
                success: false,
                message: "No Super Admin account found with this Google email.",
            });
        }

        if (!admin.isActive || admin.forceLogout) {
            return res.status(403).json({
                success: false,
                message: "Admin account is inactive. Please contact support.",
            });
        }

        // Do not allow replacing an already linked Google account
        if (admin.googleId && admin.googleId !== payload.sub) {
            return res.status(403).json({
                success: false,
                message: "This admin account is linked to another Google account.",
            });
        }

        // Link Google account on first successful login
        if (!admin.googleId) {
            admin.googleId = payload.sub;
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
            message: "Google Admin login successful",
            token,
            admin: {
                id: admin._id,
                name: admin.name,
                email: admin.email,
                role: admin.role,
            },
        });

    } catch (error) {
        console.log("Admin Google Login Error:", error);

        return res.status(500).json({
            success: false,
            message: "Google login failed.",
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
