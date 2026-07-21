import { describe, expect, it } from "vitest";
import { isDatabaseConnectivityError, withDbRetry } from "../src/lib/db.js";

describe("database retry", () => {
  it("retries temporary Railway connectivity failures", async () => {
    let calls = 0;
    const result = await withDbRetry(async () => {
      calls++;
      if (calls < 3) throw Object.assign(new Error("Can't reach database server"), { code: "P1001" });
      return "connected";
    }, { attempts: 4, baseDelayMs: 1 });
    expect(result).toBe("connected");
    expect(calls).toBe(3);
  });

  it("does not retry business-rule errors", async () => {
    let calls = 0;
    await expect(withDbRetry(async () => { calls++; throw new Error("Insufficient stock"); }, { baseDelayMs: 1 })).rejects.toThrow("Insufficient stock");
    expect(calls).toBe(1);
  });

  it("recognizes Prisma and proxy connectivity failures", () => {
    expect(isDatabaseConnectivityError(Object.assign(new Error("connection failed"), { code: "P1001" }))).toBe(true);
    expect(isDatabaseConnectivityError(new Error("Can't reach database server at Railway proxy"))).toBe(true);
    expect(isDatabaseConnectivityError(new Error("Insufficient stock"))).toBe(false);
  });
});
