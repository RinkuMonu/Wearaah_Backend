import crypto from "crypto";
import axios from "axios";
import otpModal from "../models/otp.modal.js";

const normalizeMobile = (value) => String(value ?? "").trim();

const isValidMobile = (mobile) => /^[6-9]\d{9}$/.test(mobile);

export const sendOtpController = async (req, res) => {
    try {
        const mobile = normalizeMobile(req.body?.mobile);

        if (!isValidMobile(mobile)) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid 10-digit mobile number",
            });
        }

        const authKey = String(process.env.MSG91_AUTH_KEY || "").trim();
        const templateId = String(
            process.env.MSG91_TEMPLATE_ID_N_REG ||
            process.env.MSG91_TEMPLATE_ID ||
            ""
        ).trim();

        if (!authKey || !templateId) {
            return res.status(500).json({
                success: false,
                message: "MSG91 configuration missing",
            });
        }

        const otp = crypto.randomInt(100000, 1000000).toString();
        const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

        const response = await axios.post(
            "https://control.msg91.com/api/v5/flow",
            {
                template_id: templateId,
                short_url: "0",
                realTimeResponse: "1",
                recipients: [
                    {
                        mobiles: `91${mobile}`,
                        OTP: otp,
                    },
                ],
            },
            {
                headers: {
                    accept: "application/json",
                    "content-type": "application/json",
                    authkey: authKey,
                },
                timeout: 15000,
            }
        );

        console.log("MSG91 RESPONSE:", response.data);

        if (String(response.data?.type).toLowerCase() !== "success") {
            return res.status(502).json({
                success: false,
                message: response.data?.message || "MSG91 failed to send OTP",
            });
        }

        await otpModal.findOneAndUpdate(
            { mobile },
            { mobile, otp, expiresAt },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        return res.status(200).json({
            success: true,
            message: "OTP sent successfully",
            data: { mobile },
        });

    } catch (error) {
        console.error(
            "MSG91 ERROR:",
            error.response?.data || error.message
        );

        return res.status(502).json({
            success: false,
            message: error.response?.data?.message || "Failed to send OTP",
        });
    }
};
