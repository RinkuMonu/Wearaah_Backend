import express from "express";

import { protect } from "../middlewares/auth.middleware.js";
import { upload } from "../config/multer.js";
import { getAllUsers, getGoogleConfig, getMyWallet, getProfile, getSellerProfile, googleAuthCallback, googleAuthRedirect, googleLogin, login, logout, registerGoogleUser, registerViaOtp, updateProfile, updateUserKycStatus, updateUserStatus, verifyOtp } from "../controllers/auth/auth.controller.js";
import { isBothRole, isSeller, isSuperAdmin } from "../middlewares/role.middleware.js";

const authRoute = express.Router();

authRoute.post("/verifyotp", verifyOtp);
authRoute.post("/register/via/otp", registerViaOtp);
authRoute.post("/login", login);
authRoute.get("/google/config", getGoogleConfig);
authRoute.get("/google/redirect", googleAuthRedirect);
authRoute.get("/google/callback", googleAuthCallback);
authRoute.post("/google", googleLogin);
authRoute.post("/google/register", registerGoogleUser);
authRoute.post("/logout", logout);
authRoute.get("/me", protect, getProfile);
authRoute.get("/seller/me/:id", protect, isBothRole, getSellerProfile);
authRoute.get("/get/wallet", protect, getMyWallet);
authRoute.get("/alluser", protect, isSuperAdmin, getAllUsers);
authRoute.put("/update", protect, upload.single("avatar"), updateProfile);
authRoute.put("/update/user/status/:id", protect, updateUserStatus);

// super admin route isSuperAdmin isSuperAdmin
// super admin route isSuperAdmin isSuperAdmin
// super admin route isSuperAdmin isSuperAdmin
// super admin route isSuperAdmin isSuperAdmin
authRoute.put("/update-status", protect, isSuperAdmin, updateUserKycStatus);

export default authRoute;
