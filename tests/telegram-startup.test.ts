import { describe, expect, it } from "vitest";
import fs from "node:fs";

const source = fs.readFileSync("src/index.ts", "utf8");

describe("Telegram startup resilience", () => {
  it("prefers IPv4 for macOS networks with broken IPv6 routes", () => {
    expect(source).toContain('dns.setDefaultResultOrder("ipv4first")');
  });

  it("retries temporary Telegram connection failures", () => {
    expect(source).toContain('"ETIMEDOUT"');
    expect(source).toContain("await launchBot()");
  });

  it("guards against two local bot instances", () => {
    expect(source).toContain("acquireBotLock(config.TELEGRAM_BOT_TOKEN)");
  });
});
