
import mongoose from "mongoose";

const addressSchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true
        },

        label: {
            type: String,
            enum: ["home", "office", "other"],
            default: "home"
        },

        fullName: {
            type: String,
            required: true,
            trim: true
        },

        mobile: {
            type: String,
            required: true,
            match: /^[6-9]\d{9}$/
        },

        alternateMobile: {
            type: String,
            default: "",
            validate: {
                validator: function (value) {
                    return !value || /^[6-9]\d{9}$/.test(value);
                },
                message: "Invalid alternate mobile number"
            }
        },

        street: {
            type: String,
            required: true,
            trim: true
        },

        landmark: {
            type: String,
            required: true,
            trim: true
        },

        city: {
            type: String,
            required: true,
            trim: true
        },

        state: {
            type: String,
            required: true,
            trim: true
        },

        pincode: {
            type: String,
            required: true,
            match: /^\d{6}$/
        },

        country: {
            type: String,
            default: "India"
        },

        location: {
            type: {
                type: String,
                enum: ["Point"],
                default: "Point"
            },

            coordinates: {
                type: [Number],
                required: true,
                validate: {
                    validator: function (coordinates) {
                        return (
                            Array.isArray(coordinates) &&
                            coordinates.length === 2 &&
                            coordinates.every(Number.isFinite) &&
                            coordinates[0] >= -180 &&
                            coordinates[0] <= 180 &&
                            coordinates[1] >= -90 &&
                            coordinates[1] <= 90
                        );
                    },
                    message: "Coordinates must be [longitude, latitude]"
                }
            }
        },

        isDefault: {
            type: Boolean,
            default: false
        },

        isActive: {
            type: Boolean,
            default: true
        }

    },
    { timestamps: true }
);

addressSchema.index({ location: "2dsphere" });

export default mongoose.model("Address", addressSchema);
