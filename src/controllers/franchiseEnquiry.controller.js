import mongoose from "mongoose";
import FranchiseEnquiry from "../models/franchiseEnquiry.model.js";

const ENQUIRY_STATUSES = [
  "new",
  "contacted",
  "interested",
  "converted",
  "rejected",
];

const cleanString = (value) =>
  typeof value === "string" ? value.trim() : "";

export const createFranchiseEnquiry = async (req, res) => {
  try {
    const enquiryData = {
      fullName: cleanString(req.body.fullName ?? req.body.name),
      mobile: cleanString(
        req.body.mobile ?? req.body.mobileNumber ?? req.body.phone
      ),
      email: cleanString(req.body.email ?? req.body.emailAddress).toLowerCase(),
      preferredLocation: cleanString(
        req.body.preferredLocation ?? req.body.preferredFranchiseLocation
      ),
      city: cleanString(req.body.city),
      state: cleanString(req.body.state),
      budget: cleanString(req.body.budget ?? req.body.investmentBudget),
      message: cleanString(req.body.message ?? req.body.additionalMessage),
    };

    const requiredFields = [
      ["fullName", enquiryData.fullName],
      ["mobile", enquiryData.mobile],
      ["email", enquiryData.email],
      ["preferredLocation", enquiryData.preferredLocation],
      ["city", enquiryData.city],
      ["state", enquiryData.state],
      ["budget", enquiryData.budget],
    ];
    const missingField = requiredFields.find(([, value]) => !value);

    if (missingField) {
      return res.status(400).json({
        success: false,
        message: `${missingField[0]} is required`,
      });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(enquiryData.email)) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid email address",
      });
    }

    const enquiry = await FranchiseEnquiry.create(enquiryData);
    return res.status(201).json({
      success: true,
      message: "Franchise enquiry submitted successfully",
      enquiry,
    });
  } catch (error) {
    console.error("Create franchise enquiry error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to submit franchise enquiry",
    });
  }
};

export const listFranchiseEnquiries = async (_req, res) => {
  try {
    const [enquiries, statusCounts] = await Promise.all([
      FranchiseEnquiry.find().sort({ createdAt: -1 }).lean(),
      FranchiseEnquiry.aggregate([
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
    ]);

    const summary = Object.fromEntries(
      ENQUIRY_STATUSES.map((status) => [status, 0])
    );
    for (const item of statusCounts) {
      if (item._id && Object.hasOwn(summary, item._id)) {
        summary[item._id] = item.count;
      }
    }

    return res.json({
      success: true,
      enquiries,
      summary: {
        total: enquiries.length,
        ...summary,
      },
    });
  } catch (error) {
    console.error("List franchise enquiries error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load franchise enquiries",
    });
  }
};

export const updateFranchiseEnquiry = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid enquiry ID",
      });
    }

    const updates = {};
    if (req.body.status !== undefined) {
      if (!ENQUIRY_STATUSES.includes(req.body.status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid enquiry status",
        });
      }
      updates.status = req.body.status;
    }

    if (req.body.adminRemarks !== undefined) {
      if (typeof req.body.adminRemarks !== "string") {
        return res.status(400).json({
          success: false,
          message: "Admin remarks must be text",
        });
      }
      updates.adminRemarks = req.body.adminRemarks.trim();
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: "Provide a status or admin remarks update",
      });
    }

    const enquiry = await FranchiseEnquiry.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    ).lean();

    if (!enquiry) {
      return res.status(404).json({
        success: false,
        message: "Franchise enquiry not found",
      });
    }

    return res.json({ success: true, enquiry });
  } catch (error) {
    console.error("Update franchise enquiry error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to update franchise enquiry",
    });
  }
};

export const deleteFranchiseEnquiry = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid enquiry ID",
      });
    }

    const enquiry = await FranchiseEnquiry.findByIdAndDelete(req.params.id);
    if (!enquiry) {
      return res.status(404).json({
        success: false,
        message: "Franchise enquiry not found",
      });
    }

    return res.json({
      success: true,
      message: "Franchise enquiry deleted",
    });
  } catch (error) {
    console.error("Delete franchise enquiry error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to delete franchise enquiry",
    });
  }
};
