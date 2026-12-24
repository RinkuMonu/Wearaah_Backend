import express from "express";
import cors from "cors";
import dotenv from "dotenv";
dotenv.config({ path: "../.env" });
import connectDB from "./config/db.js";
import http from "http";
import adminRoutes from "./routes/admin.routes.js";
import authRoute from "./routes/auth.route.js";
import categoryRoute from "./routes/category.routes.js";
import collectionRoute from "./routes/collection.routes.js";
import addvarintRoute from "./routes/addvariantroute.js";
import subcategoryRoute from "./routes/subcategory.js";
import orderRoutes from "./routes/order.routes.js";
import contactRoutes from "./routes/contact.routes.js";
import bannerRoutes from "./routes/banner.routes.js";
import festivalOfferRoutes from "./routes/festivalOffer.routes.js";
import faqRoutes from "./routes/faq.routes.js";
import newsletterRoutes from "./routes/newsletter.routes.js";
import reviewRoutes from "./routes/review.routes.js";
import wishlistRoutes from "./routes/wishlist.routes.js";
import cartRoutes from "./routes/cart.routes.js";
import couponRoutes from "./routes/coupon.routes.js";
import otproute from "./routes/otp.route.js";
import riderkycRoute from "./routes/riderKyc.route.js";
import sellerkycRoute from "./routes/sellerKyc.route.js";
import brandRoute from "./routes/brand.route.js";
import matrixDashboard from "./routes/matrix.dashboard.js";
import leadrouter from "./routes/leadControl.route.js";
import orderQueue from "./queues/orderQueues/order.queue.js";
import walletTrancation from "./routes/ReportsRoute/report.route.js";
import franchiseRoutes from "./routes/franchise/franchise.routes.js"
import Seller from "./models/roleWiseModal/seller.modal.js";
import contactUsLeadRoutes from "./routes/leadRoute/contactUsLead.routes.js";

import addresRouter from "./routes/address.router.js";
import withdrawalReq from "./routes/withdrawal.routes.js";
import adminAuthRoutes from "./routes/admin/admin.auth.routes.js";
import adminDashboardRoutes from "./routes/admin/admin.dashboard.routes.js";
import adminOperationsRoutes from "./routes/admin/admin.operations.routes.js";
import adminOrderRoutes from "./routes/admin/admin.order.routes.js";
import adminNotificationRoutes from "./routes/admin/admin.notification.routes.js";
import adminUserRoutes from "./routes/admin/admin.user.routes.js";
import productVideoRoutes from "./routes/admin/admin.productvideo.routes.js";
import publicVideoRoutes from "./routes/video.routes.js";
import homeBannerVideoRoutes from "./routes/homeBannerVideo.routes.js";
import {
  publicNavbarMenuBannerRoutes,
  adminNavbarMenuBannerRoutes,
} from "./routes/navbarMenuBanner.routes.js";
import {
  publicAnnouncementBarRoutes,
  adminAnnouncementBarRoutes,
} from "./routes/announcementBar.routes.js";
import productComboRoutes from "./routes/admin/admin.productcombo.routes.js";
import publicComboRoutes from "./routes/combo.routes.js";
import rackProductRoutes from "./routes/rackProduct.routes.js";
import announcementBarRoutes from "./routes/announcementBar.routes.js";

import path from "path";
import multer from "multer";
import { createRateLimiter } from "./middlewares/rateLimit.middleware.js";
const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
import { initSocket } from "./config/socket.js";
import { setupBullBoard } from "./QueueMonitoring/MonitoringQu.js";
import { setupSwagger } from "./config/swagger.js";
import testRouter from "./routes/TestRoute/test.route.js";
import mensJeansRoutes from "./routes/mensJeans.routes.js";
import franchiseEnquiryRoutes from "./routes/franchiseEnquiry.routes.js";
const server = http.createServer(app);
// dotenv.config();
connectDB();
setupBullBoard(app);
setupSwagger(app);
console.log(
    "GOOGLE_CLIENT_ID loaded:",
    Boolean(process.env.GOOGLE_CLIENT_ID)
);

app.use(
    cors({
        origin: true,
        credentials: true,
        methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization"],
    })
);
initSocket(server);

// app.use(cors("*")); 
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
// test routes elastic search and redis and welcome message
app.use("/api/test", testRouter);
app.use("/api/products", mensJeansRoutes);
// Root & API Health Check
app.get(["/", "/api"], (req, res) => {
    res.status(200).json({
        success: true,
        message: "Wearaah Luxury API Server is running",
        status: "healthy",
        timestamp: new Date().toISOString(),
        endpoints: {
            products: "/api/product/web",
            categories: "/api/category",
            subcategories: "/api/subcategory",
            banners: "/api/banner",
            brands: "/api/brand/web",
            faqs: "/api/faq",
            docs: "/api-docs"
        }
    });
});



