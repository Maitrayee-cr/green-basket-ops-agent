import { tool } from "ai";
import { PaymentMode, Unit } from "@prisma/client";
import { z } from "zod";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import * as store from "../tools/store.js";
import { generateInvoicePdf } from "../documents/invoice.js";
import { generateAnalysisDeck } from "../documents/deck.js";

const safe = async <T>(operation: () => Promise<T>, toolName = "store_tool") => {
  try { return { ok: true, data: await operation() }; }
  catch (error) {
    const errorId = randomUUID().slice(0, 8);
    const detail = error instanceof Error ? error.stack ?? error.message : String(error);
    console.error(`Store tool failed [${errorId}] ${toolName}:`, detail);
    try {
      const dir = path.resolve("artifacts");
      fs.mkdirSync(dir, { recursive: true });
      fs.appendFileSync(path.join(dir, "bot-errors.log"), `${new Date().toISOString()} [${errorId}] ${toolName}\n${detail}\n\n`);
    } catch (logError) {
      console.error("Could not persist tool error log:", logError);
    }
    return { ok: false, error: error instanceof Error ? error.message : String(error), errorId };
  }
};

const define = (description: string, shape: z.ZodRawShape, execute: (args: any) => Promise<unknown>) => tool({
  description,
  inputSchema: z.object(shape),
  execute
});

export function createStoreTools(chatId: string, generatedFiles: string[]) {
  return {
    search_products: define("Find real products in the database. Always use this before referring to a product ID, price, GST rate or stock.", { query: z.string().trim().min(1) }, ({ query }) => safe(() => store.searchProducts(query))),
    create_product: define("Create a new product after all business fields are known. Never guess HSN or GST; ask the owner when missing.", { sku: z.string().trim().min(1), name: z.string().trim().min(1), aliases: z.array(z.string().trim().min(1)).default([]), unit: z.enum(Unit), loose: z.boolean().default(false), hsnCode: z.string().trim().min(1), gstPercent: z.number().min(0).max(100), costRupees: z.number().nonnegative(), sellRupees: z.number().nonnegative(), mrpRupees: z.number().nonnegative().optional(), reorderAt: z.number().nonnegative().default(0), barcode: z.string().trim().min(1).optional() }, (a) => safe(() => store.createProduct(a))),
    receive_stock: define("Receive inventory, optionally with a batch and expiry date. Product ID must come from search_products.", { productId: z.string().min(1), quantity: z.number().positive(), costRupees: z.number().nonnegative().optional(), mrpRupees: z.number().nonnegative().optional(), batchNumber: z.string().trim().min(1).optional(), expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD" ).optional(), reference: z.string().trim().min(1).optional() }, (a) => safe(() => store.receiveStock(a))),
    get_stock: define("Get current stock from the database.", { query: z.string().optional() }, ({ query }) => safe(() => store.getStock(query))),
    low_stock: define("List low stock and data-based reorder suggestions.", {}, () => safe(store.lowStock)),
    create_bill: define("Start a multi-turn draft bill. Creating a draft does not decrement stock.", { customerName: z.string().trim().min(1).optional() }, ({ customerName }) => safe(() => store.createBillDraft(chatId, customerName))),
    add_bill_item: define("Add a quantity to a draft bill after resolving a product ID with search_products.", { productId: z.string(), quantity: z.number().positive() }, ({ productId, quantity }) => safe(() => store.addBillItem(chatId, productId, quantity))),
    update_bill_item: define("Set a draft item's total quantity. Use for 'make it 6' edits.", { productId: z.string(), quantity: z.number().nonnegative() }, ({ productId, quantity }) => safe(() => store.updateBillItem(chatId, productId, quantity))),
    remove_bill_item: define("Remove an item from the draft bill.", { productId: z.string() }, ({ productId }) => safe(() => store.removeBillItem(chatId, productId))),
    show_bill: define("Show the current draft bill and GST totals.", {}, () => safe(() => store.getDraft(chatId))),
    finalize_bill: define("Atomically finalize the open bill and decrement stock. Use only when the owner clearly confirms billing/payment. UPI and CARD require a non-empty transaction reference; ask the owner for it before calling this tool. CASH and KHATA do not require a reference.", { paymentMode: z.enum(PaymentMode), paymentRef: z.string().trim().min(1).optional(), customerName: z.string().trim().min(1).optional() }, (a) => safe(() => store.finalizeBill(chatId, a.paymentMode, a.paymentRef, a.customerName))),
    cancel_bill: define("Cancel the draft without changing stock.", {}, () => safe(() => store.cancelDraft(chatId))),
    khata_balance: define("Look up an existing customer's khata balance.", { customerName: z.string() }, ({ customerName }) => safe(() => store.khataBalance(customerName))),
    record_khata_payment: define("Record a customer's khata payment. If it exceeds the amount due, first ask the owner to explicitly confirm the excess as advance credit; only then call with allowAdvance=true. Never infer confirmation.", { customerName: z.string(), amountRupees: z.number().positive(), note: z.string().optional(), allowAdvance: z.boolean().default(false) }, (a) => safe(() => store.recordKhataPayment(a.customerName, a.amountRupees, a.note, a.allowAdvance))),
    set_preference: define("Persist an owner preference across chats and new sessions.", { key: z.string(), value: z.string() }, ({ key, value }) => safe(() => store.setPreference(chatId, key, value))),
    get_preferences: define("Read persistent preferences before applying defaults.", {}, () => safe(() => store.getPreferences(chatId))),
    daily_close: define("Calculate the day's sales, GST, payment modes and top products from finalized bills.", {}, () => safe(() => store.dailyClose())),
    generate_invoice_pdf: define("Generate a clean GST invoice PDF for a finalized invoice number.", { invoiceNumber: z.string() }, ({ invoiceNumber }) => safe(async () => { const file = await generateInvoicePdf(invoiceNumber); generatedFiles.push(file); return { generated: true, invoiceNumber }; })),
    generate_analysis_deck: define("Generate a real PPTX business analysis deck with charts.", { days: z.number().int().min(1).max(365).default(7) }, ({ days }) => safe(async () => { const file = await generateAnalysisDeck(days); generatedFiles.push(file); return { generated: true, days }; }, "generate_analysis_deck"))
  };
}
