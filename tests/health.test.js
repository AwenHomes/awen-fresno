import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import handler from "../api/health.js";
import { mockReq, mockRes } from "./helpers.js";

describe("health", () => {
  const originalFetch = globalThis.fetch;
  const envKeys = [
    "UPSTASH_REDIS_REST_URL",
    "UPSTASH_REDIS_REST_TOKEN",
    "SUPABASE_URL",
    "SUPABASE_SERVICE_KEY",
    "ANTHROPIC_API_KEY",
  ];
  const originalEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));

  beforeEach(() => {
    process.env.UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "test-token";
    process.env.SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_KEY = "service-key";
    process.env.ANTHROPIC_API_KEY = "sk-ant-secret";
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    for (const key of envKeys) {
      if (originalEnv[key] === undefined) delete process.env[key];
      else process.env[key] = originalEnv[key];
    }
  });

  it("returns only ok or degraded plus Redis and Supabase booleans", async () => {
    const urls = [];
    globalThis.fetch = async (url) => {
      urls.push(String(url));
      return { ok: true, status: 200 };
    };
    const res = mockRes();
    await handler(mockReq({ method: "GET" }), res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(Object.keys(res.body).sort(), ["redis", "status", "supabase"]);
    assert.equal(res.body.status, "ok");
    assert.equal(res.body.redis, true);
    assert.equal(res.body.supabase, true);
    assert.equal(urls.some((url) => url.includes("anthropic.com")), false);
    assert.equal(JSON.stringify(res.body).includes("sk-ant"), false);
  });

  it("reports degraded when Redis or Supabase is unreachable", async () => {
    globalThis.fetch = async () => {
      throw new Error("fetch failed");
    };
    const res = mockRes();
    await handler(mockReq({ method: "GET" }), res);
    assert.equal(res.body.status, "degraded");
    assert.equal(res.body.redis, false);
    assert.equal(res.body.supabase, false);
  });
});
