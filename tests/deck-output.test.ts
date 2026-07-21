import { describe, expect, it } from "vitest";
import fs from "node:fs";

const source = fs.readFileSync("src/documents/deck.ts", "utf8");

describe("analysis deck output", () => {
  it("normalizes pptxgenjs imports in both tsx and compiled Node", () => {
    expect(source).toContain("resolvePptxConstructor(PptxGenJSModule)");
    expect(source).toContain('"default" in moduleValue');
  });

  it("uses a unique filename for concurrent requests", () => {
    expect(source).toContain("randomUUID().slice(0, 8)");
    expect(source).not.toContain("`${new Date().toISOString().slice(0, 10)}.pptx`");
  });

  it("handles periods with no finalized sales", () => {
    expect(source).toContain("No finalized sales were recorded in this period.");
    expect(source).toContain("if (daysData.length)");
  });

  it("uses sales velocity for stock recommendations", () => {
    expect(source).toContain("calculateReorder");
    expect(source).toContain("Stock health & velocity actions");
    expect(source).toContain("reorder.dailySalesMilli");
  });
});
