import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("owner language support", () => {
  it("instructs the agent to understand and answer in Tamil without changing business facts", () => {
    const agent = fs.readFileSync("src/agent/run.ts", "utf8");
    const skill = fs.readFileSync("skills/language.md", "utf8");
    expect(agent).toContain("English, Hindi, or Tamil");
    expect(agent).toContain("Preserve product names, numbers, units, invoice numbers, and ₹ amounts exactly");
    expect(skill).toContain("Tamil script");
  });
});
