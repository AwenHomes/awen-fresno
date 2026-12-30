import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { applyRateLimit, resetRateLimitState } from "../api/_ratelimit.js";
import { mockReq, mockRes } from "./helpers.js";

describe("rate limiter", () => {
  const originalFetch = globalThis.fetch;
  const originalUrl = process.env.UPSTASH_REDIS_REST_URL;
  const originalToken = process.env.UPSTASH_REDIS_REST_TOKEN;

  beforeEach(() => {
    resetRateLimitState();
    process.env.UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "test-token";
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    resetRateLimitState();
    if (originalUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
    else process.env.UPSTASH_REDIS_REST_URL = originalUrl;
    if (originalToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
    else process.env.UPSTASH_REDIS_REST_TOKEN = originalToken;
  });

  it("fails open to the in-memory limiter when Redis fetch fails", async () => {
    globalThis.fetch = async () => {
      throw new Error("fetch failed");
    };
    const req = mockReq();
    const res = mockRes();
    const blocked = await applyRateLimit(req, res, "report");
    assert.equal(blocked, false);
    assert.equal(res.statusCode, 200);
  });

  it("uses the in-memory limiter when Redis is not configured", async () => {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    resetRateLimitState();
    const req = mockReq({ headers: { "x-forwarded-for": "203.0.113.77" } });
    for (let i = 0; i < 5; i++) {
      const res = mockRes();
      const blocked = await applyRateLimit(req, res, "report");
      assert.equal(blocked, false);
    }
    const res = mockRes();
    const blocked = await applyRateLimit(req, res, "report");
    assert.equal(blocked, true);
    assert.equal(res.statusCode, 429);
  });
});
