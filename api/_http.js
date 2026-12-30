/** Shared HTTP helpers for Vercel serverless handlers. */

export function applyCors(req, res) {
  const allowed = process.env.ALLOWED_ORIGIN || "https://report.awenenergy.com";
  const origin = req.headers.origin || "";
  if (origin === allowed) {
    res.setHeader("Access-Control-Allow-Origin", allowed);
  }
}

export function parseJsonBody(req) {
  const body = req.body;
  if (body == null || body === "") return {};
  if (typeof body === "object") return body;
  if (typeof body === "string") {
    try {
      return JSON.parse(body);
    } catch {
      return null;
    }
  }
  return null;
}

export async function fetchWithTimeout(url, options = {}, ms = 8000) {
  return fetch(url, {
    ...options,
    signal: options.signal || AbortSignal.timeout(ms),
  });
}
