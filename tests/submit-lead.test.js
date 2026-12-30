import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import handler from "../api/submit-lead.js";
import { resetRateLimitState } from "../api/_ratelimit.js";
import { CONSENT_TEXT, CONSENT_VERSION } from "../src/consent.js";
import { mockReq, mockRes, VALID_LEAD } from "./helpers.js";

describe("submit-lead", () => {
  const originalFetch = globalThis.fetch;
  const envKeys = [
    "UPSTASH_REDIS_REST_URL",
    "UPSTASH_REDIS_REST_TOKEN",
    "SUPABASE_URL",
    "SUPABASE_SERVICE_KEY",
    "VITE_SUPABASE_URL",
    "VITE_SUPABASE_KEY",
    "RESEND_API_KEY",
    "LEAD_NOTIFICATION_EMAIL",
    "LEAD_FROM_EMAIL",
  ];
  const originalEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));

  beforeEach(() => {
    resetRateLimitState();
    for (const key of envKeys) delete process.env[key];
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    resetRateLimitState();
    for (const key of envKeys) {
      if (originalEnv[key] === undefined) delete process.env[key];
      else process.env[key] = originalEnv[key];
    }
  });

  it("validates empty requests before calling Redis", async () => {
    let fetchCalls = 0;
    process.env.UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "test-token";
    globalThis.fetch = async () => {
      fetchCalls += 1;
      throw new Error("fetch failed");
    };
    const res = mockRes();
    await handler(mockReq({ body: {} }), res);
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.error, "Validation failed");
    assert.equal(fetchCalls, 0);
  });

  it("returns an error when neither Supabase nor email can save the lead", async () => {
    const res = mockRes();
    await handler(mockReq({ body: VALID_LEAD }), res);
    assert.equal(res.statusCode, 500);
    assert.match(res.body.error, /info@awenenergy.com/);
  });

  it("treats the lead as saved when the notification email succeeds", async () => {
    process.env.RESEND_API_KEY = "re_test";
    const calls = [];
    globalThis.fetch = async (url, options) => {
      calls.push({ url: String(url), options });
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ id: "email_123" }),
      };
    };
    const res = mockRes();
    await handler(mockReq({ body: VALID_LEAD }), res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.saved.email, true);
    assert.equal(res.body.saved.supabase, false);
    const emailCall = calls.find((call) => call.url.includes("api.resend.com/emails"));
    assert.ok(emailCall);
    const payload = JSON.parse(emailCall.options.body);
    assert.equal(payload.to[0], "info@awenenergy.com");
    assert.match(payload.from, /leads@awenenergy.com/);
    assert.match(payload.text, /TEST - ignore/);
    assert.match(payload.text, /kaizen.ki.102@mail.grokbot.com/);
    assert.match(payload.text, new RegExp(`Version: ${CONSENT_VERSION}`));
    assert.equal(payload.text.includes(CONSENT_TEXT), true);
    assert.match(payload.text, /Zip code: 93720/);
  });
});
