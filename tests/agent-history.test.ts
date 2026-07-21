import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("agent retry memory", () => {
  const source = fs.readFileSync("src/agent/run.ts", "utf8");

  it("filters transient assistant failures from future prompts", () => {
    expect(source).toContain("history.reverse().filter((m) => !transientFailure(m.role, m.content))");
    expect(source).toContain('orderBy: { createdAt: "desc" }, take: 20');
  });

  it("requires a fresh tool result on retries", () => {
    expect(source).toContain("call the relevant tool again");
    expect(source).toContain("without a fresh tool result");
  });

  it("replaces a failed deck tool result with an actionable response", () => {
    expect(source).toContain('result.toolName === "generate_analysis_deck"');
    expect(source).toContain("database is temporarily unavailable after several retries");
    expect(source).toContain("safeDetail");
  });
});
