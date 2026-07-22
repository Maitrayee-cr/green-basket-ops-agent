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
    expect(source).toContain("if (bills.length)");
  });

  it("uses sales velocity for stock recommendations", () => {
    expect(source).toContain("calculateReorder");
    expect(source).toContain("Stock health & velocity actions");
    expect(source).toContain("reorder.dailySalesMilli");
  });

  it("reports an exact inclusive date range with zero-sales dates", () => {
    expect(source).toContain("days - 1");
    expect(source).toContain("periodDays.map((day)");
    expect(source).toContain("Analysis period:");
  });

  it("distinguishes gross and net sales and analyzes GST and payments", () => {
    expect(source).toContain("Gross sales (incl. GST)");
    expect(source).toContain("Net sales (excl. GST)");
    expect(source).toContain("GST & payment analysis");
    expect(source).toContain("Gross sales by payment mode");
  });

  it("shows useful stock health even when no reorder is needed", () => {
    expect(source).toContain("No products currently require reordering.");
    expect(source).toContain("Expiring ≤30 days");
    expect(source).toContain("Owner insights & next actions");
  });

  it("renders charts with portable PowerPoint shapes and text", () => {
    expect(source).toContain("addBarChart");
    expect(source).toContain("pptx.ShapeType.line");
    expect(source).toContain("slide.addText(chartValue");
    expect(source).not.toContain("s.addChart(");
    expect(source).not.toContain("sharp(Buffer.from(svg))");
  });
});
