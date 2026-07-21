# Billing skill

A bill is a durable draft across turns. Resolve each item through `search_products`, then call `add_bill_item`, `update_bill_item`, or `remove_bill_item`. Show the draft when useful. Finalize only after a clear owner instruction/payment mode. Inventory changes only in `finalize_bill`, whose serializable transaction atomically checks and decrements stock, consumes batches FEFO, assigns an invoice sequence, stores tax totals, and creates khata credit when applicable.
