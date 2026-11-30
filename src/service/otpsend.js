import axios from "axios";
import otpModal from "../models/otp.modal.js";

const normalizeMobile = (value) => String(value ?? "").trim();

const isValidMobile = (mobile) => /^[6-9]\d{9}$/.test(mobile);

const getMsg91Config = () => {
    const authKey = String(process.env.MSG91_AUTH_KEY || "").trim();
    const templateId = String(
        process.env.MSG91_TEMPLATE_ID_N_REG || process.env.MSG91_TEMPLATE_ID || ""
    ).trim();
    return { authKey, templateId };
};

export const sendOtpService = async (mobile, otp) => {
    const { authKey, templateId } = getMsg91Config();

    if (!authKey || !templateId) {
        return {
            success: false,
            message:
                "OTP SMS service is not configured. Set MSG91_AUTH_KEY and MSG91_TEMPLATE_ID_N_REG in Wearaah_Backend/.env.",
        };
    }

    try {
        const response = await axios.post(
            "https://control.msg91.com/api/v5/flow",
            {
                template_id: templateId,
                recipients: [
                    {
                        mobiles: "91" + mobile,
                        OTP: String(otp),
                        name: "User",
                    },
                ],
            },
            {
                headers: {
                    "Content-Type": "application/json",
                    authkey: authKey,
                },
                timeout: 15000,
            }
        );

        const data = response?.data || {};
        const type = String(data.type || "").toLowerCase();
        const message = String(data.message || "").toLowerCase();

        if (type === "success" || message.includes("success")) {
            return { success: true, message: "OTP sent successfully" };
        }

        return {
            success: false,
            message: data.message || data.error || "Failed to send OTP",
        };
    } catch (error) {
        const providerMessage =
            error?.response?.data?.message ||
            error?.response?.data?.error ||
            error?.response?.data?.errors ||
            error?.message;

        return {
            success: false,
            message:
                typeof providerMessage === "string" && providerMessage.trim()
                    ? providerMessage
                    : "Failed to send OTP",
        };
    }
};

export const sendOtpController = async (req, res) => {
    try {
        const mobile = normalizeMobile(req.body?.mobile);

        if (!mobile) {
            return res.status(400).json({
                success: false,
                message: "Mobile number is required",
            });
        }

        if (!isValidMobile(mobile)) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid 10-digit mobile number starting with 6-9",
            });
        }

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

        await otpModal.findOneAndUpdate(
            { mobile },
            { mobile, otp, expiresAt },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        const smsResult = await sendOtpService(mobile, otp);

        if (!smsResult.success) {
            return res.status(502).json({
                success: false,
                message: smsResult.message || "Failed to send OTP",
            });
        }

        return res.status(200).json({
            success: true,
            message: "OTP sent successfully",
            data: { mobile },
        });
    } catch (error) {
        console.error("SEND OTP ERROR:", error.message);
        return res.status(500).json({
            success: false,
            message: "Unable to send OTP",
        });
    }
};

