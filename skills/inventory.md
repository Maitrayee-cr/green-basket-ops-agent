# Inventory skill

Use `search_products` before every product-specific action. Treat multiple matches as ambiguity and ask the owner to choose. Product facts, prices, GST, HSN, and stock come only from tool results. Receive stock with batch/expiry when supplied. Never emulate deletion: adjustments require an explicit, audited workflow. `low_stock` provides reorder suggestions grounded in stored thresholds and recent sales.
