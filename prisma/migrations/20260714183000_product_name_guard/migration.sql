-- Canonical names prevent the agent from creating the same active product
-- under a new SKU or with labels such as "(New)".
ALTER TABLE "Product" ADD COLUMN "normalizedName" TEXT;

UPDATE "Product"
SET "normalizedName" = lower(
  regexp_replace(
    regexp_replace(btrim("name"), '\s*\((new|duplicate|copy)\)\s*$', '', 'i'),
    '\s+', ' ', 'g'
  )
);

-- Keep the oldest in-stock record for each canonical name and preserve the
-- other rows as inactive audit history instead of deleting business data.
WITH ranked AS (
  SELECT "id", row_number() OVER (
    PARTITION BY "normalizedName"
    ORDER BY CASE WHEN "stockMilli" > 0 THEN 0 ELSE 1 END, "createdAt", "id"
  ) AS duplicate_rank
  FROM "Product"
  WHERE "active" = true
)
UPDATE "Product" AS product
SET "active" = false, "updatedAt" = CURRENT_TIMESTAMP
FROM ranked
WHERE product."id" = ranked."id" AND ranked.duplicate_rank > 1;

ALTER TABLE "Product" ALTER COLUMN "normalizedName" SET NOT NULL;
CREATE INDEX "Product_normalizedName_idx" ON "Product"("normalizedName");
CREATE UNIQUE INDEX "Product_active_normalizedName_key"
  ON "Product"("normalizedName") WHERE "active" = true;
