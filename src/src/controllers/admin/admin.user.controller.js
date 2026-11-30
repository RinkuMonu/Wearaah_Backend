
import mongoose from "mongoose";
import userModal from "../../models/roleWiseModal/user.modal.js";

const allowedRoles = ["customer", "seller", "delivery_partner"];

// ======================================
// GET ALL USERS
// ======================================
export const getAllUsers = async (req, res) => {
    try {
        const {
            page = 1,
            limit = 10,
            role,
            search,
            isActive,
        } = req.query;

        const pageNumber = Math.max(1, Number(page) || 1);
        const limitNumber = Math.min(100, Math.max(1, Number(limit) || 10));

        const filter = {
            role: { $in: allowedRoles },
        };

        // Filter by role
        if (role) {
            if (!allowedRoles.includes(role)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid user role",
                });
            }

            filter.role = role;
        }

        // Filter by active/inactive status
        if (isActive !== undefined) {
            if (!["true", "false"].includes(isActive)) {
                return res.status(400).json({
                    success: false,
                    message: "isActive must be true or false",
                });
            }

            filter.isActive = isActive === "true";
        }

        // Search by name, email or mobile
        if (search && search.trim()) {
            const searchValue = search.trim();

            const searchConditions = [
                { name: { $regex: searchValue, $options: "i" } },
                { email: { $regex: searchValue, $options: "i" } },
            ];

            if (/^\d{1,10}$/.test(searchValue)) {
                searchConditions.push({
                    mobile: Number(searchValue),
                });
            }

            filter.$or = searchConditions;
        }

        const totalUsers = await userModal.countDocuments(filter);

        const users = await userModal
            .find(filter)
            .select("-password")
            .sort({ createdAt: -1 })
            .skip((pageNumber - 1) * limitNumber)
            .limit(limitNumber);

        return res.status(200).json({
            success: true,
            message: "Users fetched successfully",
            totalUsers,
            currentPage: pageNumber,
            totalPages: Math.ceil(totalUsers / limitNumber),
            users,
        });
    } catch (error) {
        console.log("Get All Users Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch users",
            error: error.message,
        });
    }
};

// ======================================
// GET SINGLE USER
// ======================================
export const getUserById = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID",
            });
        }

        const user = await userModal
            .findOne({
                _id: id,
                role: { $in: allowedRoles },
            })
            .select("-password");

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found",
            });
        }

        return res.status(200).json({
            success: true,
            message: "User details fetched successfully",
            user,
        });
    } catch (error) {
        console.log("Get User Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch user",
            error: error.message,
        });
    }
};

// ======================================
// CREATE NEW USER
// ======================================
export const createUser = async (req, res) => {
    try {
        const { name, email, mobile, role = "customer" } = req.body;

        if (!mobile) {
            return res.status(400).json({
                success: false,
                message: "Mobile number is required",
            });
        }

        if (!/^[6-9]\d{9}$/.test(String(mobile))) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid 10-digit mobile number",
            });
        }

        if (!allowedRoles.includes(role)) {
            return res.status(400).json({
                success: false,
                message: "Invalid role. Superadmin cannot be created through this API.",
            });
        }

        const existingUser = await userModal.findOne({
            mobile: Number(mobile),
        });

        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: "Mobile number already registered",
            });
        }

        if (email) {
            const existingEmail = await userModal.findOne({
                email: email.toLowerCase().trim(),
            });

            if (existingEmail) {
                return res.status(409).json({
                    success: false,
                    message: "Email already registered",
                });
            }
        }

        const user = await userModal.create({
            name,
            email: email ? email.toLowerCase().trim() : undefined,
            mobile: Number(mobile),
            role,
        });

        const createdUser = await userModal
            .findById(user._id)
            .select("-password");

        return res.status(201).json({
            success: true,
            message: "User created successfully",
            user: createdUser,
        });
    } catch (error) {
        console.log("Create User Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to create user",
            error: error.message,
        });
    }
};

// ======================================
// UPDATE USER
// ======================================
export const updateUser = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, email, mobile, role } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID",
            });
        }

        const user = await userModal.findOne({
            _id: id,
            role: { $in: allowedRoles },
        });

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found",
            });
        }

        const updates = {};

        if (name !== undefined) {
            updates.name = name;
        }

        if (email !== undefined) {
            const normalizedEmail = email.toLowerCase().trim();

            const existingEmail = await userModal.findOne({
                email: normalizedEmail,
                _id: { $ne: id },
            });

            if (existingEmail) {
                return res.status(409).json({
                    success: false,
                    message: "Email already registered",
                });
            }

            updates.email = normalizedEmail;
        }

        if (mobile !== undefined) {
            if (!/^[6-9]\d{9}$/.test(String(mobile))) {
                return res.status(400).json({
                    success: false,
                    message: "Enter a valid 10-digit mobile number",
                });
            }

            const existingMobile = await userModal.findOne({
                mobile: Number(mobile),
                _id: { $ne: id },
            });

            if (existingMobile) {
                return res.status(409).json({
                    success: false,
                    message: "Mobile number already registered",
                });
            }

            updates.mobile = Number(mobile);
        }

        if (role !== undefined) {
            if (!allowedRoles.includes(role)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid user role",
                });
            }

            updates.role = role;
        }

        const updatedUser = await userModal
            .findByIdAndUpdate(id, updates, {
                new: true,
                runValidators: true,
            })
            .select("-password");

        return res.status(200).json({
            success: true,
            message: "User updated successfully",
            user: updatedUser,
        });
    } catch (error) {
        console.log("Update User Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to update user",
            error: error.message,
        });
    }
};

// ======================================
// ACTIVATE / DEACTIVATE USER
// ======================================
export const updateUserStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { isActive } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID",
            });
        }

        if (typeof isActive !== "boolean") {
            return res.status(400).json({
                success: false,
                message: "isActive must be true or false",
            });
        }

        const user = await userModal.findOne({
            _id: id,
            role: { $in: allowedRoles },
        });

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found",
            });
        }

        user.isActive = isActive;

        // Force user to login again after deactivation
        if (!isActive) {
            user.forceLogout = true;
        }

        await user.save();

        return res.status(200).json({
            success: true,
            message: isActive
                ? "User activated successfully"
                : "User deactivated successfully",
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                role: user.role,
                isActive: user.isActive,
            },
        });
    } catch (error) {
        console.log("Update User Status Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to update user status",
            error: error.message,
        });
    }
};

// ======================================
// DELETE USER (SOFT DELETE)
// ======================================
export const deleteUser = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID",
            });
        }

        const user = await userModal.findOne({
            _id: id,
            role: { $in: allowedRoles },
        });

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found",
            });
        }

        user.isActive = false;
        user.forceLogout = true;

        await user.save();

        return res.status(200).json({
            success: true,
            message: "User deactivated successfully",
        });
    } catch (error) {
        console.log("Delete User Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to delete user",
            error: error.message,
        });
    }
};
