import jwt from "jsonwebtoken";
import crypto from "crypto";
import redis from "../../middlewares/redis.js";
import otpModal from "../../models/otp.modal.js";
import Wishlist from "../../models/wishlist.model.js";
import { deleteLocalFile } from "../../config/multer.js";
import userModal from "../../models/roleWiseModal/user.modal.js";
import bcrypt from "bcryptjs/dist/bcrypt.js";
import sellerModal from "../../models/roleWiseModal/seller.modal.js";
import riderModal from "../../models/roleWiseModal/rider.modal.js";
import orderModal from "../../models/order.modal.js";
import walletSystemModal from "../../models/walletSystem.modal.js";
import mongoose from "mongoose";
import { OAuth2Client } from "google-auth-library";

const googleOAuthClient = new OAuth2Client();

const verifyGoogleCredential = async (credential) => {
    if (!globalThis.process.env.GOOGLE_CLIENT_ID) {
        const error = new Error("Google sign-in is not configured on the backend.");
        error.status = 503;
        throw error;
    }

    if (typeof credential !== "string" || !credential.trim()) {
        const error = new Error("A Google ID token is required.");
        error.status = 400;
        throw error;
    }

    let ticket;
    try {
        ticket = await googleOAuthClient.verifyIdToken({
            idToken: credential,
            audience: globalThis.process.env.GOOGLE_CLIENT_ID,
        });
    } catch {
        const error = new Error("Google sign-in could not be verified. Please try again.");
        error.status = 401;
        throw error;
    }

    const payload = ticket.getPayload();
    if (!payload?.sub || !payload.email || payload.email_verified !== true) {
        const error = new Error("A verified Google email address is required.");
        error.status = 401;
        throw error;
    }

    return {
        googleId: payload.sub,
        email: payload.email.toLowerCase().trim(),
        name: payload.name || "",
        avatar: payload.picture,
    };
};

const getGoogleUser = async ({ googleId, email }) => {
    const linkedUser = await userModal.findOne({ googleId });
    if (linkedUser) return linkedUser;

    const matchingUsers = await userModal.find({ email }).limit(2);
    if (matchingUsers.length > 1) {
        const error = new Error(
            "More than one account uses this email. Please contact support to link your account.",
        );
        error.status = 409;
        throw error;
    }

    return matchingUsers[0] || null;
};

const createGoogleSession = async (user) => {
    const sessionId = crypto.randomUUID();
    const token = generateToken(user, sessionId);

    if (redis) {
        await redis.setex(
            `USER_AUTH_SESSION:${user._id}`,
            60 * 60 * 24 * 7,
            sessionId,
        );
    }

    user.lastLogin = new Date();
    user.forceLogout = false;
    await user.save();

    return {
        success: true,
        token,
        user: {
            id: user._id,
            name: user.name,
            email: user.email,
            mobile: user.mobile,
            role: user.role,
            avatar: user.avatar || null,
        },
    };
};

const ensureGoogleUserCanLogin = (user, googleId) => {
    if (!user.isActive) {
        const error = new Error("Account inactive");
        error.status = 403;
        throw error;
    }

    if (user.isBlocked) {
        const error = new Error("Account blocked");
        error.status = 403;
        throw error;
    }

    if (user.googleId && user.googleId !== googleId) {
        const error = new Error("This account is linked to a different Google account.");
        error.status = 409;
        throw error;
    }
};

/* =========================
   JWT TOKEN GENERATOR
========================= */
export const generateToken = (user, sessionId) => {
    return jwt.sign(
        {
            id: user._id,
            role: user.role,
            email: user.email,
            sessionId
        },
        process.env.JWT_SECRET,
        { expiresIn: "7d" }
    );
};


