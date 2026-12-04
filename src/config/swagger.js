import swaggerUi from "swagger-ui-express";

const jsonResponse = (description = "Successful response") => ({
  description,
  content: {
    "application/json": {
      schema: { $ref: "#/components/schemas/ApiResponse" },
    },
  },
});

const idParam = (name = "id", description = "Resource ID") => ({
  name,
  in: "path",
  required: true,
  schema: { type: "string" },
  description,
});

const queryParam = (name, type = "string", description = "") => ({
  name,
  in: "query",
  required: false,
  schema: { type },
  description,
});

const jsonBody = (properties, required = []) => ({
  required: true,
  content: {
    "application/json": {
      schema: {
        type: "object",
        ...(required.length ? { required } : {}),
        properties,
      },
    },
  },
});

const multipartBody = (properties) => ({
  required: true,
  content: {
    "multipart/form-data": {
      schema: {
        type: "object",
        properties,
      },
    },
  },
});

const authSecurity = [{ bearerAuth: [] }];

export const swaggerSpec = {
  openapi: "3.0.3",
  info: {
    title: "Wearaah Luxury API",
    version: "1.0.0",
    description:
      "REST API documentation for the Wearaah Backend (E-commerce, Admin Panel, Seller & Rider KYC, Orders, and Analytics).",
  },
  servers: [
    {
      url: "/",
      description: "Current server",
    },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "Paste your JWT token (without the 'Bearer ' prefix)",
      },
    },
    schemas: {
      ApiResponse: {
        type: "object",
        properties: {
          success: { type: "boolean", example: true },
          message: { type: "string", example: "Operation successful" },
        },
      },
    },
  },
  tags: [
    { name: "Health & Test" },
    { name: "Admin Auth" },
    { name: "Admin Dashboard" },
    { name: "Admin Orders" },
    { name: "Admin Users" },
    { name: "Auth & OTP" },
    { name: "Products" },
    { name: "Variants & Search" },
    { name: "Categories" },
    { name: "Subcategories" },
    { name: "Brands" },
    { name: "Banners" },
    { name: "Cart" },
    { name: "Wishlist" },
    { name: "Coupons" },
    { name: "Orders" },
    { name: "Addresses" },
    { name: "Reviews" },
    { name: "Seller & Rider KYC" },
    { name: "Wallet & Withdrawals" },
    { name: "Metrics & Reports" },
    { name: "Content & Leads" },
  ],
  paths: {
    // Health & Test
    "/api": {
      get: {
        tags: ["Health & Test"],
        summary: "API health check",
        responses: { 200: jsonResponse("Server is healthy") },
      },
    },
    "/api/test/welcome": {
      get: {
        tags: ["Health & Test"],
        summary: "Welcome test endpoint",
        responses: { 200: jsonResponse() },
      },
    },
    "/api/test/test_redis": {
      get: {
        tags: ["Health & Test"],
        summary: "Redis connectivity test",
        responses: { 200: jsonResponse() },
      },
    },

    // Admin Auth
    "/api/admin/auth/login": {
      post: {
        tags: ["Admin Auth"],
        summary: "Admin login",
        requestBody: jsonBody(
          {
            email: { type: "string", example: "admin@wearaah.com" },
            password: { type: "string", example: "********" },
          },
          ["email", "password"]
        ),
        responses: { 200: jsonResponse("JWT token and admin profile") },
      },
    },
    "/api/admin/auth/profile": {
      get: {
        tags: ["Admin Auth"],
        summary: "Get logged-in admin profile",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },

    // Admin Dashboard
    "/api/admin/dashboard": {
      get: {
        tags: ["Admin Dashboard"],
        summary: "Get admin dashboard overview",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },

    // Admin Orders
    "/api/admin/orders": {
      get: {
        tags: ["Admin Orders"],
        summary: "List all orders (Admin)",
        security: authSecurity,
        parameters: [
          queryParam("page", "integer"),
          queryParam("limit", "integer"),
          queryParam("status", "string"),
        ],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/admin/orders/{id}": {
      get: {
        tags: ["Admin Orders"],
        summary: "Get order details by ID (Admin)",
        security: authSecurity,
        parameters: [idParam("id", "Order ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/admin/orders/{id}/status": {
      put: {
        tags: ["Admin Orders"],
        summary: "Update order status (Admin)",
        security: authSecurity,
        parameters: [idParam("id", "Order ID")],
        requestBody: jsonBody({ status: { type: "string" } }, ["status"]),
        responses: { 200: jsonResponse() },
      },
    },

    // Admin Users
    "/api/admin/users": {
      get: {
        tags: ["Admin Users"],
        summary: "List all users (Admin)",
        security: authSecurity,
        parameters: [
          queryParam("page", "integer"),
          queryParam("limit", "integer"),
          queryParam("role", "string"),
          queryParam("search", "string"),
        ],
        responses: { 200: jsonResponse() },
      },
      post: {
        tags: ["Admin Users"],
        summary: "Create a user (Admin)",
        security: authSecurity,
        requestBody: jsonBody({
          name: { type: "string" },
          email: { type: "string" },
          mobile: { type: "string" },
          password: { type: "string" },
          role: { type: "string", enum: ["customer", "seller", "delivery_partner", "superadmin"] },
        }),
        responses: { 201: jsonResponse() },
      },
    },
    "/api/admin/users/{id}": {
      get: {
        tags: ["Admin Users"],
        summary: "Get user by ID (Admin)",
        security: authSecurity,
        parameters: [idParam("id", "User ID")],
        responses: { 200: jsonResponse() },
      },
      put: {
        tags: ["Admin Users"],
        summary: "Update user (Admin)",
        security: authSecurity,
        parameters: [idParam("id", "User ID")],
        requestBody: jsonBody({
          name: { type: "string" },
          email: { type: "string" },
          role: { type: "string" },
        }),
        responses: { 200: jsonResponse() },
      },
      delete: {
        tags: ["Admin Users"],
        summary: "Delete user (Admin)",
        security: authSecurity,
        parameters: [idParam("id", "User ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/admin/users/{id}/status": {
      put: {
        tags: ["Admin Users"],
        summary: "Update user active/block status (Admin)",
        security: authSecurity,
        parameters: [idParam("id", "User ID")],
        requestBody: jsonBody({
          isActive: { type: "boolean" },
          blockReason: { type: "string" },
        }),
        responses: { 200: jsonResponse() },
      },
    },

    // Auth & OTP
    "/api/otp/send": {
      post: {
        tags: ["Auth & OTP"],
        summary: "Send OTP to mobile number",
        requestBody: jsonBody({ mobile: { type: "string", example: "9876543210" } }, ["mobile"]),
        responses: { 200: jsonResponse() },
      },
    },
    "/api/auth/verifyotp": {
      post: {
        tags: ["Auth & OTP"],
        summary: "Verify OTP",
        requestBody: jsonBody(
          {
            mobile: { type: "string" },
            otp: { type: "string" },
          },
          ["mobile", "otp"]
        ),
        responses: { 200: jsonResponse() },
      },
    },
    "/api/auth/register/via/otp": {
      post: {
        tags: ["Auth & OTP"],
        summary: "Register user via OTP",
        requestBody: jsonBody({
          mobile: { type: "string" },
          otp: { type: "string" },
          name: { type: "string" },
          email: { type: "string" },
        }),
        responses: { 201: jsonResponse() },
      },
    },
    "/api/auth/login": {
      post: {
        tags: ["Auth & OTP"],
        summary: "User login",
        requestBody: jsonBody({
          mobile: { type: "string" },
          email: { type: "string" },
          password: { type: "string" },
        }),
        responses: { 200: jsonResponse() },
      },
    },
    "/api/auth/logout": {
      post: {
        tags: ["Auth & OTP"],
        summary: "Logout user",
        responses: { 200: jsonResponse() },
      },
    },
    "/api/auth/me": {
      get: {
        tags: ["Auth & OTP"],
        summary: "Get current user profile",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/auth/seller/me/{id}": {
      get: {
        tags: ["Auth & OTP"],
        summary: "Get seller profile by ID",
        security: authSecurity,
        parameters: [idParam("id", "Seller User ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/auth/get/wallet": {
      get: {
        tags: ["Auth & OTP"],
        summary: "Get logged-in user wallet",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/auth/alluser": {
      get: {
        tags: ["Auth & OTP"],
        summary: "Get all users (SuperAdmin)",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/auth/update": {
      put: {
        tags: ["Auth & OTP"],
        summary: "Update user profile",
        security: authSecurity,
        requestBody: multipartBody({
          name: { type: "string" },
          email: { type: "string" },
          avatar: { type: "string", format: "binary" },
        }),
        responses: { 200: jsonResponse() },
      },
    },
    "/api/auth/update/user/status/{id}": {
      put: {
        tags: ["Auth & OTP"],
        summary: "Update user status",
        security: authSecurity,
        parameters: [idParam("id", "User ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/auth/update-status": {
      put: {
        tags: ["Auth & OTP"],
        summary: "Update user KYC status (SuperAdmin)",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },

    // Products
    "/api/products": {
      get: {
        tags: ["Products"],
        summary: "Get products for storefront",
        parameters: [
          queryParam("page", "integer"),
          queryParam("limit", "integer"),
          queryParam("category", "string"),
          queryParam("subCategory", "string"),
          queryParam("gender", "string"),
          queryParam("search", "string"),
        ],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/products/mens-jeans": {
      get: {
        tags: ["Products"],
        summary: "Get Men's Jeans products",
        responses: { 200: jsonResponse() },
      },
    },
    "/api/product/web": {
      get: {
        tags: ["Products"],
        summary: "Get storefront products (paginated & filtered)",
        parameters: [
          queryParam("page", "integer"),
          queryParam("limit", "integer"),
          queryParam("category", "string"),
          queryParam("subCategory", "string"),
          queryParam("brand", "string"),
          queryParam("gender", "string"),
          queryParam("minPrice", "number"),
          queryParam("maxPrice", "number"),
          queryParam("sort", "string"),
          queryParam("search", "string"),
        ],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/product/featured": {
      get: {
        tags: ["Products"],
        summary: "Get featured products",
        parameters: [
          queryParam("type", "string", "trending | bestSelling | topRated | newArrival"),
          queryParam("limit", "integer"),
        ],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/product/related/{id}": {
      get: {
        tags: ["Products"],
        summary: "Get related products by product ID",
        parameters: [idParam("id", "Product ID"), queryParam("limit", "integer")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/product/getfilter": {
      get: {
        tags: ["Products"],
        summary: "Get available product filters",
        responses: { 200: jsonResponse() },
      },
    },
    "/api/product": {
      get: {
        tags: ["Products"],
        summary: "Get products (Seller / Admin)",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/product/qc-products": {
      get: {
        tags: ["Products"],
        summary: "Get QC products (Seller / Admin)",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/product/{id}": {
      get: {
        tags: ["Products"],
        summary: "Get product by ID",
        parameters: [idParam("id", "Product ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/product/products": {
      post: {
        tags: ["Products"],
        summary: "Create product (Seller / Admin)",
        security: authSecurity,
        requestBody: multipartBody({
          name: { type: "string" },
          description: { type: "string" },
          categoryId: { type: "string" },
          subCategoryId: { type: "string" },
          productImage: { type: "array", items: { type: "string", format: "binary" } },
        }),
        responses: { 201: jsonResponse() },
      },
    },
    "/api/product/products/{id}": {
      put: {
        tags: ["Products"],
        summary: "Update product",
        security: authSecurity,
        parameters: [idParam("id", "Product ID")],
        responses: { 200: jsonResponse() },
      },
      delete: {
        tags: ["Products"],
        summary: "Delete product (Seller)",
        security: authSecurity,
        parameters: [idParam("id", "Product ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/product/admin/products/{id}": {
      put: {
        tags: ["Products"],
        summary: "Admin update product",
        security: authSecurity,
        parameters: [idParam("id", "Product ID")],
        responses: { 200: jsonResponse() },
      },
    },

    // Variants & Search
    "/api/variant/globalsearch": {
      get: {
        tags: ["Variants & Search"],
        summary: "Global product & variant search",
        parameters: [queryParam("q", "string", "Search query")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/variant/autosuggest": {
      get: {
        tags: ["Variants & Search"],
        summary: "Search autosuggest",
        parameters: [queryParam("q", "string", "Prefix query")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/variant/products/{productId}/variants": {
      get: {
        tags: ["Variants & Search"],
        summary: "Get variants for a product",
        parameters: [idParam("productId", "Product ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/variant/{id}": {
      get: {
        tags: ["Variants & Search"],
        summary: "Get variant by ID",
        parameters: [idParam("id", "Variant ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/variant/admin/variants": {
      get: {
        tags: ["Variants & Search"],
        summary: "List all variants (Admin / Seller)",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/variant/admin/qc-variants/{productId}": {
      get: {
        tags: ["Variants & Search"],
        summary: "List QC variants for a product",
        security: authSecurity,
        parameters: [idParam("productId", "Product ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/variant/admin/products/{productId}/variants": {
      post: {
        tags: ["Variants & Search"],
        summary: "Create variant for product",
        security: authSecurity,
        parameters: [idParam("productId", "Product ID")],
        responses: { 201: jsonResponse() },
      },
    },
    "/api/variant/admin/variants/{id}": {
      put: {
        tags: ["Variants & Search"],
        summary: "Update variant",
        security: authSecurity,
        parameters: [idParam("id", "Variant ID")],
        responses: { 200: jsonResponse() },
      },
      delete: {
        tags: ["Variants & Search"],
        summary: "Delete variant",
        security: authSecurity,
        parameters: [idParam("id", "Variant ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/variant/admin/variant/{id}/status": {
      put: {
        tags: ["Variants & Search"],
        summary: "Update variant approval status",
        security: authSecurity,
        parameters: [idParam("id", "Variant ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/variant/bulkstockupdate": {
      put: {
        tags: ["Variants & Search"],
        summary: "Bulk update variant stock",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },

    // Categories
    "/api/category": {
      get: {
        tags: ["Categories"],
        summary: "Get all categories",
        responses: { 200: jsonResponse() },
      },
      post: {
        tags: ["Categories"],
        summary: "Create category",
        security: authSecurity,
        responses: { 201: jsonResponse() },
      },
    },
    "/api/category/nameonly": {
      get: {
        tags: ["Categories"],
        summary: "Get category IDs and names",
        responses: { 200: jsonResponse() },
      },
    },
    "/api/category/{id}": {
      get: {
        tags: ["Categories"],
        summary: "Get category by ID",
        parameters: [idParam("id", "Category ID")],
        responses: { 200: jsonResponse() },
      },
      put: {
        tags: ["Categories"],
        summary: "Update category",
        security: authSecurity,
        parameters: [idParam("id", "Category ID")],
        responses: { 200: jsonResponse() },
      },
      delete: {
        tags: ["Categories"],
        summary: "Delete category",
        security: authSecurity,
        parameters: [idParam("id", "Category ID")],
        responses: { 200: jsonResponse() },
      },
    },

    // Subcategories
    "/api/subcategory": {
      get: {
        tags: ["Subcategories"],
        summary: "Get all subcategories",
        responses: { 200: jsonResponse() },
      },
      post: {
        tags: ["Subcategories"],
        summary: "Create subcategory",
        security: authSecurity,
        responses: { 201: jsonResponse() },
      },
    },
    "/api/subcategory/nameonly": {
      get: {
        tags: ["Subcategories"],
        summary: "Get subcategory IDs and names",
        responses: { 200: jsonResponse() },
      },
    },
    "/api/subcategory/by-category/{categoryId}": {
      get: {
        tags: ["Subcategories"],
        summary: "Get subcategories by category ID or slug",
        parameters: [idParam("categoryId", "Category ID or slug"), queryParam("gender", "string")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/subcategory/{id}": {
      get: {
        tags: ["Subcategories"],
        summary: "Get subcategory by ID",
        parameters: [idParam("id", "Subcategory ID")],
        responses: { 200: jsonResponse() },
      },
      put: {
        tags: ["Subcategories"],
        summary: "Update subcategory",
        security: authSecurity,
        parameters: [idParam("id", "Subcategory ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/subcategory/status/{id}": {
      put: {
        tags: ["Subcategories"],
        summary: "Toggle subcategory status",
        security: authSecurity,
        parameters: [idParam("id", "Subcategory ID")],
        responses: { 200: jsonResponse() },
      },
    },

    // Brands & Banners
    "/api/brand": {
      get: {
        tags: ["Brands"],
        summary: "Get all brands",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
      post: {
        tags: ["Brands"],
        summary: "Create brand",
        security: authSecurity,
        responses: { 201: jsonResponse() },
      },
    },
    "/api/brand/web": {
      get: {
        tags: ["Brands"],
        summary: "Get brands for storefront",
        responses: { 200: jsonResponse() },
      },
    },
    "/api/brand/nameonly": {
      get: {
        tags: ["Brands"],
        summary: "Get brand IDs and names",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/brand/{id}": {
      get: {
        tags: ["Brands"],
        summary: "Get brand by ID",
        parameters: [idParam("id", "Brand ID")],
        responses: { 200: jsonResponse() },
      },
      put: {
        tags: ["Brands"],
        summary: "Update brand",
        parameters: [idParam("id", "Brand ID")],
        responses: { 200: jsonResponse() },
      },
      delete: {
        tags: ["Brands"],
        summary: "Delete brand (SuperAdmin)",
        security: authSecurity,
        parameters: [idParam("id", "Brand ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/brand/status/{id}": {
      patch: {
        tags: ["Brands"],
        summary: "Change brand status (SuperAdmin)",
        security: authSecurity,
        parameters: [idParam("id", "Brand ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/banner": {
      get: {
        tags: ["Banners"],
        summary: "Get all banners",
        responses: { 200: jsonResponse() },
      },
      post: {
        tags: ["Banners"],
        summary: "Create banner",
        requestBody: multipartBody({ image: { type: "string", format: "binary" } }),
        responses: { 201: jsonResponse() },
      },
    },
    "/api/banner/{id}": {
      get: {
        tags: ["Banners"],
        summary: "Get banner by ID",
        parameters: [idParam("id", "Banner ID")],
        responses: { 200: jsonResponse() },
      },
      put: {
        tags: ["Banners"],
        summary: "Update banner",
        security: authSecurity,
        parameters: [idParam("id", "Banner ID")],
        responses: { 200: jsonResponse() },
      },
      delete: {
        tags: ["Banners"],
        summary: "Delete banner",
        security: authSecurity,
        parameters: [idParam("id", "Banner ID")],
        responses: { 200: jsonResponse() },
      },
    },

    // Cart, Wishlist, Coupons
    "/api/cart": {
      get: {
        tags: ["Cart"],
        summary: "Get user cart",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/cart/add": {
      post: {
        tags: ["Cart"],
        summary: "Add item to cart",
        security: authSecurity,
        requestBody: jsonBody({
          productId: { type: "string" },
          variantId: { type: "string" },
          quantity: { type: "integer", example: 1 },
        }),
        responses: { 200: jsonResponse() },
      },
    },
    "/api/cart/updateCart": {
      put: {
        tags: ["Cart"],
        summary: "Update cart item quantity",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/cart/removecart/{id}": {
      delete: {
        tags: ["Cart"],
        summary: "Remove item from cart",
        security: authSecurity,
        parameters: [idParam("id", "Cart Item ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/wishlist": {
      get: {
        tags: ["Wishlist"],
        summary: "Get wishlist",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
      post: {
        tags: ["Wishlist"],
        summary: "Toggle product in wishlist",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/wishlist/move-to-cart": {
      post: {
        tags: ["Wishlist"],
        summary: "Move wishlist item to cart",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/coupon/apply": {
      post: {
        tags: ["Coupons"],
        summary: "Apply coupon",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/coupon/valid": {
      get: {
        tags: ["Coupons"],
        summary: "Get valid coupons",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/coupon": {
      get: {
        tags: ["Coupons"],
        summary: "List all coupons (SuperAdmin)",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
      post: {
        tags: ["Coupons"],
        summary: "Create coupon (SuperAdmin)",
        security: authSecurity,
        responses: { 201: jsonResponse() },
      },
    },
    "/api/coupon/{id}": {
      put: {
        tags: ["Coupons"],
        summary: "Update coupon (SuperAdmin)",
        security: authSecurity,
        parameters: [idParam("id", "Coupon ID")],
        responses: { 200: jsonResponse() },
      },
      delete: {
        tags: ["Coupons"],
        summary: "Delete coupon (SuperAdmin)",
        security: authSecurity,
        parameters: [idParam("id", "Coupon ID")],
        responses: { 200: jsonResponse() },
      },
    },

    // Orders & Addresses
    "/api/order": {
      post: {
        tags: ["Orders"],
        summary: "Create order",
        security: authSecurity,
        responses: { 201: jsonResponse() },
      },
    },
    "/api/order/paymentCallback": {
      post: {
        tags: ["Orders"],
        summary: "Payment gateway callback",
        responses: { 200: jsonResponse() },
      },
    },
    "/api/order/cancelorder/{id}": {
      post: {
        tags: ["Orders"],
        summary: "Cancel order",
        security: authSecurity,
        parameters: [idParam("id", "Order ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/order/my": {
      get: {
        tags: ["Orders"],
        summary: "Get customer orders",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/order/myAll": {
      get: {
        tags: ["Orders"],
        summary: "Get all orders (Admin / Seller)",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/order/unseen": {
      get: {
        tags: ["Orders"],
        summary: "Get unseen orders",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/order/mark-seen": {
      put: {
        tags: ["Orders"],
        summary: "Mark orders as seen",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/order/offlinePurchase": {
      put: {
        tags: ["Orders"],
        summary: "Generate offline purchase invoice",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/order/seller/accept/{orderId}": {
      patch: {
        tags: ["Orders"],
        summary: "Accept order by seller",
        security: authSecurity,
        parameters: [idParam("orderId", "Order ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/order/{id}": {
      get: {
        tags: ["Orders"],
        summary: "Get order by ID",
        security: authSecurity,
        parameters: [idParam("id", "Order ID")],
        responses: { 200: jsonResponse() },
      },
      delete: {
        tags: ["Orders"],
        summary: "Delete order (SuperAdmin)",
        security: authSecurity,
        parameters: [idParam("id", "Order ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/address": {
      get: {
        tags: ["Addresses"],
        summary: "Get user addresses",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
      post: {
        tags: ["Addresses"],
        summary: "Create address",
        security: authSecurity,
        responses: { 201: jsonResponse() },
      },
    },
    "/api/address/{id}": {
      get: {
        tags: ["Addresses"],
        summary: "Get single address",
        security: authSecurity,
        parameters: [idParam("id", "Address ID")],
        responses: { 200: jsonResponse() },
      },
      put: {
        tags: ["Addresses"],
        summary: "Update address",
        security: authSecurity,
        parameters: [idParam("id", "Address ID")],
        responses: { 200: jsonResponse() },
      },
      delete: {
        tags: ["Addresses"],
        summary: "Delete address",
        security: authSecurity,
        parameters: [idParam("id", "Address ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/address/set-default/{id}": {
      patch: {
        tags: ["Addresses"],
        summary: "Set default address",
        security: authSecurity,
        parameters: [idParam("id", "Address ID")],
        responses: { 200: jsonResponse() },
      },
    },

    // Reviews
    "/api/review": {
      get: {
        tags: ["Reviews"],
        summary: "Get reviews by variant",
        responses: { 200: jsonResponse() },
      },
      post: {
        tags: ["Reviews"],
        summary: "Create review",
        security: authSecurity,
        responses: { 201: jsonResponse() },
      },
    },
    "/api/review/getreviews": {
      get: {
        tags: ["Reviews"],
        summary: "Get logged-in user reviews",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/review/like/{reviewId}": {
      post: {
        tags: ["Reviews"],
        summary: "Toggle reaction on review",
        security: authSecurity,
        parameters: [idParam("reviewId", "Review ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/review/byorderID": {
      get: {
        tags: ["Reviews"],
        summary: "Get reviews by order ID",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/review/update/{reviewId}": {
      put: {
        tags: ["Reviews"],
        summary: "Update review",
        security: authSecurity,
        parameters: [idParam("reviewId", "Review ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/review/delete/{reviewId}": {
      delete: {
        tags: ["Reviews"],
        summary: "Delete review",
        security: authSecurity,
        parameters: [idParam("reviewId", "Review ID")],
        responses: { 200: jsonResponse() },
      },
    },

    // Seller & Rider KYC
    "/api/seller/getseller": {
      get: {
        tags: ["Seller & Rider KYC"],
        summary: "Get all sellers (SuperAdmin)",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/seller/getseller/{sellerId}": {
      get: {
        tags: ["Seller & Rider KYC"],
        summary: "Get seller by ID (SuperAdmin)",
        security: authSecurity,
        parameters: [idParam("sellerId", "Seller ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/seller/verification": {
      post: {
        tags: ["Seller & Rider KYC"],
        summary: "Seller verification",
        responses: { 200: jsonResponse() },
      },
    },
    "/api/seller/basic": {
      post: {
        tags: ["Seller & Rider KYC"],
        summary: "Save seller basic info",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/seller/address": {
      post: {
        tags: ["Seller & Rider KYC"],
        summary: "Save seller address",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/seller/bank": {
      post: {
        tags: ["Seller & Rider KYC"],
        summary: "Save seller bank details",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/seller/kycSellerAction/{sellerId}": {
      post: {
        tags: ["Seller & Rider KYC"],
        summary: "Approve/Reject seller KYC (SuperAdmin)",
        security: authSecurity,
        parameters: [idParam("sellerId", "Seller ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/rider/getriders": {
      get: {
        tags: ["Seller & Rider KYC"],
        summary: "Get all riders (SuperAdmin)",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/rider/getriders/{riderId}": {
      get: {
        tags: ["Seller & Rider KYC"],
        summary: "Get rider by ID (SuperAdmin)",
        security: authSecurity,
        parameters: [idParam("riderId", "Rider ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/rider/updateRiderStatus/{riderId}": {
      put: {
        tags: ["Seller & Rider KYC"],
        summary: "Update rider status (SuperAdmin)",
        security: authSecurity,
        parameters: [idParam("riderId", "Rider ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/rider/submitRiderKyc/request": {
      post: {
        tags: ["Seller & Rider KYC"],
        summary: "Submit rider KYC request",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/rider/kycRiderAction/{riderId}": {
      post: {
        tags: ["Seller & Rider KYC"],
        summary: "Approve/Reject rider KYC (SuperAdmin)",
        security: authSecurity,
        parameters: [idParam("riderId", "Rider ID")],
        responses: { 200: jsonResponse() },
      },
    },

    // Wallet & Withdrawals
    "/api/trancation": {
      get: {
        tags: ["Metrics & Reports"],
        summary: "Get wallet transactions",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/withdrawalreq/req": {
      post: {
        tags: ["Wallet & Withdrawals"],
        summary: "Create withdrawal request",
        security: authSecurity,
        responses: { 201: jsonResponse() },
      },
    },
    "/api/withdrawalreq/all": {
      get: {
        tags: ["Wallet & Withdrawals"],
        summary: "Get all withdrawal requests",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/withdrawalreq/{id}/approve": {
      put: {
        tags: ["Wallet & Withdrawals"],
        summary: "Approve withdrawal request (SuperAdmin)",
        security: authSecurity,
        parameters: [idParam("id", "Withdrawal Request ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/withdrawalreq/{id}/reject": {
      put: {
        tags: ["Wallet & Withdrawals"],
        summary: "Reject withdrawal request (SuperAdmin)",
        security: authSecurity,
        parameters: [idParam("id", "Withdrawal Request ID")],
        responses: { 200: jsonResponse() },
      },
    },

    // Metrics
    "/api/das/superAdminDashBoard": {
      get: {
        tags: ["Metrics & Reports"],
        summary: "SuperAdmin dashboard metrics",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/das/sellerDashboard": {
      get: {
        tags: ["Metrics & Reports"],
        summary: "Seller dashboard metrics",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/das/riderDashbaord": {
      get: {
        tags: ["Metrics & Reports"],
        summary: "Rider dashboard metrics",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/das/top-selling": {
      get: {
        tags: ["Metrics & Reports"],
        summary: "Top selling products",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/das/best-products": {
      get: {
        tags: ["Metrics & Reports"],
        summary: "Best products",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/das/least-selling": {
      get: {
        tags: ["Metrics & Reports"],
        summary: "Least selling products",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },

    // Content & Leads
    "/api/faq": {
      get: {
        tags: ["Content & Leads"],
        summary: "Get all FAQs",
        responses: { 200: jsonResponse() },
      },
      post: {
        tags: ["Content & Leads"],
        summary: "Create FAQ (SuperAdmin)",
        security: authSecurity,
        responses: { 201: jsonResponse() },
      },
    },
    "/api/faq/{id}": {
      get: {
        tags: ["Content & Leads"],
        summary: "Get FAQ by ID",
        parameters: [idParam("id", "FAQ ID")],
        responses: { 200: jsonResponse() },
      },
      put: {
        tags: ["Content & Leads"],
        summary: "Update FAQ (SuperAdmin)",
        security: authSecurity,
        parameters: [idParam("id", "FAQ ID")],
        responses: { 200: jsonResponse() },
      },
      delete: {
        tags: ["Content & Leads"],
        summary: "Delete FAQ (SuperAdmin)",
        security: authSecurity,
        parameters: [idParam("id", "FAQ ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/contact": {
      post: {
        tags: ["Content & Leads"],
        summary: "Submit contact form",
        responses: { 201: jsonResponse() },
      },
      get: {
        tags: ["Content & Leads"],
        summary: "List contact submissions (SuperAdmin)",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/newsletter": {
      post: {
        tags: ["Content & Leads"],
        summary: "Subscribe to newsletter",
        requestBody: jsonBody({ email: { type: "string" } }, ["email"]),
        responses: { 201: jsonResponse() },
      },
      get: {
        tags: ["Content & Leads"],
        summary: "List newsletter subscribers (SuperAdmin)",
        security: authSecurity,
        responses: { 200: jsonResponse() },
      },
    },
    "/api/newsletter/unsubscribe": {
      put: {
        tags: ["Content & Leads"],
        summary: "Unsubscribe from newsletter",
        responses: { 200: jsonResponse() },
      },
    },
    "/api/leads/create": {
      post: {
        tags: ["Content & Leads"],
        summary: "Create lead",
        responses: { 201: jsonResponse() },
      },
    },
    "/api/leads": {
      get: {
        tags: ["Content & Leads"],
        summary: "Get all leads",
        responses: { 200: jsonResponse() },
      },
    },
    "/api/leads/type/{type}": {
      get: {
        tags: ["Content & Leads"],
        summary: "Get leads by type",
        parameters: [idParam("type", "Lead type")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/leads/{leadId}/status": {
      put: {
        tags: ["Content & Leads"],
        summary: "Update lead status",
        parameters: [idParam("leadId", "Lead ID")],
        responses: { 200: jsonResponse() },
      },
    },
    "/api/leads/{leadId}": {
      delete: {
        tags: ["Content & Leads"],
        summary: "Delete lead",
        parameters: [idParam("leadId", "Lead ID")],
        responses: { 200: jsonResponse() },
      },
    },
  },
};

/**
 * Mounts Swagger UI at /api-docs and raw OpenAPI JSON at /api-docs.json.
 */
export const setupSwagger = (app) => {
  app.get("/api-docs.json", (req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.send(swaggerSpec);
  });

  app.use(
    "/api-docs",
    swaggerUi.serve,
    swaggerUi.setup(swaggerSpec, {
      customSiteTitle: "Wearaah API Docs",
      swaggerOptions: {
        persistAuthorization: true,
      },
    })
  );
};
