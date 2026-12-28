
import mongoose from "mongoose";

const contactUsLeadSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true,
        },

        email: {
            type: String,
            required: true,
            trim: true,
            lowercase: true,
        },

        mobile: {
            type: String,
            required: true,
            match: /^[6-9]\d{9}$/,
        },

        subject: {
            type: String,
            required: true,
            trim: true,
        },

        message: {
            type: String,
            required: true,
            trim: true,
        },

        status: {
            type: String,
            enum: ["new", "contacted", "closed"],
            default: "new",
        },

        notes: {
            type: String,
            default: "",
        },
    },
    { timestamps: true }
);

export default mongoose.model(
    "ContactUsLead",
    contactUsLeadSchema
);