//sendotp 
export const sendOtp = async (req, res) => {
    try {
        const mobile = String(req.body?.mobile || "").trim();

        if (!/^[6-9]\d{9}$/.test(mobile)) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid 10-digit mobile number"
            });
        }

        const otp = crypto.randomInt(100000, 1000000).toString();

        const response = await fetch(
            "https://control.msg91.com/api/v5/flow",
            {
                method: "POST",
                headers: {
                    accept: "application/json",
                    authkey: process.env.MSG91_AUTH_KEY,
                    "content-type": "application/json"
                },
                body: JSON.stringify({
                    template_id: process.env.MSG91_TEMPLATE_ID,
                    short_url: "0",
                    realTimeResponse: "1",
                    recipients: [
                        {
                            mobiles: `91${mobile}`,
                            OTP: otp
                        }
                    ]
                })
            }
        );

        const result = await response.json();

        if (!response.ok) {
            console.error("MSG91 ERROR:", result);

            return res.status(400).json({
                success: false,
                message: "Unable to send OTP",
                error: result
            });
        }

        await otpModal.deleteMany({ mobile });

        await otpModal.create({
            mobile,
            otp,
            expiresAt: new Date(Date.now() + 5 * 60 * 1000)
        });

        return res.status(200).json({
            success: true,
            message: "OTP sent successfully"
        });

    } catch (error) {
        console.error("SEND OTP ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to send OTP"
        });
    }
};


export const registerViaOtp = async (req, res) => {
    try {
        const mobile = String(req.body?.mobile ?? "").trim();
        const otp = String(req.body?.otp ?? "").trim();

        if (!mobile || !otp) {
            return res.status(400).json({
                success: false,
                message: "Mobile and OTP required"
            });
        }

        if (!/^[6-9]\d{9}$/.test(mobile)) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid 10-digit mobile number starting with 6-9"
            });
        }

        if (!/^\d{6}$/.test(otp)) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid 6-digit OTP"
            });
        }

        const otpRecord = await otpModal.findOne({ mobile, otp });

        if (!otpRecord || otpRecord.expiresAt < new Date()) {
            return res.status(400).json({
                success: false,
                message: "Invalid or expired OTP"
            });
        }

        // ✅ OTP valid → delete it
        await otpModal.deleteMany({ mobile });

        let user = await userModal.findOne({ mobile });
        let isNewUser = false;

        // 🔥 NEW USER → AUTO REGISTER
        if (!user) {
            user = await userModal.create({
                mobile,
                role: "customer",
                isVerified: true,
                isProfileComplete: false,
            });
            isNewUser = true;

            // ✅ wallet create
            await walletSystemModal.updateOne(
                { ownerId: user._id, ownerType: user.role },
                {
                    $setOnInsert: {
                        ownerId: user._id,
                        ownerType: user.role,
                        availableBalance: 0,
                        superCoinBalance: 0,
                        lockedBalance: 0,
                        currency: "INR",
                        status: "active"
                    }
                },
                { upsert: true }
            );
        } else {
            // ✅ existing user → wallet ensure
            await walletSystemModal.updateOne(
                { ownerId: user._id, ownerType: user.role },
                {
                    $setOnInsert: {
                        ownerId: user._id,
                        ownerType: user.role,
                        availableBalance: 0,
                        superCoinBalance: 0,
                        lockedBalance: 0,
                        currency: "INR",
                        status: "active"
                    }
                },
                { upsert: true }
            );
        }

        if (!user.name || !user.email) {
            isNewUser = true;
        }

        const sessionId = crypto.randomUUID();
        const token = generateToken(user, sessionId);
        // if (redis) {
        //     await redis.setex(
        //         `USER_AUTH_SESSION:${user._id}`,
        //         60 * 60 * 24 * 7,
        //         sessionId
        //     );
        // }
        return res.status(200).json({
            success: true,
            message: "Login successful",
            isNewUser,
            token,
            user
        });

    } catch (err) {
        console.error("REGISTER VIA OTP ERROR:", err.message);
        res.status(500).json({
            success: false,
            message: "OTP verification failed"
        });
    }
};




export const verifyOtp = async (req, res) => {
    try {
        const mobile = String(req.body?.mobile ?? "").trim();
        const otp = String(req.body?.otp ?? "").trim();

        if (!mobile || !otp) {
            return res.status(400).json({
                success: false,
                message: "Mobile and OTP are required"
            });
        }

        const otpRecord = await otpModal.findOne({ mobile });

        if (
            !otpRecord ||
            String(otpRecord.otp) !== String(otp).trim() ||
            otpRecord.expiresAt < new Date()
        ) {
            return res.status(401).json({
                success: false,
                message: "Invalid or expired OTP"
            });
        }

        let user = await userModal.findOne({ mobile });
        let isNewUser = false;

        // 🔥 NEW USER CASE
        if (!user) {
            user = await userModal.create({
                mobile,
                isProfileComplete: false
            });
            isNewUser = true;
        }

        const sessionId = crypto.randomUUID();
        const token = generateToken(user, sessionId);

        if (redis) {
            const SESSION_TTL = 60 * 60 * 24 * 7;
            await redis.setex(
                `USER_AUTH_SESSION:${user._id}`,
                SESSION_TTL,
                sessionId
            );
        }

        await otpModal.deleteOne({ mobile });

        return res.status(200).json({
            success: true,
            token,
            isNewUser,
            user: {
                id: user._id,
                mobile: user.mobile,
                name: user.name || null,
                email: user.email || null,
                role: user.role
            }
        });

    } catch (error) {
        console.error("VERIFY OTP ERROR:", error);
        return res.status(500).json({
            success: false,
            message: "OTP verification failed"
        });
    }
};


