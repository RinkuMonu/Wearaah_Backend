import mongoose from "mongoose";
import Franchise from "../../models/franchise/franchiseLead.model.js";

// PUBLIC: Submit franchise enquiry
export const createFranchiseEnquiry = async (req, res) => {
    try {
        const {
            fullName,
            mobile,
            email,
            city,
            state,
            preferredLocation,
            ownsBusiness,
            budget,
            message,
        } = req.body;

        if (!fullName || !mobile || !email || !city || !state) {
            return res.status(400).json({
                success: false,
                message: "Please fill all required fields.",
            });
        }

        const normalizedMobile = String(mobile).trim();

        if (!/^[6-9]\d{9}$/.test(normalizedMobile)) {
            return res.status(400).json({
                success: false,
                message: "Please enter a valid 10-digit mobile number.",
            });
        }

        const normalizedEmail = String(email).trim().toLowerCase();

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (!emailRegex.test(normalizedEmail)) {
            return res.status(400).json({
                success: false,
                message: "Please enter a valid email address.",
            });
        }

        const enquiry = await Franchise.create({
            fullName: String(fullName).trim(),
            mobile: normalizedMobile,
            email: normalizedEmail,
            city: String(city).trim(),
            state: String(state).trim(),
            preferredLocation: preferredLocation || "",
            ownsBusiness: ownsBusiness || "",
            budget: budget || "To be discussed",
            message: message || "",
        });

        return res.status(201).json({
            success: true,
            message: "Franchise enquiry submitted successfully.",
            data: enquiry,
        });
    } catch (error) {
        console.error("Create Franchise Enquiry Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to submit franchise enquiry.",
        });
    }
};

// ADMIN: Get all franchise enquiries
export const getAllFranchiseEnquiries = async (req, res) => {
    try {
        const {
            search = "",
            status = "",
            page = 1,
            limit = 10,
        } = req.query;

        const pageNumber = Math.max(Number(page) || 1, 1);
        const limitNumber = Math.min(Math.max(Number(limit) || 10, 1), 100);

        const filter = {};

        if (status) {
            filter.status = status;
        }

        if (search.trim()) {
            filter.$or = [
                { fullName: { $regex: search.trim(), $options: "i" } },
                { email: { $regex: search.trim(), $options: "i" } },
                { mobile: { $regex: search.trim(), $options: "i" } },
                { city: { $regex: search.trim(), $options: "i" } },
                { state: { $regex: search.trim(), $options: "i" } },
            ];
        }

        const [enquiries, total] = await Promise.all([
            Franchise.find(filter)
                .sort({ createdAt: -1 })
                .skip((pageNumber - 1) * limitNumber)
                .limit(limitNumber),

            Franchise.countDocuments(filter),
        ]);

        return res.status(200).json({
            success: true,
            message: "Franchise enquiries fetched successfully.",
            data: enquiries,
            pagination: {
                total,
                page: pageNumber,
                limit: limitNumber,
                totalPages: Math.ceil(total / limitNumber),
            },
        });
    } catch (error) {
        console.error("Get Franchise Enquiries Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch franchise enquiries.",
        });
    }
};

// ADMIN: Get single franchise enquiry
export const getFranchiseEnquiryById = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid franchise enquiry ID.",
            });
        }

        const enquiry = await Franchise.findById(id);

        if (!enquiry) {
            return res.status(404).json({
                success: false,
                message: "Franchise enquiry not found.",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Franchise enquiry fetched successfully.",
            data: enquiry,
        });
    } catch (error) {
        console.error("Get Franchise Enquiry Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch franchise enquiry.",
        });
    }
};

// ADMIN: Update status and admin notes
export const updateFranchiseEnquiry = async (req, res) => {
    try {
        const { id } = req.params;
        const { status, adminNotes } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid franchise enquiry ID.",
            });
        }

        const allowedStatuses = [
            "New",
            "Contacted",
            "In Progress",
            "Approved",
            "Rejected",
        ];

        if (status && !allowedStatuses.includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid franchise enquiry status.",
            });
        }

        const updateData = {};

        if (status !== undefined) updateData.status = status;
        if (adminNotes !== undefined) updateData.adminNotes = adminNotes;

        if (Object.keys(updateData).length === 0) {
            return res.status(400).json({
                success: false,
                message: "Please provide status or admin notes to update.",
            });
        }

        const enquiry = await Franchise.findByIdAndUpdate(
            id,
            { $set: updateData },
            { new: true, runValidators: true }
        );

        if (!enquiry) {
            return res.status(404).json({
                success: false,
                message: "Franchise enquiry not found.",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Franchise enquiry updated successfully.",
            data: enquiry,
        });
    } catch (error) {
        console.error("Update Franchise Enquiry Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to update franchise enquiry.",
        });
    }
};

// ADMIN: Delete franchise enquiry
export const deleteFranchiseEnquiry = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid franchise enquiry ID.",
            });
        }

        const enquiry = await Franchise.findByIdAndDelete(id);

        if (!enquiry) {
            return res.status(404).json({
                success: false,
                message: "Franchise enquiry not found.",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Franchise enquiry deleted successfully.",
        });
    } catch (error) {
        console.error("Delete Franchise Enquiry Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to delete franchise enquiry.",
        });
    }
};