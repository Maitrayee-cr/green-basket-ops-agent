import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { acquireBotLock } from "../src/lib/single-instance.js";

describe("single bot instance", () => {
  it("rejects a second process lock for the same token", () => {
    const token = `test-${randomUUID()}`;
    const release = acquireBotLock(token);
    try {
      expect(() => acquireBotLock(token)).toThrow(/Another local bot instance/);
    } finally {
      release();
    }
    const releaseAgain = acquireBotLock(token);
    releaseAgain();
  });
});