export const login = async (req, res) => {
    try {
        const { email, mobile, password, otp } = req.body;

        if ((!email && !mobile) || (!password && !otp)) {
            return res.status(400).json({
                success: false,
                message: "Email or mobile and password or OTP are required"
            });
        }

        const query = email
            ? { email: email.toLowerCase().trim() }
            : { mobile: mobile.trim() };

        const user = await userModal.findOne(query).select("+password");

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        if (!user.isActive) {
            return res.status(403).json({
                success: false,
                message: "Account inactive"
            });
        }

        if (user.isBlocked) {
            return res.status(403).json({
                success: false,
                message: "Account blocked",
                reason: user.blockReason || null
            });
        }


        if (password) {
            if (!user.password) {
                return res.status(400).json({
                    success: false,
                    message: "Password login not available for this account, use OTP"
                });
            }

            const isMatch = await user.comparePassword(password);

            if (!isMatch) {
                return res.status(401).json({
                    success: false,
                    message: "Invalid credentials"
                });
            }
        }


        if (otp) {
            const otpRecord = await otpModal.findOne({ mobile });

            if (
                !otpRecord ||
                otpRecord.otp !== Number(otp) ||
                otpRecord.expiresAt < new Date()
            ) {
                return res.status(401).json({
                    success: false,
                    message: "Invalid or expired OTP"
                });
            }

            await otpModal.deleteOne({ mobile });
        }

        const sessionId = crypto.randomUUID();
        const token = generateToken(user, sessionId);

        if (redis) {
            await redis.setex(
                `USER_AUTH_SESSION:${user._id}`,
                60 * 60 * 24 * 7,
                sessionId
            );
        }

        user.lastLogin = new Date();
        user.forceLogout = false;
        await user.save();

        return res.status(200).json({
            success: true,
            message: "Login successful",
            token,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                mobile: user.mobile,
                role: user.role,
                avatar: user.avatar || null
            }
        });

    } catch (error) {
        console.error("LOGIN ERROR:", error);
        return res.status(500).json({
            success: false,
            message: "Login failed"
        });
    }
};

export const getGoogleConfig = async (_req, res) => {
    const clientId = String(globalThis.process.env.GOOGLE_CLIENT_ID || "").trim();
    return res.status(200).json({
        success: true,
        configured: Boolean(clientId),
        clientId,
    });
};

const resolveGoogleCallbackUrl = (req) => {
    if (globalThis.process.env.GOOGLE_CALLBACK_URL) {
        return globalThis.process.env.GOOGLE_CALLBACK_URL.trim();
    }
    const protoHeader = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim();
    const hostHeader = String(req.headers["x-forwarded-host"] || req.get("host") || "").split(",")[0].trim();
    const protocol = protoHeader || req.protocol || "https";
    return `${protocol}://${hostHeader}/api/auth/google/callback`;
};

const resolveSafeFrontendOrigin = (rawOrigin) => {
    const fallback = String(globalThis.process.env.FRONTEND_URL || "https://wearaah.com").replace(/\/+$/, "");
    if (!rawOrigin || typeof rawOrigin !== "string") return fallback;
    try {
        const parsed = new URL(rawOrigin.trim());
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
            return parsed.origin;
        }
    } catch {
        // Ignore invalid origin
    }
    return fallback;
};

const resolveSafeRedirectPath = (rawPath) => {
    if (typeof rawPath === "string" && rawPath.startsWith("/") && !rawPath.startsWith("//")) {
        return rawPath;
    }
    return "/";
};

