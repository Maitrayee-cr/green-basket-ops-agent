import PDFDocument from "pdfkit";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { prisma, withDbRetry } from "../lib/db.js";
import { fromMilli, rupees } from "../lib/money.js";
import { STORE } from "../config.js";

export async function generateInvoicePdf(invoiceNumber: string) {
  const bill = await withDbRetry(() => prisma.bill.findUnique({ where: { invoiceNumber }, include: { items: { include: { product: true } }, customer: true } }));
  if (!bill?.invoiceNumber || !bill.finalizedAt) throw new Error("Finalized invoice not found.");
  const dir = path.resolve("artifacts");
  fs.mkdirSync(dir, { recursive: true });
  const output = path.join(dir, `${bill.invoiceNumber}-${randomUUID().slice(0, 8)}.pdf`);
  const doc = new PDFDocument({ size: "A4", margin: 42, info: { Title: `Tax Invoice ${bill.invoiceNumber}`, Author: STORE.name } });
  const stream = fs.createWriteStream(output);
  doc.pipe(stream);
  const logo = path.resolve("assets/green-basket-logo.png");
  if (fs.existsSync(logo)) doc.image(logo, 42, 35, { width: 105 });
  doc.fillColor("#075d2b").fontSize(19).font("Helvetica-Bold").text(STORE.name, 165, 44);
  doc.fillColor("#333").fontSize(9).font("Helvetica").text(STORE.address.join(", "), 165, 70, { width: 380 });
  doc.text(`Phone: ${STORE.phone}  |  ${STORE.email}`, 165, 84);
  doc.text(`GSTIN: ${STORE.gstin}  |  State: ${STORE.state} (${STORE.stateCode})`, 165, 98);
  doc.moveTo(42, 130).lineTo(553, 130).strokeColor("#78b84a").stroke();
  doc.fillColor("#111").font("Helvetica-Bold").fontSize(15).text("TAX INVOICE", 42, 143);
  doc.font("Helvetica").fontSize(9).text(`Invoice: ${bill.invoiceNumber}`, 350, 143).text(`Date: ${bill.finalizedAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}`, 350, 157);
  doc.text(`Customer: ${bill.customer?.name ?? "Walk-in Customer"}`, 42, 170);
  const y = 200;
  const cols = [42, 210, 260, 315, 365, 415, 475, 553];
  doc.rect(42, y, 511, 24).fill("#075d2b");
  doc.fillColor("white").font("Helvetica-Bold").fontSize(8);
  ["Item / HSN", "Qty", "Rate", "GST", "Taxable", "CGST", "SGST", "Total"].forEach((h, i) => doc.text(h, cols[i]! + 3, y + 8, { width: (cols[i + 1] ?? 553) - cols[i]! - 6, align: i ? "right" : "left" }));
  let rowY = y + 24;
  doc.font("Helvetica").fillColor("#222");
  for (const item of bill.items) {
    if (rowY > 700) { doc.addPage(); rowY = 50; }
    const values = [`${item.product.name}\nHSN ${item.product.hsnCode}`, `${fromMilli(item.quantityMilli)}`, rupees(item.unitPricePaise), `${item.gstRateBps / 100}%`, rupees(item.taxablePaise), rupees(item.cgstPaise), rupees(item.sgstPaise), rupees(item.totalPaise)];
    const height = 31;
    if (bill.items.indexOf(item) % 2 === 0) doc.rect(42, rowY, 511, height).fill("#f3f8f1").fillColor("#222");
    values.forEach((v, i) => doc.text(v, cols[i]! + 3, rowY + 6, { width: (cols[i + 1] ?? 553) - cols[i]! - 6, align: i ? "right" : "left" }));
    rowY += height;
  }
  rowY += 12;
  doc.font("Helvetica").fontSize(10).text(`Taxable value: ${rupees(bill.subtotalPaise)}`, 350, rowY, { align: "right", width: 203 });
  doc.text(`CGST: ${rupees(bill.cgstPaise)}`, 350, rowY + 16, { align: "right", width: 203 });
  doc.text(`SGST: ${rupees(bill.sgstPaise)}`, 350, rowY + 32, { align: "right", width: 203 });
  doc.font("Helvetica-Bold").fontSize(13).fillColor("#075d2b").text(`Grand Total: ${rupees(bill.totalPaise)}`, 315, rowY + 52, { align: "right", width: 238 });
  doc.fillColor("#333").font("Helvetica").fontSize(9).text(`Payment: ${bill.paymentMode}${bill.paymentRef ? ` (${bill.paymentRef})` : ""}`, 42, rowY + 10);
  doc.text(`UPI: ${STORE.upiId}`, 42, rowY + 26);
  doc.fontSize(8).fillColor("#666").text("This is a computer-generated tax invoice. Demo business data is fictional.", 42, 760, { align: "center", width: 511 });
  doc.end();
  await new Promise<void>((resolve, reject) => { stream.on("finish", resolve); stream.on("error", reject); });
  return output;
}
