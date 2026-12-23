
import multer from "multer";
import fs from "fs";
import path from "path";

const uploadDir = "uploads/";

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

export const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },

  filename: (req, file, cb) => {
    const uniqueName = `${Date.now()}-${file.originalname.replace(/\s+/g, "-")}`;
    cb(null, uniqueName);
  },
});

const imageAndPdfTypes = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "application/pdf",
];

const videoTypes = [
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-m4v",
  "video/ogg",
];

const fileFilter = (req, file, cb) => {
  const isVideo = file.fieldname === "video";
  const hasVideoExt = /\.(mp4|mov|webm|m4v|ogv|ogg|mkv|avi)$/i.test(
    file.originalname || ""
  );

  if (
    isVideo &&
    (file.mimetype.startsWith("video/") ||
      videoTypes.includes(file.mimetype) ||
      hasVideoExt)
  ) {
    return cb(null, true);
  }

  if (!isVideo && imageAndPdfTypes.includes(file.mimetype)) {
    return cb(null, true);
  }

  cb(
    new Error(
      isVideo
        ? "Only MP4, MOV, WEBM, M4V, OGG, MKV, and AVI videos are allowed"
        : "Only JPG, JPEG, PNG, WEBP images & PDFs allowed"
    ),
    false
  );
};

export const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 100 * 1024 * 1024, // 100MB
  },
});

export const deleteLocalFile = (filePath) => {
  if (!filePath) return;

  const fullPath = path.join(process.cwd(), filePath);

  fs.unlink(fullPath, (err) => {
    if (err) {
      console.warn("Failed to delete file:", err);
    } else {
      console.log("Deleted old file:", fullPath);
    }
  });
};
