import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

const REPORT_MAX = 5;
const LEAD_MAX = 3;
const WINDOW_MS = 10 * 60 * 1000;

let reportLimiter = null;
let leadLimiter = null;
const memoryHits = new Map();

function getRedis() {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  try {
    return new Redis({ url, token });
  } catch (err) {
    console.error("Rate limiter Redis is misconfigured:", err?.message || err);
    return null;
  }
}

/** 5 report generations per 10-minute window per IP */
export function getReportLimiter() {
  if (reportLimiter) return reportLimiter;
  const redis = getRedis();
  if (!redis) return null;
  reportLimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(REPORT_MAX, "10 m"),
    prefix: "rl:report",
  });
  return reportLimiter;
}

/** 3 lead submissions per 10-minute window per IP */
export function getLeadLimiter() {
  if (leadLimiter) return leadLimiter;
  const redis = getRedis();
  if (!redis) return null;
  leadLimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(LEAD_MAX, "10 m"),
    prefix: "rl:lead",
  });
  return leadLimiter;
}

/** Returns the client IP from Vercel headers */
export function getClientIp(req) {
  return (
    req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
    req.headers["x-real-ip"] ||
    req.socket?.remoteAddress ||
    "unknown"
  );
}

function memoryLimit(key, max) {
  const now = Date.now();
  const recent = (memoryHits.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= max) {
    memoryHits.set(key, recent);
    return {
      success: false,
      limit: max,
      remaining: 0,
      reset: (recent[0] || now) + WINDOW_MS,
    };
  }
  recent.push(now);
  memoryHits.set(key, recent);
  return {
    success: true,
    limit: max,
    remaining: Math.max(0, max - recent.length),
    reset: now + WINDOW_MS,
  };
}

function applyLimitResult(res, result) {
  res.setHeader("X-RateLimit-Limit", result.limit);
  res.setHeader("X-RateLimit-Remaining", result.remaining);
  res.setHeader("X-RateLimit-Reset", result.reset);
  if (!result.success) {
    res.status(429).json({ error: "Too many requests. Please try again later." });
    return true;
  }
  return false;
}

/**
 * Applies rate limiting. Returns true if the request should be blocked.
 * If Redis is unreachable or misconfigured, falls back to an in-memory
 * limiter and allows the request through when that fallback also fails.
 */
export async function applyRateLimit(req, res, kind) {
  const ip = getClientIp(req);
  const max = kind === "lead" ? LEAD_MAX : REPORT_MAX;
  const limiter = kind === "lead" ? getLeadLimiter() : getReportLimiter();

  if (limiter) {
    try {
      const result = await limiter.limit(ip);
      return applyLimitResult(res, result);
    } catch (err) {
      console.error("Rate limiter Redis error; using in-memory fallback:", err?.message || err);
    }
  } else if (process.env.UPSTASH_REDIS_REST_URL || process.env.UPSTASH_REDIS_REST_TOKEN) {
    console.error("Rate limiter Redis is misconfigured; using in-memory fallback");
  } else {
    console.error("Rate limiter Redis is not configured; using in-memory fallback");
  }

  try {
    return applyLimitResult(res, memoryLimit(`${kind}:${ip}`, max));
  } catch (err) {
    console.error("In-memory rate limiter failed; allowing request:", err?.message || err);
    return false;
  }
}

/** Test helper: clear cached Redis limiters and in-memory counters. */
export function resetRateLimitState() {
  reportLimiter = null;
  leadLimiter = null;
  memoryHits.clear();
}

/** Probe Redis reachability without throwing. */
export async function isRedisReachable() {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return false;
  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/ping`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(3000),
    });
    return res.ok;
  } catch (err) {
    console.error("Redis health probe failed:", err?.message || err);
    return false;
  }
}
