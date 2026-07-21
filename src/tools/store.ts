import { BillStatus, KhataType, PaymentMode, Prisma, StockMovementType, Unit } from "@prisma/client";
import { prisma, withDbRetry } from "../lib/db.js";
import { fromMilli, rupees, taxInclusiveBreakdown, toMilli, toPaise } from "../lib/money.js";
import { STORE } from "../config.js";
import { normalizeProductName } from "../lib/product-name.js";
import { calculateReorder } from "../lib/reorder.js";

const serializable = { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 5_000, timeout: 15_000 } as const;
const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

export async function searchProducts(query: string) {
  const q = normalize(query);
  const products = await withDbRetry(() => prisma.product.findMany({ where: { active: true }, orderBy: { name: "asc" } }));
  const matches = products.filter((p) => normalize(p.name).includes(q) || normalize(p.sku) === q || p.aliases.some((a) => normalize(a).includes(q) || q.includes(normalize(a))));
  return matches.slice(0, 8).map((p) => ({ id: p.id, sku: p.sku, name: p.name, unit: p.unit, loose: p.loose, gstPercent: p.gstRateBps / 100, sellPrice: p.sellPaise / 100, stock: fromMilli(p.stockMilli), reorderAt: fromMilli(p.reorderMilli) }));
}

export async function createProduct(input: { sku: string; name: string; aliases?: string[]; unit: Unit; loose?: boolean; hsnCode: string; gstPercent: number; costRupees: number; sellRupees: number; mrpRupees?: number; reorderAt?: number; barcode?: string }) {
  const costPaise = toPaise(input.costRupees);
  const sellPaise = toPaise(input.sellRupees);
  const mrpPaise = input.mrpRupees === undefined ? null : toPaise(input.mrpRupees);
  if (costPaise < 0 || sellPaise < 0 || mrpPaise !== null && mrpPaise < 0) throw new Error("Prices cannot be negative.");
  if (input.gstPercent < 0 || input.gstPercent > 100) throw new Error("GST percentage must be between 0 and 100.");
  if ((input.reorderAt ?? 0) < 0) throw new Error("Reorder level cannot be negative.");
  if (sellPaise < costPaise) throw new Error("Selling below cost is not allowed.");
  if (mrpPaise !== null && sellPaise > mrpPaise) throw new Error("Selling price cannot exceed MRP.");
  const normalizedName = normalizeProductName(input.name);
  if (!normalizedName) throw new Error("Product name must contain letters or numbers.");
  return prisma.$transaction(async (tx) => {
    const duplicate = await tx.product.findFirst({ where: { normalizedName, active: true }, select: { name: true, sku: true } });
    if (duplicate) throw new Error(`Product already exists as ${duplicate.name} (${duplicate.sku}). Receive stock against that product instead of creating a duplicate.`);
    return tx.product.create({ data: { sku: input.sku.trim().toUpperCase(), name: input.name.trim(), normalizedName, aliases: input.aliases ?? [], unit: input.unit, loose: input.loose ?? false, hsnCode: input.hsnCode.trim(), gstRateBps: Math.round(input.gstPercent * 100), costPaise, sellPaise, mrpPaise, reorderMilli: toMilli(input.reorderAt ?? 0), barcode: input.barcode } });
  }, serializable);
}

