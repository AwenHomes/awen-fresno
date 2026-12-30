import { promises as dns } from "node:dns";
import { validateLeadPayload, sanitize } from "./_shared.js";
import { applyRateLimit } from "./_ratelimit.js";
import { applyCors, parseJsonBody, fetchWithTimeout } from "./_http.js";
import { CONSENT_TEXT, CONSENT_VERSION } from "../src/consent.js";

const SAVE_ERROR = "We couldn't save your request. Please email info@awenenergy.com and we will follow up.";

async function domainAcceptsMail(domain) {
  try {
    const mx = await dns.resolveMx(domain);
    if (mx && mx.length > 0) return true;
  } catch {
    // Fall through to A/AAAA lookup. RFC 5321 treats a host with an address
    // record as an implicit mail exchanger when no MX is published.
  }
  try {
    const ipv4 = await dns.resolve4(domain);
    if (ipv4 && ipv4.length > 0) return true;
  } catch {
    // Continue to IPv6.
  }
  try {
    const ipv6 = await dns.resolve6(domain);
    if (ipv6 && ipv6.length > 0) return true;
  } catch {
    return false;
  }
  return false;
}

function notificationEmail() {
  return (process.env.LEAD_NOTIFICATION_EMAIL || "info@awenenergy.com").trim();
}

function fromEmail() {
  return (process.env.LEAD_FROM_EMAIL || "leads@awenenergy.com").trim();
}

function leadEmailBody(lead) {
  return [
    "New Fresno PG&E report lead",
    "",
    `Timestamp: ${lead.consented_at}`,
    `Name: ${lead.name}`,
    `Email: ${lead.email}`,
    `Phone: ${lead.phone}`,
    "",
    "Consent choices:",
    `Methods: ${lead.consent_methods}`,
    `Version: ${lead.consent_version}`,
    `Exact text: ${lead.consent_text}`,
    `Consent URL: ${lead.consent_url}`,
    "",
    "Report inputs:",
    `Zip code: ${lead.zip_code}`,
    `Monthly bill: ${lead.monthly_bill}`,
    `Home size: ${lead.home_sqft}`,
    `Home age: ${lead.home_age}`,
    `Solar status: ${lead.solar_status}`,
    `Frustrations: ${lead.frustrations}`,
    `City: ${lead.city}`,
    `State: ${lead.state}`,
    `Source: ${lead.source}`,
  ].join("\n");
}

async function saveLeadToSupabase(lead) {
  const sbUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const sbKey = process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_KEY;
  if (!sbUrl || !sbKey) {
    console.error("Supabase is not configured; skipping database save");
    return false;
  }

  const insert = async (record) => {
    const sbRes = await fetchWithTimeout(`${sbUrl.replace(/\/$/, "")}/rest/v1/leads`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: sbKey,
        Authorization: `Bearer ${sbKey}`,
        Prefer: "return=minimal",
      },
      body: JSON.stringify(record),
    }, 8000);
    const body = await sbRes.text().catch(() => "");
    return { ok: sbRes.ok, status: sbRes.status, body };
  };

  try {
    let result = await insert(lead);
    if (!result.ok && /consent_version/i.test(result.body)) {
      console.error("Supabase rejected consent_version; retrying without that column");
      const { consent_version, ...withoutVersion } = lead;
      result = await insert(withoutVersion);
    }
    if (!result.ok) {
      console.error("Supabase lead insert failed:", result.status, result.body.slice(0, 300));
      return false;
    }
    return true;
  } catch (err) {
    console.error("Supabase lead insert error:", err?.message || err);
    return false;
  }
}

async function sendLeadEmail(lead) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error("RESEND_API_KEY is not set; skipping lead notification email");
    return false;
  }

  try {
    const res = await fetchWithTimeout("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: `Awen Energy <${fromEmail()}>`,
        to: [notificationEmail()],
        reply_to: lead.email,
        subject: `New Fresno report lead: ${lead.name}`,
        text: leadEmailBody(lead),
      }),
    }, 8000);
    const body = await res.text().catch(() => "");
    if (!res.ok) {
      console.error("Resend lead email failed:", res.status, body.slice(0, 300));
      return false;
    }
    return true;
  } catch (err) {
    console.error("Resend lead email error:", err?.message || err);
    return false;
  }
}

export default async function handler(req, res) {
  try {
    applyCors(req, res);
    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Methods", "POST");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      return res.status(204).end();
    }
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return res.status(405).json({ error: "Method not allowed" });
    }

    const payload = parseJsonBody(req);
    if (payload == null) {
      return res.status(400).json({ error: "Validation failed", details: ["Invalid JSON body"] });
    }

    const errors = validateLeadPayload(payload);
    if (errors.length > 0) {
      return res.status(400).json({ error: "Validation failed", details: errors });
    }

    const blocked = await applyRateLimit(req, res, "lead");
    if (blocked) return;

    const emailDomain = payload.email.trim().split("@")[1];
    const acceptsMail = await domainAcceptsMail(emailDomain);
    if (!acceptsMail) {
      return res.status(400).json({ error: "Validation failed", details: ["This email domain does not appear to accept mail"] });
    }

    const lead = {
      name:                sanitize(payload.name),
      email:               sanitize(payload.email).toLowerCase(),
      phone:               sanitize(payload.phone),
      state:               "California",
      city:                "Fresno",
      zip_code:            sanitize(payload.zip_code),
      monthly_bill:        Math.max(1, Math.min(9999, Number(payload.monthly_bill) || 0)),
      home_sqft:           sanitize(payload.home_sqft),
      home_age:            sanitize(payload.home_age),
      solar_status:        sanitize(payload.solar_status),
      frustrations:        sanitize(payload.frustrations),
      consent_methods:     sanitize(payload.consent_methods),
      consented_at:        new Date().toISOString(),
      consent_text:        CONSENT_TEXT,
      consent_version:     CONSENT_VERSION,
      consent_url:         sanitize(payload.consent_url).slice(0, 500),
      user_agent:          sanitize(payload.user_agent).slice(0, 500),
      source:              "fresno-ai-report",
      ai_report_generated: Boolean(payload.ai_report_generated),
    };

    const [supabaseSaved, emailSaved] = await Promise.all([
      saveLeadToSupabase(lead),
      sendLeadEmail(lead),
    ]);

    if (!supabaseSaved && !emailSaved) {
      return res.status(500).json({ error: SAVE_ERROR });
    }

    return res.status(200).json({
      success: true,
      saved: {
        supabase: supabaseSaved,
        email: emailSaved,
      },
    });
  } catch (err) {
    console.error("submit-lead failed:", err?.message || err);
    return res.status(500).json({ error: SAVE_ERROR });
  }
}
