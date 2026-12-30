import { isRedisReachable } from "./_ratelimit.js";
import { fetchWithTimeout } from "./_http.js";

async function isSupabaseReachable() {
  const sbUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const sbKey = process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_KEY;
  if (!sbUrl || !sbKey) return false;
  try {
    const res = await fetchWithTimeout(`${sbUrl.replace(/\/$/, "")}/rest/v1/`, {
      method: "GET",
      headers: {
        apikey: sbKey,
        Authorization: `Bearer ${sbKey}`,
      },
    }, 3000);
    // Any HTTP response means the host resolved and accepted a connection.
    return res.status > 0;
  } catch (err) {
    console.error("Supabase health probe failed:", err?.message || err);
    return false;
  }
}

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const [redis, supabase] = await Promise.all([
    isRedisReachable(),
    isSupabaseReachable(),
  ]);

  const status = redis && supabase ? "ok" : "degraded";
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "HEAD") return res.status(200).end();
  return res.status(200).json({ status, redis, supabase });
}