export const googleAuthRedirect = async (req, res) => {
    try {
        const clientId = String(globalThis.process.env.GOOGLE_CLIENT_ID || "").trim();
        const clientSecret = String(globalThis.process.env.GOOGLE_CLIENT_SECRET || "").trim();

        if (!clientId || !clientSecret) {
            return res.status(503).json({
                success: false,
                message: "Google OAuth credentials are not configured on the backend.",
            });
        }

        const frontendUrl = resolveSafeFrontendOrigin(
            req.query?.frontendUrl || req.headers.origin || req.headers.referer,
        );
        const redirectPath = resolveSafeRedirectPath(req.query?.redirect);
        const callbackUrl = resolveGoogleCallbackUrl(req);

        const state = jwt.sign(
            { frontendUrl, redirect: redirectPath },
            globalThis.process.env.JWT_SECRET,
            { expiresIn: "10m" },
        );

        const client = new OAuth2Client(clientId, clientSecret, callbackUrl);
        const authUrl = client.generateAuthUrl({
            access_type: "online",
            scope: ["openid", "email", "profile"],
            prompt: "select_account",
            state,
        });

        return res.redirect(authUrl);
    } catch (error) {
        console.error("GOOGLE REDIRECT ERROR:", error.message);
        return res.status(500).json({
            success: false,
            message: "Unable to start Google sign-in.",
        });
    }
};

export const googleAuthCallback = async (req, res) => {
    let frontendUrl = resolveSafeFrontendOrigin(globalThis.process.env.FRONTEND_URL);
    let redirectPath = "/";

    try {
        if (req.query?.state) {
            const decodedState = jwt.verify(
                String(req.query.state),
                globalThis.process.env.JWT_SECRET,
            );
            frontendUrl = resolveSafeFrontendOrigin(decodedState?.frontendUrl);
            redirectPath = resolveSafeRedirectPath(decodedState?.redirect);
        }
    } catch {
        // Keep default frontendUrl/redirectPath if state expired or invalid
    }

    const redirectWithError = (message) =>
        res.redirect(
            `${frontendUrl}/auth/google/callback#error=${encodeURIComponent(message)}&redirect=${encodeURIComponent(redirectPath)}`,
        );

    try {
        if (req.query?.error) {
            return redirectWithError(
                req.query.error === "access_denied"
                    ? "Google sign-in was cancelled."
                    : String(req.query.error),
            );
        }

        const code = String(req.query?.code || "").trim();
        if (!code) {
            return redirectWithError("Missing Google authorization code.");
        }

        const clientId = String(globalThis.process.env.GOOGLE_CLIENT_ID || "").trim();
        const clientSecret = String(globalThis.process.env.GOOGLE_CLIENT_SECRET || "").trim();
        if (!clientId || !clientSecret) {
            return redirectWithError("Google OAuth credentials are not configured on the backend.");
        }

        const callbackUrl = resolveGoogleCallbackUrl(req);
        const client = new OAuth2Client(clientId, clientSecret, callbackUrl);
        const { tokens } = await client.getToken(code);

        if (!tokens?.id_token) {
            return redirectWithError("Google did not return an ID token.");
        }

        const profile = await verifyGoogleCredential(tokens.id_token);
        const user = await getGoogleUser(profile);

        if (!user) {
            return res.redirect(
                `${frontendUrl}/auth/google/callback#requiresMobile=1&credential=${encodeURIComponent(tokens.id_token)}&email=${encodeURIComponent(profile.email)}&name=${encodeURIComponent(profile.name || "")}&redirect=${encodeURIComponent(redirectPath)}`,
            );
        }

        ensureGoogleUserCanLogin(user, profile.googleId);
        user.googleId = profile.googleId;
        user.isVerified = true;
        if (!user.name && profile.name) user.name = profile.name;
        if (profile.avatar) user.avatar = profile.avatar;

        const session = await createGoogleSession(user);
        return res.redirect(
            `${frontendUrl}/auth/google/callback#token=${encodeURIComponent(session.token)}&user=${encodeURIComponent(JSON.stringify(session.user))}&redirect=${encodeURIComponent(redirectPath)}`,
        );
    } catch (error) {
        console.error("GOOGLE CALLBACK ERROR:", error.message);
        return redirectWithError(error.message || "Google sign-in failed. Please try again.");
    }
};