export async function receiveStock(input: { productId: string; quantity: number; costRupees?: number; mrpRupees?: number; batchNumber?: string; expiryDate?: string; reference?: string }) {
  if (input.quantity <= 0) throw new Error("Received quantity must be positive.");
  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findUniqueOrThrow({ where: { id: input.productId } });
    const costPaise = input.costRupees === undefined ? product.costPaise : toPaise(input.costRupees);
    const mrpPaise = input.mrpRupees === undefined ? product.mrpPaise : toPaise(input.mrpRupees);
    const quantityMilli = toMilli(input.quantity);
    if (quantityMilli <= 0) throw new Error("Received quantity is too small; use at least 0.001 units.");
    if (costPaise < 0 || mrpPaise !== null && mrpPaise < 0) throw new Error("Prices cannot be negative.");
    if (mrpPaise !== null && product.sellPaise > mrpPaise) throw new Error("Current sell price exceeds the new MRP.");
    const expiryDate = input.expiryDate ? new Date(`${input.expiryDate}T00:00:00.000Z`) : null;
    if (expiryDate && (Number.isNaN(expiryDate.getTime()) || expiryDate.toISOString().slice(0, 10) !== input.expiryDate)) throw new Error("Expiry date must be a valid YYYY-MM-DD date.");
    await tx.product.update({ where: { id: product.id }, data: { stockMilli: { increment: quantityMilli }, costPaise, mrpPaise } });
    if (input.batchNumber || input.expiryDate) {
      const batchNumber = input.batchNumber ?? `AUTO-${Date.now()}`;
      await tx.stockBatch.upsert({ where: { productId_batchNumber: { productId: product.id, batchNumber } }, update: { remainingMilli: { increment: quantityMilli }, expiryDate: expiryDate ?? undefined, costPaise }, create: { productId: product.id, batchNumber, expiryDate, remainingMilli: quantityMilli, costPaise } });
    }
    await tx.stockMovement.create({ data: { productId: product.id, type: StockMovementType.RECEIVE, quantityMilli, reference: input.reference } });
    return { product: product.name, received: input.quantity, newStock: fromMilli(product.stockMilli + quantityMilli), batch: input.batchNumber, expiryDate: input.expiryDate };
  }, serializable);
}

export async function getStock(query?: string) {
  const products = query ? await searchProducts(query) : await withDbRetry(() => prisma.product.findMany({ where: { active: true }, orderBy: { name: "asc" }, take: 50 }));
  return products;
}

export async function lowStock() {
  const windowDays = 30;
  const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);
  const products = await withDbRetry(() => prisma.product.findMany({
    where: { active: true },
    orderBy: { name: "asc" },
    include: { movements: { where: { type: StockMovementType.SALE, createdAt: { gte: since } }, select: { quantityMilli: true } } }
  }));
  return products.map((product) => {
    const soldMilli = product.movements.reduce((sum, movement) => sum + Math.max(-movement.quantityMilli, 0), 0);
    const reorder = calculateReorder({ stockMilli: product.stockMilli, configuredReorderMilli: product.reorderMilli, soldMilli, windowDays });
    return { product, reorder, soldMilli };
  }).filter(({ reorder }) => reorder.needsReorder).map(({ product, reorder, soldMilli }) => ({
    productId: product.id,
    product: product.name,
    stock: fromMilli(product.stockMilli),
    configuredReorderAt: fromMilli(product.reorderMilli),
    reorderAt: fromMilli(reorder.effectiveReorderMilli),
    soldLast30Days: fromMilli(soldMilli),
    averageDailySales: fromMilli(reorder.dailySalesMilli),
    daysOfCover: reorder.daysOfCover === null ? null : Number(reorder.daysOfCover.toFixed(1)),
    suggestedOrder: fromMilli(reorder.suggestedOrderMilli),
    unit: product.unit
  }));
}

async function activeDraft(chatId: string) {
  return withDbRetry(() => prisma.bill.findFirst({ where: { telegramChatId: chatId, status: BillStatus.DRAFT }, include: { items: { include: { product: true } } }, orderBy: { createdAt: "desc" } }));
}

export async function createBillDraft(chatId: string, customerName?: string) {
  const existing = await activeDraft(chatId);
  if (existing) return { billId: existing.id, message: "An open bill already exists. Continue editing it or finalize/cancel it." };
  let customerId: string | undefined;
  if (customerName) {
    const customer = await prisma.customer.upsert({ where: { normalizedName: normalize(customerName) }, update: {}, create: { name: customerName.trim(), normalizedName: normalize(customerName) } });
    customerId = customer.id;
  }
  const bill = await prisma.bill.create({ data: { telegramChatId: chatId, customerId } });
  return { billId: bill.id, status: bill.status };
}