//admin routes
app.use("/api/admin/auth", adminAuthRoutes);
app.use("/api/admin/dashboard", adminDashboardRoutes);
app.use("/api/admin/orders", adminOrderRoutes);
app.use("/api/admin/notifications", adminNotificationRoutes);
app.use("/api/admin/users", adminUserRoutes);
//admin video routes (mounted before /api/admin so public /api/admin/video/public is not intercepted by adminOperationsRoutes)
app.use("/api/admin/video", productVideoRoutes);
app.use("/api/videos", publicVideoRoutes);
app.use("/api/admin/banner-videos", homeBannerVideoRoutes);
app.use("/api/admin/navbar-menu-banners", adminNavbarMenuBannerRoutes);
app.use("/api/admin/announcement-bar", adminAnnouncementBarRoutes);
app.use("/api/admin", adminOperationsRoutes);

//contactuslead
app.use("/api/contact-leads", contactUsLeadRoutes);

// Franchise Enquiries
app.use("/api/franchise", franchiseRoutes);

// Admin Product Combo Routes
app.use("/api/admin/combos", productComboRoutes);
app.use("/api/combos", publicComboRoutes);
app.use("/api/rack-products", rackProductRoutes);
//service route 
app.use(
    "/uploads",
    express.static(path.join(process.cwd(), "uploads"))
);

const otpLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 15,
    message: "Too many OTP requests. Please wait a minute and try again.",
});

const authLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 40,
    message: "Too many authentication attempts. Please try again shortly.",
});

app.use("/api/otp", otpLimiter, otproute);
// auth routes
app.use("/api/auth", authLimiter, authRoute);
//seller routes
app.use("/api/das", matrixDashboard);
//seller routes
app.use("/api/seller", sellerkycRoute);
//rider routes
app.use("/api/rider", riderkycRoute);
//product routes
app.use("/api/brand", brandRoute);

app.use("/api/product", (req, res, next) => {
    console.log("ADMIN PRODUCT ROUTE HIT:", req.method, req.originalUrl);
    next();
}, adminRoutes);

app.use("/api/category", categoryRoute);
app.use("/api/collection", collectionRoute);
app.use("/api/subcategory", subcategoryRoute);
app.use("/api/variant", addvarintRoute);
// withdrawal request
app.use("/api/withdrawalreq", withdrawalReq)
// other routes
app.use("/api/order", orderRoutes);
app.use("/api/trancation", walletTrancation);
app.use("/api/contact", contactRoutes);

console.log("BANNER ROUTES LOADED");

app.use("/api/banner", bannerRoutes);
app.use("/api/banner-videos", homeBannerVideoRoutes);
app.use("/api/navbar-menu-banners", publicNavbarMenuBannerRoutes);
app.use("/api/announcement-bar", publicAnnouncementBarRoutes);
app.use("/api/festival-offer", festivalOfferRoutes);
app.use("/api/announcements", announcementBarRoutes);
app.use("/api/faq", faqRoutes);
app.use("/api/newsletter", newsletterRoutes);
app.use("/api/review", reviewRoutes);
app.use("/api/wishlist", wishlistRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/coupon", couponRoutes);
app.use("/api/address", addresRouter);
app.use("/api/franchise", franchiseEnquiryRoutes);
// Lead route
app.use("/api/leads", leadrouter)

app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError) {
        // console.error("Multer Error:", err);
        return res.status(400).json({
            success: false,
            message: "File upload error: " + err.message
        });
    }
    if (err) {
        // console.error("Error:", err);
        return res.status(400).json({
            success: false,
            message: err.message
        });
    }

    next();
});

export default app;

const PORT = process.env.PORT || 5001;
app.get("/api/debug/seller/:id", async (req, res) => {
    try {
        const id = req.params.id;

        const byId = await Seller.findById(id)
            .select("_id userId shopName");

        const byUserId = await Seller.findOne({ userId: id })
            .select("_id userId shopName");

        return res.status(200).json({
            success: true,
            searchedId: id,
            sellerFoundBySellerId: byId,
            sellerFoundByUserId: byUserId
        });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});

process.on("unhandledRejection", (reason) => {
    console.error("Unhandled Promise Rejection:", reason);
});

process.on("uncaughtException", (err) => {
    console.error("Uncaught Exception:", err);
});



