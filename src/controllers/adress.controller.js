
import mongoose from "mongoose";
import Address from "../models/address.modal.js";

// Allowed fields for address creation/update
const allowedFields = [
    "label",
    "fullName",
    "mobile",
    "alternateMobile",
    "street",
    "landmark",
    "city",
    "state",
    "pincode",
    "country"
];

// Validate MongoDB ObjectId
const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

// Validate coordinates [longitude, latitude]
const isValidCoordinates = (coordinates) => {
    return (
        Array.isArray(coordinates) &&
        coordinates.length === 2 &&
        coordinates.every(
            (value) => typeof value === "number" && Number.isFinite(value)
        ) &&
        coordinates[0] >= -180 &&
        coordinates[0] <= 180 &&
        coordinates[1] >= -90 &&
        coordinates[1] <= 90
    );
};

// CREATE ADDRESS
export const createAddress = async (req, res) => {
    try {
        const userId = req.user.id;

        const {
            label,
            fullName,
            mobile,
            alternateMobile,
            street,
            landmark,
            city,
            state,
            pincode,
            country,
            isDefault
        } = req.body;

        // Accept both coordinates formats
        const coordinates =
            req.body.coordinates ??
            req.body.location?.coordinates;

        // Validate coordinates
        if (!isValidCoordinates(coordinates)) {
            return res.status(400).json({
                success: false,
                message: "Valid coordinates [longitude, latitude] are required"
            });
        }

        // Check existing active addresses
        const existingAddress = await Address.findOne({
            userId,
            isActive: true
        });

        // First address automatically becomes default
        const makeDefault = Boolean(isDefault) || !existingAddress;

        if (makeDefault) {
            await Address.updateMany(
                { userId, isActive: true },
                { $set: { isDefault: false } }
            );
        }

        const address = await Address.create({
            userId,
            label,
            fullName,
            mobile,
            alternateMobile,
            street,
            landmark,
            city,
            state,
            pincode,
            country,
            location: {
                type: "Point",
                coordinates
            },
            isDefault: makeDefault
        });

        return res.status(201).json({
            success: true,
            message: "Address created successfully",
            data: address
        });

    } catch (error) {
        console.log("CREATE ADDRESS ERROR:", error);

        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};


// GET ALL ADDRESSES
export const getUserAddresses = async (req, res) => {
    try {
        const userId = req.user.id;

        const addresses = await Address.find({
            userId,
            isActive: true
        }).sort({
            isDefault: -1,
            createdAt: -1
        });

        return res.status(200).json({
            success: true,
            count: addresses.length,
            data: addresses
        });

    } catch (error) {
        console.log("GET ADDRESSES ERROR:", error);

        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};


// GET SINGLE ADDRESS
export const getSingleAddress = async (req, res) => {
    try {
        const userId = req.user.id;
        const { id } = req.params;

        if (!isValidId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid address ID"
            });
        }

        const address = await Address.findOne({
            _id: id,
            userId,
            isActive: true
        });

        if (!address) {
            return res.status(404).json({
                success: false,
                message: "Address not found"
            });
        }

        return res.status(200).json({
            success: true,
            data: address
        });

    } catch (error) {
        console.log("GET SINGLE ADDRESS ERROR:", error);

        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};


// UPDATE ADDRESS
export const updateAddress = async (req, res) => {
    try {
        const userId = req.user.id;
        const { id } = req.params;

        if (!isValidId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid address ID"
            });
        }

        const address = await Address.findOne({
            _id: id,
            userId,
            isActive: true
        });

        if (!address) {
            return res.status(404).json({
                success: false,
                message: "Address not found"
            });
        }

        // Only allow permitted fields
        const updateData = {};

        for (const field of allowedFields) {
            if (req.body[field] !== undefined) {
                updateData[field] = req.body[field];
            }
        }

        // Accept both coordinates formats during update
        const coordinates =
            req.body.coordinates ??
            req.body.location?.coordinates;

        if (coordinates !== undefined) {
            if (!isValidCoordinates(coordinates)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid coordinates [longitude, latitude]"
                });
            }

            updateData.location = {
                type: "Point",
                coordinates
            };
        }

        // Handle default address
        if (req.body.isDefault === true) {
            await Address.updateMany(
                {
                    userId,
                    isActive: true
                },
                {
                    $set: { isDefault: false }
                }
            );

            updateData.isDefault = true;
        }

        if (req.body.isDefault === false) {
            updateData.isDefault = false;
        }

        const updatedAddress = await Address.findOneAndUpdate(
            {
                _id: id,
                userId,
                isActive: true
            },
            { $set: updateData },
            {
                new: true,
                runValidators: true
            }
        );

        return res.status(200).json({
            success: true,
            message: "Address updated successfully",
            data: updatedAddress
        });

    } catch (error) {
        console.log("UPDATE ADDRESS ERROR:", error);

        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};


// DELETE ADDRESS (SOFT DELETE)
export const deleteAddress = async (req, res) => {
    try {
        const userId = req.user.id;
        const { id } = req.params;

        if (!isValidId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid address ID"
            });
        }

        // Find address before deleting
        const address = await Address.findOne({
            _id: id,
            userId,
            isActive: true
        });

        if (!address) {
            return res.status(404).json({
                success: false,
                message: "Address not found"
            });
        }

        // Remember whether it was default
        const wasDefault = address.isDefault;

        // Soft delete
        await Address.findOneAndUpdate(
            {
                _id: id,
                userId,
                isActive: true
            },
            {
                $set: {
                    isActive: false,
                    isDefault: false
                }
            }
        );

        // If deleted address was default,
        // make another active address default
        if (wasDefault) {
            const nextAddress = await Address.findOne({
                userId,
                isActive: true
            }).sort({ createdAt: -1 });

            if (nextAddress) {
                await Address.findByIdAndUpdate(
                    nextAddress._id,
                    { $set: { isDefault: true } }
                );
            }
        }

        return res.status(200).json({
            success: true,
            message: "Address deleted successfully"
        });

    } catch (error) {
        console.log("DELETE ADDRESS ERROR:", error);

        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};


// SET DEFAULT ADDRESS
export const setDefaultAddress = async (req, res) => {
    try {
        const userId = req.user.id;
        const { id } = req.params;

        if (!isValidId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid address ID"
            });
        }

        // Verify address belongs to logged-in user
        const address = await Address.findOne({
            _id: id,
            userId,
            isActive: true
        });

        if (!address) {
            return res.status(404).json({
                success: false,
                message: "Address not found"
            });
        }

        // Remove previous default
        await Address.updateMany(
            {
                userId,
                isActive: true
            },
            {
                $set: { isDefault: false }
            }
        );

        // Set new default
        const updatedAddress = await Address.findOneAndUpdate(
            {
                _id: id,
                userId,
                isActive: true
            },
            {
                $set: { isDefault: true }
            },
            { new: true }
        );

        return res.status(200).json({
            success: true,
            message: "Default address updated successfully",
            data: updatedAddress
        });

    } catch (error) {
        console.log("SET DEFAULT ADDRESS ERROR:", error);

        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};