export async function addBillItem(chatId: string, productId: string, quantity: number) {
  if (quantity <= 0) throw new Error("Quantity must be positive.");
  const bill = (await activeDraft(chatId)) ?? await prisma.bill.create({ data: { telegramChatId: chatId }, include: { items: { include: { product: true } } } });
  const product = await prisma.product.findUniqueOrThrow({ where: { id: productId } });
  const quantityMilli = toMilli(quantity);
  if (quantityMilli <= 0) throw new Error("Quantity is too small; use at least 0.001 units.");
  const current = bill.items.find((i) => i.productId === productId)?.quantityMilli ?? 0;
  if (current + quantityMilli > product.stockMilli) throw new Error(`Only ${fromMilli(product.stockMilli)} ${product.unit.toLowerCase()} of ${product.name} is available.`);
  const gross = Math.round((product.sellPaise * (current + quantityMilli)) / 1000);
  const tax = taxInclusiveBreakdown(gross, product.gstRateBps);
  await prisma.billItem.upsert({ where: { billId_productId: { billId: bill.id, productId } }, update: { quantityMilli: current + quantityMilli, unitPricePaise: product.sellPaise, gstRateBps: product.gstRateBps, ...tax }, create: { billId: bill.id, productId, quantityMilli, unitPricePaise: product.sellPaise, gstRateBps: product.gstRateBps, ...tax } });
  return getDraft(chatId);
}

export async function updateBillItem(chatId: string, productId: string, quantity: number) {
  const bill = await activeDraft(chatId);
  if (!bill) throw new Error("No open bill.");
  if (quantity <= 0) {
    await prisma.billItem.deleteMany({ where: { billId: bill.id, productId } });
    return getDraft(chatId);
  }
  const product = await prisma.product.findUniqueOrThrow({ where: { id: productId } });
  const quantityMilli = toMilli(quantity);
  if (quantityMilli <= 0) throw new Error("Quantity is too small; use at least 0.001 units.");
  if (quantityMilli > product.stockMilli) throw new Error(`Only ${fromMilli(product.stockMilli)} ${product.unit.toLowerCase()} is available.`);
  const gross = Math.round((product.sellPaise * quantityMilli) / 1000);
  const tax = taxInclusiveBreakdown(gross, product.gstRateBps);
  await prisma.billItem.update({ where: { billId_productId: { billId: bill.id, productId } }, data: { quantityMilli, unitPricePaise: product.sellPaise, gstRateBps: product.gstRateBps, ...tax } });
  return getDraft(chatId);
}

export async function removeBillItem(chatId: string, productId: string) { return updateBillItem(chatId, productId, 0); }

export async function getDraft(chatId: string) {
  const bill = await activeDraft(chatId);
  if (!bill) return { message: "No open bill." };
  const subtotalPaise = bill.items.reduce((s, i) => s + i.taxablePaise, 0);
  const cgstPaise = bill.items.reduce((s, i) => s + i.cgstPaise, 0);
  const sgstPaise = bill.items.reduce((s, i) => s + i.sgstPaise, 0);
  const totalPaise = bill.items.reduce((s, i) => s + i.totalPaise, 0);
  return { billId: bill.id, items: bill.items.map((i) => ({ productId: i.productId, product: i.product.name, quantity: fromMilli(i.quantityMilli), unit: i.product.unit, price: rupees(i.unitPricePaise), gstPercent: i.gstRateBps / 100, total: rupees(i.totalPaise) })), subtotal: rupees(subtotalPaise), cgst: rupees(cgstPaise), sgst: rupees(sgstPaise), total: rupees(totalPaise) };
}

async function consumeFefo(tx: Prisma.TransactionClient, productId: string, required: number) {
  const batches = await tx.stockBatch.findMany({ where: { productId, remainingMilli: { gt: 0 } }, orderBy: [{ expiryDate: "asc" }, { receivedAt: "asc" }] });
  let left = required;
  for (const batch of batches) {
    if (!left) break;
    const take = Math.min(left, batch.remainingMilli);
    await tx.stockBatch.update({ where: { id: batch.id }, data: { remainingMilli: { decrement: take } } });
    left -= take;
  }
}

