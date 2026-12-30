import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

describe("static SEO and routing files", () => {
  it("ships a real robots.txt and sitemap.xml", () => {
    const robots = readFileSync("public/robots.txt", "utf8");
    const sitemap = readFileSync("public/sitemap.xml", "utf8");
    assert.match(robots, /Sitemap: https:\/\/report.awenenergy.com\/sitemap.xml/);
    assert.match(sitemap, /https:\/\/report.awenenergy.com\/privacy/);
    assert.match(sitemap, /<urlset/);
  });

  it("does not rewrite unknown paths to the homepage", () => {
    const vercel = JSON.parse(readFileSync("vercel.json", "utf8"));
    const sources = vercel.rewrites.map((rule) => rule.source);
    assert.equal(sources.includes("/(.*)"), false);
    const notFound = readFileSync("public/404.html", "utf8");
    assert.match(notFound, /Page not found/);
    assert.match(notFound, /Awen Energy/);
  });
});
