import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import handler from "../api/generate-report.js";
import { resetRateLimitState } from "../api/_ratelimit.js";
import { mockReq, mockRes, VALID_INPUTS } from "./helpers.js";

describe("generate-report", () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.ANTHROPIC_API_KEY;
  const originalUrl = process.env.UPSTASH_REDIS_REST_URL;
  const originalToken = process.env.UPSTASH_REDIS_REST_TOKEN;

  beforeEach(() => {
    resetRateLimitState();
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    process.env.ANTHROPIC_API_KEY = "test-key";
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    resetRateLimitState();
    if (originalKey === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = originalKey;
    if (originalUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
    else process.env.UPSTASH_REDIS_REST_URL = originalUrl;
    if (originalToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
    else process.env.UPSTASH_REDIS_REST_TOKEN = originalToken;
  });

  it("validates empty requests before calling Redis or the AI API", async () => {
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

  it("returns a deterministic report when the AI call fails", async () => {
    globalThis.fetch = async () => {
      throw new Error("fetch failed");
    };
    const res = mockRes();
    await handler(mockReq({ body: { inputs: VALID_INPUTS } }), res);
    assert.equal(res.statusCode, 200);
    assert.match(res.body.report, /## Your PG&E Reality/);
    assert.match(res.body.report, /93720/);
    assert.match(res.body.report, /\$260/);
    assert.match(res.body.report, /expired Dec 31, 2025/);
    assert.match(res.body.report, /start construction by July 4, 2026 or are finished by the end of 2027/);
  });

  it("returns a deterministic report when the API key is missing", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const res = mockRes();
    await handler(mockReq({ body: { inputs: VALID_INPUTS } }), res);
    assert.equal(res.statusCode, 200);
    assert.match(res.body.report, /## What Happens Next/);
  });
});