export function validatePaymentReference(paymentMode: PaymentMode, paymentRef?: string) {
  const normalizedReference = paymentRef?.trim() || undefined;
  if ((paymentMode === PaymentMode.UPI || paymentMode === PaymentMode.CARD) && !normalizedReference) {
    throw new Error(`A transaction reference is required for ${paymentMode} payments.`);
  }
  return normalizedReference;
}

export async function finalizeBill(chatId: string, paymentMode: PaymentMode, paymentRef?: string, customerName?: string) {
  const normalizedPaymentRef = validatePaymentReference(paymentMode, paymentRef);
  return prisma.$transaction(async (tx) => {
    const draft = await tx.bill.findFirst({ where: { telegramChatId: chatId, status: BillStatus.DRAFT }, include: { items: { include: { product: true } } }, orderBy: { createdAt: "desc" } });
    if (!draft) throw new Error("No open bill to finalize.");
    if (!draft.items.length) throw new Error("Cannot finalize an empty bill.");
    for (const item of draft.items) {
      const changed = await tx.product.updateMany({ where: { id: item.productId, stockMilli: { gte: item.quantityMilli } }, data: { stockMilli: { decrement: item.quantityMilli } } });
      if (changed.count !== 1) throw new Error(`Insufficient stock for ${item.product.name}; the bill was not finalized.`);
      await consumeFefo(tx, item.productId, item.quantityMilli);
      await tx.stockMovement.create({ data: { productId: item.productId, billId: draft.id, type: StockMovementType.SALE, quantityMilli: -item.quantityMilli, reference: draft.id } });
    }
    const subtotalPaise = draft.items.reduce((s, i) => s + i.taxablePaise, 0);
    const cgstPaise = draft.items.reduce((s, i) => s + i.cgstPaise, 0);
    const sgstPaise = draft.items.reduce((s, i) => s + i.sgstPaise, 0);
    const totalPaise = draft.items.reduce((s, i) => s + i.totalPaise, 0);
    const seq = await tx.invoiceSequence.upsert({ where: { key: STORE.invoicePrefix }, update: { value: { increment: 1 } }, create: { key: STORE.invoicePrefix, value: 1 } });
    const invoiceNumber = `${STORE.invoicePrefix}-${new Date().getFullYear()}-${String(seq.value).padStart(6, "0")}`;
    let customerId = draft.customerId;
    if (paymentMode === PaymentMode.KHATA) {
      if (!customerName && !customerId) throw new Error("A customer name is required for khata billing.");
      if (!customerId) {
        const customer = await tx.customer.upsert({ where: { normalizedName: normalize(customerName!) }, update: {}, create: { name: customerName!.trim(), normalizedName: normalize(customerName!) } });
        customerId = customer.id;
      }
      await tx.customer.update({ where: { id: customerId }, data: { balancePaise: { increment: totalPaise } } });
      await tx.khataEntry.create({ data: { customerId, billId: draft.id, type: KhataType.CREDIT, amountPaise: totalPaise, note: invoiceNumber } });
    }
    const finalized = await tx.bill.update({ where: { id: draft.id }, data: { status: BillStatus.FINALIZED, invoiceNumber, paymentMode, paymentRef: normalizedPaymentRef, customerId, subtotalPaise, cgstPaise, sgstPaise, totalPaise, finalizedAt: new Date() }, include: { items: { include: { product: true } }, customer: true } });
    return { invoiceNumber, billId: finalized.id, total: rupees(totalPaise), paymentMode, paymentRef: normalizedPaymentRef, customer: finalized.customer?.name };
  }, serializable);
}

export async function cancelDraft(chatId: string) {
  const bill = await activeDraft(chatId);
  if (!bill) throw new Error("No open bill to cancel.");
  await prisma.bill.update({ where: { id: bill.id }, data: { status: BillStatus.CANCELLED } });
  return { cancelled: true, billId: bill.id };
}

export async function khataBalance(customerName: string) {
  const customer = await withDbRetry(() => prisma.customer.findUnique({ where: { normalizedName: normalize(customerName) }, include: { khataEntries: { orderBy: { createdAt: "desc" }, take: 5 } } }));
  if (!customer) throw new Error(`No khata exists for ${customerName}.`);
  return { customer: customer.name, ...khataPosition(customer.balancePaise), recentEntries: customer.khataEntries.map((e) => ({ type: e.type, amount: rupees(e.amountPaise), date: e.createdAt, note: e.note })) };
}

