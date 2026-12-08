import express from "express";
import {
  createBrand,
  quickCreateBrand,
  getBrands,
  getSingleBrand,
  updateBrand,
  deleteBrand,
  changeBrandStatus,
  getBrandsNameID,
  getBrandsForWeb,
} from "../controllers/brand.controller.js";

import { protect } from "../middlewares/auth.middleware.js";
import { isSuperAdmin } from "../middlewares/role.middleware.js";
import { upload } from "../config/multer.js";

const brandRoute = express.Router();

brandRoute.post(
  "/quick",
  protect,
  isSuperAdmin,
  upload.single("logo"),
  quickCreateBrand,
);

brandRoute.post(
  "/",
    protect,
    isSuperAdmin,
  upload.fields([
    { name: "logo", maxCount: 1 },
    { name: "banner", maxCount: 1 },
  ]),
  createBrand,
);

brandRoute.get("/", protect, getBrands);
brandRoute.get("/web", getBrandsForWeb);
brandRoute.get("/nameonly", protect, getBrandsNameID);

brandRoute.get("/:id", getSingleBrand);

brandRoute.put(
  "/:id",
//   protect,
//   isSuperAdmin,
  upload.fields([{ name: "logo" }, { name: "banner" }]),
  updateBrand,
);

brandRoute.delete("/:id", protect, isSuperAdmin, deleteBrand);

brandRoute.patch("/status/:id", protect, isSuperAdmin, changeBrandStatus);

export default brandRoute;
