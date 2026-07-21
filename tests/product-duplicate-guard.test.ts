import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { normalizeProductName } from "../src/lib/product-name.js";

describe("product duplicate guard", () => {
  it("canonicalizes obvious duplicate labels and unit spacing", () => {
    expect(normalizeProductName(" Amul Butter 100 g (New) ")).toBe("amul butter 100g");
    expect(normalizeProductName("Amul Butter 100g")).toBe("amul butter 100g");
  });

  it("enforces one active canonical product name in the database", () => {
    const migration = fs.readFileSync("prisma/migrations/20260714183000_product_name_guard/migration.sql", "utf8");
    const store = fs.readFileSync("src/tools/store.ts", "utf8");
    expect(migration).toContain('CREATE UNIQUE INDEX "Product_active_normalizedName_key"');
    expect(migration).toContain('WHERE "active" = true');
    expect(store).toContain("Product already exists as");
  });
});