export function khataPosition(balancePaise: number) {
  const duePaise = Math.max(balancePaise, 0);
  const advancePaise = Math.max(-balancePaise, 0);
  return {
    balance: rupees(duePaise),
    amountDue: rupees(duePaise),
    advanceCredit: rupees(advancePaise),
    status: advancePaise > 0 ? "ADVANCE" as const : duePaise > 0 ? "DUE" as const : "SETTLED" as const
  };
}

export async function recordKhataPayment(customerName: string, amountRupees: number, note?: string, allowAdvance = false) {
  if (amountRupees <= 0) throw new Error("Payment must be positive.");
  return prisma.$transaction(async (tx) => {
    const customer = await tx.customer.findUnique({ where: { normalizedName: normalize(customerName) } });
    if (!customer) throw new Error(`No khata exists for ${customerName}.`);
    const amountPaise = toPaise(amountRupees);
    if (amountPaise <= 0) throw new Error("Payment is too small; use at least ₹0.01.");
    const amountDuePaise = Math.max(customer.balancePaise, 0);
    const newBalancePaise = customer.balancePaise - amountPaise;
    const newAdvancePaise = Math.max(-newBalancePaise, 0);
    if (amountPaise > amountDuePaise && !allowAdvance) {
      throw new Error(`Payment exceeds ${customer.name}'s amount due of ${rupees(amountDuePaise)}. Explicitly confirm storing ${rupees(newAdvancePaise)} as advance credit, then retry with advance confirmation.`);
    }
    await tx.customer.update({ where: { id: customer.id }, data: { balancePaise: { decrement: amountPaise } } });
    const auditNote = newAdvancePaise > 0 ? [note, `Advance credit confirmed: ${rupees(newAdvancePaise)}`].filter(Boolean).join(" | ") : note;
    await tx.khataEntry.create({ data: { customerId: customer.id, type: KhataType.PAYMENT, amountPaise, note: auditNote } });
    return { customer: customer.name, paid: rupees(amountPaise), ...khataPosition(newBalancePaise) };
  }, serializable);
}

export async function setPreference(chatId: string, key: string, value: string) {
  await prisma.preference.upsert({ where: { telegramChatId_key: { telegramChatId: chatId, key: normalize(key) } }, update: { value }, create: { telegramChatId: chatId, key: normalize(key), value } });
  return { remembered: true, key: normalize(key), value };
}

export async function getPreferences(chatId: string) {
  const rows = await withDbRetry(() => prisma.preference.findMany({ where: { telegramChatId: chatId } }));
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export async function dailyClose(date = new Date()) {
  const start = new Date(date); start.setHours(0, 0, 0, 0);
  const end = new Date(start); end.setDate(end.getDate() + 1);
  const bills = await withDbRetry(() => prisma.bill.findMany({ where: { status: BillStatus.FINALIZED, finalizedAt: { gte: start, lt: end } }, include: { items: { include: { product: true } } } }));
  const byPayment: Record<string, number> = {};
  const byItem: Record<string, number> = {};
  for (const b of bills) {
    byPayment[b.paymentMode ?? "UNKNOWN"] = (byPayment[b.paymentMode ?? "UNKNOWN"] ?? 0) + b.totalPaise;
    for (const i of b.items) byItem[i.product.name] = (byItem[i.product.name] ?? 0) + i.quantityMilli;
  }
  return { date: start.toISOString().slice(0, 10), bills: bills.length, sales: rupees(bills.reduce((s, b) => s + b.totalPaise, 0)), cgst: rupees(bills.reduce((s, b) => s + b.cgstPaise, 0)), sgst: rupees(bills.reduce((s, b) => s + b.sgstPaise, 0)), paymentBreakdown: Object.fromEntries(Object.entries(byPayment).map(([k, v]) => [k, rupees(v)])), topItems: Object.entries(byItem).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, qty]) => ({ name, quantity: fromMilli(qty) })) };
}
