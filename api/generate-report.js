import { validateInputs, buildPrompt, buildDeterministicReport } from "./_shared.js";
import { applyRateLimit } from "./_ratelimit.js";
import { applyCors, parseJsonBody, fetchWithTimeout } from "./_http.js";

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

    const body = parseJsonBody(req);
    if (body == null) {
      return res.status(400).json({ error: "Validation failed", details: ["Invalid JSON body"] });
    }

    const { inputs } = body;
    const validationErrors = validateInputs(inputs);
    if (validationErrors.length > 0) {
      return res.status(400).json({ error: "Validation failed", details: validationErrors });
    }

    const blocked = await applyRateLimit(req, res, "report");
    if (blocked) return;

    const fallback = () => buildDeterministicReport(inputs);
    const apiKey = process.env.ANTHROPIC_API_KEY || process.env.VITE_ANTHROPIC_API_KEY;
    if (!apiKey) {
      console.error("Anthropic API key missing; returning deterministic report");
      return res.status(200).json({ report: fallback() });
    }

    try {
      const prompt = buildPrompt(inputs);
      const response = await fetchWithTimeout("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: "claude-sonnet-4-6",
          max_tokens: 2048,
          messages: [{ role: "user", content: prompt }],
        }),
      }, 25000);

      if (!response.ok) {
        const errBody = await response.text().catch(() => "");
        console.error("Anthropic API returned", response.status, errBody.slice(0, 300));
        return res.status(200).json({ report: fallback() });
      }

      const data = await response.json();
      const report = data.content?.[0]?.text || "";
      if (!report.trim()) {
        console.error("Anthropic API returned an empty report; using deterministic fallback");
        return res.status(200).json({ report: fallback() });
      }
      return res.status(200).json({ report });
    } catch (err) {
      console.error("Anthropic API call failed; using deterministic fallback:", err?.message || err);
      return res.status(200).json({ report: fallback() });
    }
  } catch (err) {
    console.error("generate-report failed:", err?.message || err);
    return res.status(500).json({
      error: "Internal server error",
      details: ["Unable to generate a report right now"],
    });
  }
}
