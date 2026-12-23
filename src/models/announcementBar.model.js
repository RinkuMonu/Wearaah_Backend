import mongoose from "mongoose";

const announcementItemSchema = new mongoose.Schema(
  {
    text: {
      type: String,
      required: true,
      trim: true,
    },
    to: {
      type: String,
      required: true,
      trim: true,
      default: "/mens",
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { _id: false }
);

const announcementBarSchema = new mongoose.Schema(
  {
    isEnabled: {
      type: Boolean,
      default: true,
    },
    items: {
      type: [announcementItemSchema],
      default: [],
    },
  },
  { timestamps: true }
);

const AnnouncementBar = mongoose.model("AnnouncementBar", announcementBarSchema);

export default AnnouncementBar;
