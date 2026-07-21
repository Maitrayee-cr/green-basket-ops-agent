import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { khataPosition } from "../src/tools/store.js";

describe("khata advance credit", () => {
  it("reports positive balances as an amount due", () => {
    expect(khataPosition(2_800)).toEqual({
      balance: "₹28.00",
      amountDue: "₹28.00",
      advanceCredit: "₹0.00",
      status: "DUE"
    });
  });

  it("reports negative balances as customer advance", () => {
    expect(khataPosition(-27_200)).toEqual({
      balance: "₹0.00",
      amountDue: "₹0.00",
      advanceCredit: "₹272.00",
      status: "ADVANCE"
    });
  });

  it("requires explicit confirmation before storing an overpayment", () => {
    const store = fs.readFileSync("src/tools/store.ts", "utf8");
    const tools = fs.readFileSync("src/agent/store-server.ts", "utf8");
    expect(store).toContain("amountPaise > amountDuePaise && !allowAdvance");
    expect(store).toContain("Advance credit confirmed");
    expect(tools).toContain("allowAdvance: z.boolean().default(false)");
  });
});
