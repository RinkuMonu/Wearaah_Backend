import crypto from "crypto";

const ZAAKPAY_URLS = {
  sandbox: "https://zaakstaging.zaakpay.com/api/paymentTransact/V8",
  production: "https://api.zaakpay.com/api/paymentTransact/V8",
};

export function getZaakpayConfig() {
  const merchantIdentifier = String(process.env.ZAAKPAY_MERCHANT_CODE || "").trim();
  const secretKey = String(process.env.ZAAKPAY_SECRET_KEY || "").trim();
  const environment =
    String(process.env.ZAAKPAY_ENVIRONMENT || "sandbox").trim().toLowerCase() === "production"
      ? "production"
      : "sandbox";
  const callbackUrl = String(
    process.env.PAYIN_CALLBACK_URL || process.env.CALLBACK_URL || ""
  ).trim();

  return {
    merchantIdentifier,
    secretKey,
    environment,
    actionUrl: ZAAKPAY_URLS[environment],
    callbackUrl,
  };
}

/**
 * Generates ZaakPay V8 HMAC-SHA256 checksum over sorted non-empty fields.
 */
export function generateZaakpayChecksum(params, secretKey) {
  const checksumString = Object.keys(params)
    .filter((key) => key !== "checksum" && params[key] !== undefined && params[key] !== null && String(params[key]) !== "")
    .sort()
    .map((key) => `${key}=${String(params[key])}&`)
    .join("");

  return crypto
    .createHmac("sha256", secretKey)
    .update(checksumString)
    .digest("hex");
}

export function buildZaakpayCheckout({
  orderNumber,
  amountInRupees,
  email,
  firstName,
  phoneNumber,
  returnUrl,
}) {
  const config = getZaakpayConfig();

  if (!config.merchantIdentifier || !config.secretKey) {
    throw new Error("ZaakPay credentials are not configured in environment variables");
  }

  const amountPaise = Math.max(100, Math.round(Number(amountInRupees) * 100));
  const resolvedReturnUrl = returnUrl || config.callbackUrl;

  const params = {
    amount: String(amountPaise),
    buyerEmail: String(email || "customer@wearaah.com").trim(),
    buyerFirstName: String(firstName || "Customer").trim().slice(0, 50),
    buyerPhoneNumber: String(phoneNumber || "").replace(/\D/g, "").slice(-10),
    currency: "INR",
    merchantIdentifier: config.merchantIdentifier,
    orderId: String(orderNumber),
    ...(resolvedReturnUrl ? { returnUrl: resolvedReturnUrl } : {}),
    txnDate: new Date().toISOString().slice(0, 10),
  };

  const checksum = generateZaakpayChecksum(params, config.secretKey);

  return {
    gateway: "zaakpay",
    environment: config.environment,
    actionUrl: config.actionUrl,
    method: "POST",
    params: {
      ...params,
      checksum,
    },
  };
}

const ZAAKPAY_RESPONSE_KEYS = [
  "amount",
  "bank",
  "bankid",
  "cardId",
  "cardScheme",
  "cardToken",
  "cardhashid",
  "doRedirect",
  "orderId",
  "paymentMethod",
  "paymentMode",
  "responseCode",
  "responseDescription",
  "productDescription",
  "product1Description",
  "product2Description",
  "product3Description",
  "product4Description",
  "pgTransId",
  "pgTransTime",
];

export function verifyZaakpayChecksum(body = {}) {
  const { secretKey } = getZaakpayConfig();
  if (!secretKey || !body?.checksum) return false;

  const received = String(body.checksum).toLowerCase();

  // ZaakPay V8 response checksum uses a fixed parameter sequence with trailing '&'
  const orderedKeys = ZAAKPAY_RESPONSE_KEYS.filter(
    (key) => body[key] !== undefined && body[key] !== null && String(body[key]) !== ""
  );
  if (orderedKeys.length > 0) {
    const orderedString = orderedKeys.map((key) => `${key}=${String(body[key])}&`).join("");
    const expectedOrdered = crypto
      .createHmac("sha256", secretKey)
      .update(orderedString)
      .digest("hex")
      .toLowerCase();
    if (expectedOrdered === received) return true;
  }

  const expectedSorted = generateZaakpayChecksum(body, secretKey).toLowerCase();
  return received === expectedSorted;
}
