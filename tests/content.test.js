import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { CONSENT_HISTORY, CONSENT_TEXT, CONSENT_TEXT_V1, CONSENT_VERSION } from "../src/consent.js";

function walk(dir, files = []) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist" || name === ".git") continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, files);
    else files.push(path);
  }
  return files;
}

describe("business name and consent history", () => {
  it("does not use Awen Energy LLC in live site copy", () => {
    const liveFiles = walk(".").filter((file) => {
      if (file.endsWith("src/consent.js") || file.endsWith("tests/content.test.js")) return false;
      return /\.(js|jsx|html|md|txt|xml|json)$/.test(file);
    });
    for (const file of liveFiles) {
      const text = readFileSync(file, "utf8");
      assert.equal(text.includes("Awen Energy LLC"), false, `${file} still contains Awen Energy LLC`);
    }
  });

  it("bumps consent version and keeps the old LLC text in history", () => {
    assert.equal(CONSENT_VERSION, "2");
    assert.match(CONSENT_TEXT, /Awen Energy to contact me/);
    assert.equal(CONSENT_TEXT.includes("LLC"), false);
    assert.equal(CONSENT_HISTORY[0].version, "1");
    assert.equal(CONSENT_HISTORY[0].text, CONSENT_TEXT_V1);
    assert.match(CONSENT_TEXT_V1, /Awen Energy LLC/);
    assert.equal(CONSENT_HISTORY[1].text, CONSENT_TEXT);
  });
});