export const googleLogin = async (req, res) => {
    try {
        const profile = await verifyGoogleCredential(req.body?.credential);

        let user = await getGoogleUser(profile);

        // New Google user - mobile number is optional
        if (!user) {
            user = await userModal.create({
                googleId: profile.googleId,
                email: profile.email,
                name: profile.name || "",
                avatar: profile.avatar || "",
                role: "customer",
                isVerified: true,
            });

            // Create wallet for new customer
            await walletSystemModal.updateOne(
                {
                    ownerId: user._id,
                    ownerType: user.role,
                },
                {
                    $setOnInsert: {
                        ownerId: user._id,
                        ownerType: user.role,
                        availableBalance: 0,
                        superCoinBalance: 0,
                        lockedBalance: 0,
                        currency: "INR",
                        status: "active",
                    },
                },
                { upsert: true }
            );
        } else {
            // Existing account - link Google account
            ensureGoogleUserCanLogin(user, profile.googleId);

            user.googleId = profile.googleId;
            user.isVerified = true;

            if (!user.name && profile.name) {
                user.name = profile.name;
            }

            if (profile.avatar) {
                user.avatar = profile.avatar;
            }
        }

        // Create login session
        const loginResponse = await createGoogleSession(user);

        return res.status(200).json(loginResponse);

    } catch (error) {
        console.error("GOOGLE LOGIN ERROR:", error);

        return res.status(
            error.status || (error.code === 11000 ? 409 : 500)
        ).json({
            success: false,
            message:
                error.code === 11000
                    ? "This Google account or email is already registered."
                    : error.message || "Google sign-in failed.",
        });
    }
};



export const registerGoogleUser = async (req, res) => {
    try {
        const profile = await verifyGoogleCredential(req.body?.credential);

        const mobile = String(req.body?.mobile ?? "").trim();
        const otp = String(req.body?.otp ?? "").trim();

        // Validate mobile
        if (!/^[6-9]\d{9}$/.test(mobile)) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid 10-digit mobile number starting with 6-9.",
            });
        }

        // Validate OTP
        if (!/^\d{6}$/.test(otp)) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid 6-digit verification code.",
            });
        }

        // Verify OTP
        const otpRecord = await otpModal.findOne({ mobile });

        if (
            !otpRecord ||
            String(otpRecord.otp) !== otp ||
            otpRecord.expiresAt < new Date()
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid or expired verification code.",
            });
        }

        // Find existing Google/email account
        const existingUser = await getGoogleUser(profile);

        // Check whether mobile belongs to another account
        const mobileOwner = await userModal.findOne({
            mobile: Number(mobile),
        });

        if (
            mobileOwner &&
            (
                !existingUser ||
                mobileOwner._id.toString() !== existingUser._id.toString()
            )
        ) {
            return res.status(409).json({
                success: false,
                message: "This mobile number is already linked to another account. Sign in with that account instead.",
            });
        }

        // Existing account: link Google and login
        if (existingUser) {
            ensureGoogleUserCanLogin(existingUser, profile.googleId);

            existingUser.googleId = profile.googleId;
            existingUser.isVerified = true;

            if (!existingUser.name && profile.name) {
                existingUser.name = profile.name;
            }

            if (profile.avatar) {
                existingUser.avatar = profile.avatar;
            }

            await otpModal.deleteOne({ mobile });

            return res.status(200).json(
                await createGoogleSession(existingUser)
            );
        }

        // Create new customer
        const user = await userModal.create({
            googleId: profile.googleId,
            email: profile.email,
            name: profile.name,
            avatar: profile.avatar,
            mobile: Number(mobile),
            role: "customer",
            isVerified: true,
        });

        // Create customer wallet
        await walletSystemModal.updateOne(
            {
                ownerId: user._id,
                ownerType: user.role,
            },
            {
                $setOnInsert: {
                    ownerId: user._id,
                    ownerType: user.role,
                    availableBalance: 0,
                    superCoinBalance: 0,
                    lockedBalance: 0,
                    currency: "INR",
                    status: "active",
                },
            },
            { upsert: true }
        );

        // Delete verified OTP
        await otpModal.deleteOne({ mobile });

        // Create login session
        return res.status(201).json(
            await createGoogleSession(user)
        );

    } catch (error) {
        console.error("GOOGLE REGISTRATION ERROR:", error);

        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "This email, Google account, or mobile number is already linked to another account.",
            });
        }

        return res.status(error.status || 500).json({
            success: false,
            message: error.message || "Google registration failed.",
        });
    }
};



