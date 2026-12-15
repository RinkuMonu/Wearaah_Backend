import mongoose from "mongoose";

const franchiseSchema = new mongoose.Schema(
    {
        fullName: {
            type: String,
            required: true,
            trim: true,
        },

        mobile: {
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

        city: {
            type: String,
            required: true,
            trim: true,
        },

        state: {
            type: String,
            required: true,
            trim: true,
        },

        preferredLocation: {
            type: String,
            default: "",
            trim: true,
        },

        ownsBusiness: {
            type: String,
            enum: ["Yes", "No", ""],
            default: "",
        },

        budget: {
            type: String,
            default: "To be discussed",
            trim: true,
        },

        message: {
            type: String,
            default: "",
            trim: true,
        },

        status: {
            type: String,
            enum: ["New", "Contacted", "In Progress", "Approved", "Rejected"],
            default: "New",
        },

        adminNotes: {
            type: String,
            default: "",
            trim: true,
        },
    },
    {
        timestamps: true,
    }
);

const Franchise = mongoose.model("Franchise", franchiseSchema);

export default Franchise;