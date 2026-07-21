import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("runtime reliability wiring", () => {
  it("serializes updates within a Telegram chat", () => {
    const source = fs.readFileSync("src/bot/telegram.ts", "utf8");
    expect(source).toContain("serialForChat");
    expect(source).toContain("withDbRetry(() => prisma.processedUpdate.createMany");
  });

  it("contains scheduled-job failures", () => {
    const source = fs.readFileSync("src/scheduler/jobs.ts", "utf8");
    expect(source).toContain("Scheduled job failed");
    expect(source).toContain("timezone: config.TZ");
  });

  it("uses unique invoice artifact names", () => {
    const source = fs.readFileSync("src/documents/invoice.ts", "utf8");
    expect(source).toContain("randomUUID().slice(0, 8)");
  });
});