export const logout = async (req, res) => {
    try {
        if (redis) {
            await redis.del(`USER_AUTH_SESSION:${req.user.id}`);
        }
        return res.json({
            success: true,
            message: "Logged out successfully"
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Logout failed"
        });
    }
};



export const updateProfile = async (req, res) => {
    try {
        const userId = req.user.id;

        const {
            name,
            email,
            // mobile,
            currentPassword,
            newPassword
        } = req.body;

        const user = await userModal.findById(userId).select("+password");

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }
        if (user.isBlocked) {
            return res.status(403).json({
                success: false,
                message: "Account is blocked"
            });
        }

        const updates = {};

        if (name) {
            if (!/^[a-zA-Z\s]{2,50}$/.test(name)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid name format"
                });
            }
            updates.name = name.trim();
        }

        if (email) {
            const normalizedEmail = String(email).toLowerCase().trim();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid email format"
                });
            }
            if (normalizedEmail !== user.email) {
                const exists = await userModal.findOne({ email: normalizedEmail });

                if (exists) {
                    return res.status(409).json({
                        success: false,
                        message: "Email already in use"
                    });
                }

                updates.email = normalizedEmail;
            }
        }

        if ((updates.name || user.name) && (updates.email || user.email)) {
            updates.isProfileComplete = true;
        }

        /* =========================
           MOBILE
        ========================= */
        // if (mobile && mobile !== user.mobile) {

        //     if (!/^[6-9]\d{9}$/.test(mobile)) {
        //         return res.status(400).json({
        //             success: false,
        //             message: "Invalid mobile number"
        //         });
        //     }

        //     const exists = await userModal.findOne({ mobile });

        //     if (exists) {
        //         return res.status(409).json({
        //             success: false,
        //             message: "Mobile already in use"
        //         });
        //     }

        //     // updates.mobile = mobile;
        //     updates.isVerified = false;
        // }

        /* =========================
           PASSWORD CHANGE
        ========================= */
        if (currentPassword && newPassword) {

            const isMatch = await bcrypt.compare(
                currentPassword,
                user.password
            );

            if (!isMatch) {
                return res.status(401).json({
                    success: false,
                    message: "Current password incorrect"
                });
            }

            if (newPassword.length < 6) {
                return res.status(400).json({
                    success: false,
                    message: "Password must be at least 6 characters"
                });
            }

            updates.password = newPassword;
        }

        if (req.file) {
            if (user.avatar) {
                deleteLocalFile(user.avatar);
            }

            updates.avatar = `/uploads/${req.file.filename}`;
        }


        const updatedUser = await userModal.findByIdAndUpdate(
            userId,
            updates,
            { new: true, runValidators: true }
        ).select("-password");


        // if (redis) {
        //     await redis.del(`USER_PROFILE_LIONESS:${userId}`);
        // }

        return res.status(200).json({
            success: true,
            message: "Profile updated successfully",
            user: updatedUser
        });

    } catch (error) {
        console.error("UPDATE PROFILE ERROR:", error);
        return res.status(500).json({
            success: false,
            message: "Profile update failed"
        });
    }
};

// export const updateUserStatus = async (req, res) => {
//     try {
//         console.log("Updating user status with data:", req.params, req.body);
//         const userId = req.params.id;
//         const {  blockReason, isActive } = req.body;

//         const user = await userModal.findById(userId);

//         if (!user) {
//             return res.status(404).json({
//                 success: false,
//                 message: "User not found"
//             });
//         }

//         const updates = {};

//         if (isActive !== undefined) {
//             updates.isActive = isActive;
//             updates.forceLogout = true;
//         }

//         if (isBlocked !== undefined) {

//             if (isBlocked && !blockReason) {
//                 return res.status(400).json({
//                     success: false,
//                     message: "Block reason is required when blocking a user"
//                 });
//             }

//             updates.isActive = isActive;
//             updates.blockReason =  blockReason;
//             updates.forceLogout = true;
//         }

//         const updatedUser = await userModal.findByIdAndUpdate(
//             userId,
//             updates,
//             { new: true, runValidators: true }
//         );

//         if (redis) {
//             await redis.del(`USER_PROFILE_LIONESS:${userId}`);
//         }

