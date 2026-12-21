const buckets = new Map();
const MAX_BUCKETS = 5000;

export function createRateLimiter({ windowMs = 60_000, max = 30, message = "Too many requests, please try again later." } = {}) {
  return (req, res, next) => {
    const now = Date.now();
    const ip = req.ip || req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown";
    const key = `${req.baseUrl || ""}:${ip}`;

    if (buckets.size > MAX_BUCKETS) {
      for (const [k, v] of buckets.entries()) {
        if (v.resetAt <= now) buckets.delete(k);
      }
      if (buckets.size > MAX_BUCKETS) buckets.clear();
    }

    let entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 1, resetAt: now + windowMs };
      buckets.set(key, entry);
      return next();
    }

    entry.count += 1;
    if (entry.count > max) {
      return res.status(429).json({
        success: false,
        message,
      });
    }

    return next();
  };
}
