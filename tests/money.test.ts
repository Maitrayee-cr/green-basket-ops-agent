import { describe, expect, it } from "vitest";
import { taxInclusiveBreakdown, toMilli, toPaise } from "../src/lib/money.js";

describe("money and GST", () => {
  it("uses integer paise and milli-units", () => {
    expect(toPaise(62)).toBe(6200);
    expect(toMilli(2.5)).toBe(2500);
  });

  it("splits inclusive 12% GST into CGST and SGST without losing paise", () => {
    const result = taxInclusiveBreakdown(6200, 1200);
    expect(result.taxablePaise).toBe(5536);
    expect(result.cgstPaise).toBe(332);
    expect(result.sgstPaise).toBe(332);
    expect(result.taxablePaise + result.cgstPaise + result.sgstPaise).toBe(result.totalPaise);
  });

  it("handles zero-rated staples", () => {
    expect(taxInclusiveBreakdown(9600, 0)).toEqual({ taxablePaise: 9600, cgstPaise: 0, sgstPaise: 0, totalPaise: 9600 });
  });

  it("assigns an odd tax paise deterministically", () => {
    const result = taxInclusiveBreakdown(100, 500);
    expect(result.cgstPaise + result.sgstPaise).toBe(5);
    expect(result.sgstPaise).toBeGreaterThanOrEqual(result.cgstPaise);
  });
});