//         return res.status(200).json({
//             success: true,
//             message: "User status updated successfully",
//             user: updatedUser
//         });

//     } catch (error) {
//         console.error("UPDATE USER STATUS ERROR:", error);
//         return res.status(500).json({
//             success: false,
//             message: "User status update failed"
//         });
//     }
// };


export const updateUserStatus = async (req, res) => {
    try {
        console.log("Updating user status with data:", req.params, req.body);

        const userId = req.params.id;
        const { blockReason, isActive } = req.body;

        const user = await userModal.findById(userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        const updates = {};

        if (isActive !== undefined) {
            updates.isActive = isActive;
            updates.forceLogout = true;

            if (isActive === false && !blockReason) {
                return res.status(400).json({
                    success: false,
                    message: "Block reason is required when blocking a user"
                });
            }

            updates.blockReason = isActive === false ? blockReason : "";
        }

        const updatedUser = await userModal.findByIdAndUpdate(
            userId,
            updates,
            { new: true, runValidators: true }
        );

        if (redis) {
            await redis.del(`USER_PROFILE_LIONESS:${userId}`);
        }

        return res.status(200).json({
            success: true,
            message: "User status updated successfully",
            user: updatedUser
        });

    } catch (error) {
        console.error("UPDATE USER STATUS ERROR:", error);
        return res.status(500).json({
            success: false,
            message: "User status update failed"
        });
    }
};


export const getProfile = async (req, res) => {
    try {
        const userId = req.user.id;
        const redisKey = `USER_PROFILE:${userId}`;


        // if (redis) {
        //     const cached = await redis.get(redisKey);
        //     if (cached) {
        //         return res.json({
        //             success: true,
        //             source: "redis",
        //             ...JSON.parse(cached)
        //         });
        //     }
        // }


        const user = await userModal.findById(userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        let roleData = {};


        if (user.role === "customer") {
            const [totalOrders, totalWishlist] = await Promise.all([
                orderModal.countDocuments({ customerId: userId }),
                Wishlist.countDocuments({ user: userId })
            ]);

            roleData = {
                totalOrders,
                totalWishlist
            };
        }


        if (user.role === "seller") {
            const seller = await sellerModal.findOne({ userId });

            roleData = {
                shopName: seller?.shopName,
                totalProducts: seller?.totalProducts,
                totalOrders: seller?.totalOrders,
                totalRevenue: seller?.totalRevenue,
                kycStatus: seller?.kycStatus,
                isApproved: seller?.isApproved
            };
        }

        /* ================= RIDER ================= */

        if (user.role === "delivery_partner") {
            const rider = await riderModal.findOne({ userId });

            roleData = {
                totalDeliveries: rider?.totalDeliveries,
                completedDeliveries: rider?.completedDeliveries,
                totalEarnings: rider?.totalEarnings,
                isOnline: rider?.isOnline,
                kycStatus: rider?.kycStatus
            };
        }

        const responseData = {
            user,
            roleData
        };


        // if (redis) {
        //     await redis.setex(redisKey, 3600, JSON.stringify(responseData));
        // }

        return res.json({
            role: user.role,
            success: true,
            source: "db",
            ...responseData
        });

    } catch (error) {
        console.error("GET PROFILE ERROR:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to fetch profile"
        });
    }
};


export const getSellerProfile = async (req, res) => {
    try {
        const sellerId = req.params.id;
        // console.log("Fetching seller profile for user ID:", req.user);

        // ✅ 1. Auth validation
        if (!sellerId || !mongoose.Types.ObjectId.isValid(sellerId)) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized access"
            });
        }

        // ✅ 2. Query with projection + lean (FAST)
        const seller = await sellerModal
            .findOne({ userId: sellerId })
            .populate("userId", "name email mobile avatar platformId")

            .lean();

        // ✅ 3. Not found check
        if (!seller) {
            return res.status(404).json({
                success: false,
                message: "Seller not found"
            });
        }

        // ✅ 4. Blocked / Suspended protection
        if (["blocked", "suspended"].includes(seller.status)) {
            return res.status(403).json({
                success: false,
                message: `Seller is ${seller.status}`
            });
        }



        // ✅ 6. Final response
        return res.status(200).json({
            success: true,
            message: "Seller profile fetched successfully",
            seller
        });

    } catch (error) {
        console.error("GET SELLER PROFILE ERROR:", error);

        return res.status(500).json({
            success: false,
            message: error.message || "Internal server error"
        });
    }
};









