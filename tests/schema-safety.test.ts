import { describe, expect, it } from "vitest";
import fs from "node:fs";

const schema = fs.readFileSync("prisma/schema.prisma", "utf8");
const store = fs.readFileSync("src/tools/store.ts", "utf8");

describe("data-layer safety invariants", () => {
  it("has unique Telegram update IDs for idempotency", () => expect(schema).toContain("updateId  String   @id"));
  it("has unique invoice numbers and draft/finalized states", () => { expect(schema).toContain("invoiceNumber  String?     @unique"); expect(schema).toContain("FINALIZED"); });
  it("uses serializable transactions", () => expect(store).toContain("TransactionIsolationLevel.Serializable"));
  it("guards stock in the atomic update predicate", () => expect(store).toContain("stockMilli: { gte: item.quantityMilli }"));
  it("only decrements inventory during finalization", () => expect(store.match(/stockMilli: \{ decrement:/g)?.length).toBe(1));
  it("uses FEFO batch ordering", () => expect(store).toContain('orderBy: [{ expiryDate: "asc" }, { receivedAt: "asc" }]'));
});
