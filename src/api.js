/* ── Input sanitizer (client-side, defense-in-depth) ──────── */
export function sanitize(str) {
  return String(str || "").replace(/[<>"'&]/g, "").trim().slice(0, 500);
}

/* ── Claude report generator (via server-side Vercel function) ─
   Sends structured inputs to the server, which validates them,
   builds the prompt server-side, and calls the Anthropic API.
   The prompt is never built or sent from the browser.
──────────────────────────────────────────────────────────────── */
export async function generateReport(inputs) {
  const res = await fetch("/api/generate-report", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ inputs }),
  });

  if (res.status === 429) {
    throw new Error("You've generated several reports recently. Please wait a few minutes and try again.");
  }

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const detail = data.details ? ` (${data.details.join(", ")})` : "";
    throw new Error((data.error || `Report generation failed (${res.status})`) + detail);
  }

  const data = await res.json();
  return data.report;
}

const LEAD_FALLBACK =
  "We couldn't save your request. Please email info@awenenergy.com and we will follow up.";

/* ── Lead submission (via server-side Vercel function) ─────── */
export async function submitLead(payload) {
  let res;
  try {
    res = await fetch("/api/submit-lead", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error(LEAD_FALLBACK);
  }

  if (res.status === 429) {
    throw new Error("You've submitted several requests recently. Please wait a few minutes and try again, or email info@awenenergy.com.");
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success !== true) {
    const detail = Array.isArray(data.details) && data.details.length
      ? ` ${data.details.join(" ")}`
      : "";
    throw new Error((data.error || LEAD_FALLBACK) + detail);
  }

  return data;
}
