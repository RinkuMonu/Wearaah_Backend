import ContactUsLead from "../../models/leadModal/contactUsLead.modal.js";

// CREATE CONTACT US LEAD (PUBLIC)
export const createContactUsLead = async (req, res) => {
    try {
        const { name, email, mobile, subject, message } = req.body;

        if (!name || !email || !mobile || !subject || !message) {
            return res.status(400).json({
                success: false,
                message: "Please fill all required fields"
            });
        }

        const normalizedEmail = String(email).trim().toLowerCase();
        const normalizedMobile = String(mobile).trim();

        if (!/^[6-9]\d{9}$/.test(normalizedMobile)) {
            return res.status(400).json({
                success: false,
                message: "Please enter a valid mobile number"
            });
        }

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (!emailRegex.test(normalizedEmail)) {
            return res.status(400).json({
                success: false,
                message: "Please enter a valid email address"
            });
        }

        const lead = await ContactUsLead.create({
            name: String(name).trim(),
            email: normalizedEmail,
            mobile: normalizedMobile,
            subject: String(subject).trim(),
            message: String(message).trim()
        });

        return res.status(201).json({
            success: true,
            message: "Your enquiry has been submitted successfully. Our team will contact you shortly.",
            lead
        });

    } catch (error) {
        console.error("CREATE CONTACT LEAD ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to submit your enquiry"
        });
    }
};


// GET ALL CONTACT US LEADS (ADMIN)
export const getAllContactUsLeads = async (req, res) => {
    try {
        const {
            page = 1,
            limit = 10,
            search,
            status
        } = req.query;

        const pageNumber = Math.max(1, Number(page) || 1);
        const limitNumber = Math.min(100, Math.max(1, Number(limit) || 10));

        const filter = {};

        if (status) {
            if (!["new", "contacted", "closed"].includes(status)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid lead status"
                });
            }

            filter.status = status;
        }

        if (search) {
            const searchRegex = new RegExp(
                String(search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
                "i"
            );

            filter.$or = [
                { name: searchRegex },
                { email: searchRegex },
                { mobile: searchRegex },
                { subject: searchRegex }
            ];
        }

        const [leads, total] = await Promise.all([
            ContactUsLead.find(filter)
                .sort({ createdAt: -1 })
                .skip((pageNumber - 1) * limitNumber)
                .limit(limitNumber)
                .lean(),

            ContactUsLead.countDocuments(filter)
        ]);

        return res.status(200).json({
            success: true,
            total,
            page: pageNumber,
            limit: limitNumber,
            totalPages: Math.ceil(total / limitNumber),
            leads
        });

    } catch (error) {
        console.error("GET CONTACT LEADS ERROR:", error);

        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};


// GET SINGLE CONTACT US LEAD (ADMIN)
export const getContactUsLeadById = async (req, res) => {
    try {
        const { id } = req.params;

        if (!/^[0-9a-fA-F]{24}$/.test(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid lead ID"
            });
        }

        const lead = await ContactUsLead.findById(id).lean();

        if (!lead) {
            return res.status(404).json({
                success: false,
                message: "Contact enquiry not found"
            });
        }

        return res.status(200).json({
            success: true,
            lead
        });

    } catch (error) {
        console.error("GET CONTACT LEAD ERROR:", error);

        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};


// UPDATE CONTACT US LEAD STATUS (ADMIN)
export const updateContactUsLeadStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status, notes } = req.body;

        if (!/^[0-9a-fA-F]{24}$/.test(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid lead ID"
            });
        }

        const allowedStatus = ["new", "contacted", "closed"];

        if (!allowedStatus.includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid status"
            });
        }

        if (notes !== undefined && typeof notes !== "string") {
            return res.status(400).json({
                success: false,
                message: "Notes must be a string"
            });
        }

        const updateData = { status };

        if (notes !== undefined) {
            updateData.notes = notes.trim();
        }

        const lead = await ContactUsLead.findByIdAndUpdate(
            id,
            { $set: updateData },
            { new: true, runValidators: true }
        );

        if (!lead) {
            return res.status(404).json({
                success: false,
                message: "Contact enquiry not found"
            });
        }

        return res.status(200).json({
            success: true,
            message: "Lead status updated successfully",
            lead
        });

    } catch (error) {
        console.error("UPDATE CONTACT LEAD ERROR:", error);

        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};


// DELETE CONTACT US LEAD (ADMIN)
export const deleteContactUsLead = async (req, res) => {
    try {
        const { id } = req.params;

        if (!/^[0-9a-fA-F]{24}$/.test(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid lead ID"
            });
        }

        const lead = await ContactUsLead.findByIdAndDelete(id);

        if (!lead) {
            return res.status(404).json({
                success: false,
                message: "Contact enquiry not found"
            });
        }

        return res.status(200).json({
            success: true,
            message: "Contact enquiry deleted successfully"
        });

    } catch (error) {
        console.error("DELETE CONTACT LEAD ERROR:", error);

        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};
