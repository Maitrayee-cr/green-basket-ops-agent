import { describe, expect, it } from "vitest";
import { calculateReorder } from "../src/lib/reorder.js";

describe("sales velocity reorder calculation", () => {
  it("raises the reorder point when recent sales exceed the configured threshold", () => {
    const result = calculateReorder({
      stockMilli: 10_000,
      configuredReorderMilli: 5_000,
      soldMilli: 60_000,
      windowDays: 30,
      leadTimeDays: 7,
      targetCoverDays: 14
    });
    expect(result.dailySalesMilli).toBe(2_000);
    expect(result.velocityReorderMilli).toBe(14_000);
    expect(result.effectiveReorderMilli).toBe(14_000);
    expect(result.suggestedOrderMilli).toBe(18_000);
    expect(result.needsReorder).toBe(true);
  });

  it("falls back to the configured threshold when there are no recent sales", () => {
    expect(calculateReorder({ stockMilli: 6_000, configuredReorderMilli: 5_000, soldMilli: 0 })).toMatchObject({
      effectiveReorderMilli: 5_000,
      suggestedOrderMilli: 4_000,
      daysOfCover: null,
      needsReorder: false
    });
  });
});
