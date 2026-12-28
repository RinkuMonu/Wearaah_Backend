import redis from "../middlewares/redis.js";

const MAX_MEMORY_ENTRIES = 250;
const memoryCache = new Map();

function pruneExpired() {
  const now = Date.now();
  for (const [key, entry] of memoryCache.entries()) {
    if (entry.expiresAt <= now) {
      memoryCache.delete(key);
    }
  }
  while (memoryCache.size > MAX_MEMORY_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey === undefined) break;
    memoryCache.delete(oldestKey);
  }
}

export async function getCache(key) {
  try {
    if (redis && redis.status === "ready") {
      const raw = await redis.get(key);
      return raw ? JSON.parse(raw) : null;
    }
  } catch (_) {}

  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    memoryCache.delete(key);
    return null;
  }
  return entry.value;
}

export async function setCache(key, value, ttlSeconds = 60) {
  try {
    if (redis && redis.status === "ready") {
      await redis.setex(key, ttlSeconds, JSON.stringify(value));
      return;
    }
  } catch (_) {}

  pruneExpired();
  memoryCache.set(key, {
    value,
    expiresAt: Date.now() + ttlSeconds * 1000,
  });
}

export async function invalidateCachePrefix(prefix) {
  try {
    if (redis && redis.status === "ready") {
      const keys = await redis.keys(`${prefix}*`);
      if (keys.length > 0) {
        await redis.del(...keys);
      }
    }
  } catch (_) {}

  for (const key of memoryCache.keys()) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }
}

export function clearAllCache() {
  memoryCache.clear();
}