export const getMyWallet = async (req, res) => {
    try {
        const userId = req.user.id;

        const wallet = await walletSystemModal
            .findOne({ ownerId: userId })
            .select("availableBalance lockedBalance superCoinBalance")
            .lean();

        // if (!wallet) {
        //     return res.status(404).json({
        //         success: false,
        //         message: "Wallet not found"
        //     });
        // }
        const available = wallet.availableBalance || 0;
        const superCoinBalance = wallet.superCoinBalance || 0;

        return res.status(200).json({
            success: true,
            availableBalance: available,
            superCoinBalance
        });

    } catch (error) {
        console.log("fetching wallet api", error)
        // return res.status(500).json({
        //     success: false,
        //     message: error.message
        // });
    }
};



// admin controller // admin controller // admin controller // admin controller 
// admin controller // admin controller // admin controller // admin controller 
// admin controller // admin controller // admin controller // admin controller 
// admin controller // admin controller // admin controller // admin controller 


export const getAllUsers = async (req, res) => {
    try {

        const {
            page = 1,
            limit = 10,
            search,
            role,
            isActive,
            isBlocked,
            sortBy = "createdAt",
            order = "desc",
            startDate,
            endDate
        } = req.query;

        const skip = (page - 1) * limit;

        /* ================= FILTER ================= */

        let filter = {};

        if (role) filter.role = role;

        if (isActive !== undefined) filter.isActive = isActive === "true";

        if (isBlocked !== undefined) filter.isBlocked = isBlocked === "true";


        if (startDate || endDate) {
            filter.createdAt = {};
            if (startDate) filter.createdAt.$gte = new Date(startDate);
            if (endDate) filter.createdAt.$lte = new Date(endDate);
        }


        if (search) {
            const isNumber = !isNaN(search);
            filter.$or = [
                { name: { $regex: search, $options: "i" } },
                { email: { $regex: search, $options: "i" } },
                // { mobile: { $regex: search, $options: "i" } },
                { platformId: { $regex: search, $options: "i" } }
            ];
            // 👉 Only add mobile if it's number
            if (isNumber) {
                filter.$or.push({ mobile: Number(search) });
            }
        }

        const sortOrder = order === "asc" ? 1 : -1;

        const users = await userModal
            .find(filter)
            .sort({ [sortBy]: sortOrder })
            .skip(skip)
            .limit(Number(limit));


        const totalUsers = await userModal.countDocuments(filter);

        return res.status(200).json({
            success: true,

            pagination: {
                totalUsers,
                currentPage: Number(page),
                totalPages: Math.ceil(totalUsers / limit),
                limit: Number(limit),
                hasNextPage: page * limit < totalUsers,
                hasPrevPage: page > 1
            },

            filters: {
                role,
                isActive,
                isBlocked,
                search
            },

            users
        });

    } catch (error) {
        console.error("GET ALL USERS ERROR:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to fetch users"
        });
    }
};

export const updateUserKycStatus = async (req, res) => {
    try {
        const { userId } = req.params;
        const { action, reason } = req.body;

        if (!userId || !action) {
            return res.status(400).json({
                success: false,
                message: "userId and action are required"
            });
        }

        const user = await userModal.findById(userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        /* ================= ACTION HANDLER ================= */

        switch (action) {

            case "block":
                user.isBlocked = true;
                user.forceLogout = true;
                user.blockReason = reason || "Blocked by admin";
                user.isActive = false;
                break;

            case "unblock":
                user.isBlocked = false;
                user.blockReason = null;
                user.isActive = true;
                break;

            case "activate":
                user.isActive = true;
                break;

            case "deactivate":
                user.isActive = false;
                user.forceLogout = true;
                break;

            default:
                return res.status(400).json({
                    success: false,
                    message: "Invalid action"
                });
        }

        await user.save();

        /* ========= FORCE LOGOUT WHEN BLOCKED ========= */

        if (action === "block" && redis) {
            await redis.del(`USER_AUTH_SESSION:${user._id}`);
        }

        return res.status(200).json({
            success: true,
            message: `User ${action} successful`,
            user
        });

    } catch (error) {
        console.error("UPDATE USER STATUS ERROR:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to update user status"
        });
    }
};
