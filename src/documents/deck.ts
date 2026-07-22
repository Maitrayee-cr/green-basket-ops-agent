import PptxGenJSModule from "pptxgenjs";
import path from "node:path";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { BillStatus } from "@prisma/client";
import { prisma, withDbRetry } from "../lib/db.js";
import { fromMilli } from "../lib/money.js";
import { STORE } from "../config.js";
import { calculateReorder } from "../lib/reorder.js";

type PptxConstructor = new () => any;

function resolvePptxConstructor(moduleValue: unknown): PptxConstructor {
  if (typeof moduleValue === "function") return moduleValue as PptxConstructor;
  if (typeof moduleValue === "object" && moduleValue !== null && "default" in moduleValue && typeof moduleValue.default === "function") {
    return moduleValue.default as PptxConstructor;
  }
  throw new Error("The pptxgenjs package did not expose a compatible constructor.");
}

export async function generateAnalysisDeck(days = 7) {
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  const start = new Date(end);
  start.setDate(start.getDate() - (days - 1));
  start.setHours(0, 0, 0, 0);
  const dayKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const periodDays = Array.from({ length: days }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return dayKey(date);
  });
  const displayDate = (date: Date) => date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const periodLabel = `${displayDate(start)} – ${displayDate(end)}`;
  // Railway's public proxy can briefly be unavailable while an instance wakes or
  // reconnects. Reports are read-only and relatively infrequent, so give this
  // path a longer recovery window than latency-sensitive chat operations.
  const [bills, products] = await withDbRetry(() => prisma.$transaction([
    prisma.bill.findMany({ where: { status: BillStatus.FINALIZED, finalizedAt: { gte: start } }, include: { items: { include: { product: true } } }, orderBy: { finalizedAt: "asc" } }),
    prisma.product.findMany({ where: { active: true }, include: { batches: { where: { remainingMilli: { gt: 0 } } } } })
    ]), { attempts: 8, baseDelayMs: 750 });
  const salesByDay = new Map(periodDays.map((day) => [day, 0]));
  const itemRevenue = new Map<string, number>();
  const soldByProduct = new Map<string, number>();
  const paymentRevenue = new Map<string, number>();
  for (const bill of bills) {
    const day = dayKey(bill.finalizedAt!);
    salesByDay.set(day, (salesByDay.get(day) ?? 0) + bill.totalPaise / 100);
    const paymentMode = bill.paymentMode ?? "UNSPECIFIED";
    paymentRevenue.set(paymentMode, (paymentRevenue.get(paymentMode) ?? 0) + bill.totalPaise / 100);
    for (const item of bill.items) {
      itemRevenue.set(item.product.name, (itemRevenue.get(item.product.name) ?? 0) + item.totalPaise / 100);
      soldByProduct.set(item.productId, (soldByProduct.get(item.productId) ?? 0) + item.quantityMilli);
    }
  }
  const grossSales = bills.reduce((sum, bill) => sum + bill.totalPaise, 0) / 100;
  const netSales = bills.reduce((sum, bill) => sum + bill.subtotalPaise, 0) / 100;
  const cgst = bills.reduce((sum, bill) => sum + bill.cgstPaise, 0) / 100;
  const sgst = bills.reduce((sum, bill) => sum + bill.sgstPaise, 0) / 100;
  const tax = cgst + sgst;
  const averageBill = bills.length ? grossSales / bills.length : 0;
  const low = products.map((product) => ({ product, reorder: calculateReorder({ stockMilli: product.stockMilli, configuredReorderMilli: product.reorderMilli, soldMilli: soldByProduct.get(product.id) ?? 0, windowDays: days }) }))
    .filter(({ reorder }) => reorder.needsReorder);
  const outOfStock = products.filter((product) => product.stockMilli <= 0).length;
  const inStock = products.length - outOfStock;
  const expiryCutoff = new Date(end);
  expiryCutoff.setDate(expiryCutoff.getDate() + 30);
  const expiringBatches = products.flatMap((product) => product.batches).filter((batch) => batch.expiryDate && batch.expiryDate >= start && batch.expiryDate <= expiryCutoff).length;
  const daysData = periodDays.map((day) => [day, salesByDay.get(day) ?? 0] as const);
  const top = [...itemRevenue.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const paymentData = [...paymentRevenue.entries()].sort((a, b) => b[1] - a[1]);
  const peakDay = daysData.reduce((best, current) => current[1] > best[1] ? current : best, daysData[0]!);
  // tsx exposes this CommonJS package as { default: Constructor }, while the
  // compiled Node runtime exposes the constructor directly.
  const PptxGenJS = resolvePptxConstructor(PptxGenJSModule);
  const pptx = new PptxGenJS(); pptx.layout = "LAYOUT_WIDE"; pptx.author = "Maitrayee Purohit"; pptx.subject = "Green Basket Grocery sales analysis"; pptx.title = `${days}-Day Store Analysis`;
  pptx.theme = { headFontFace: "Aptos Display", bodyFontFace: "Aptos", lang: "en-IN" };
  const addTitle = (slide: any, title: string) => { slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: .7, fill: { color: "075D2B" }, line: { color: "075D2B" } }); slide.addText(title, { x: .5, y: .13, w: 12.3, h: .4, color: "FFFFFF", fontSize: 24, bold: true }); };
  let s = pptx.addSlide(); s.background = { color: "F3F8F1" }; const logo = path.resolve("assets/green-basket-logo.png"); if (fs.existsSync(logo)) s.addImage({ path: logo, x: .6, y: .7, w: 3.1, h: 2.5 }); s.addText(`${days}-Day Store Analysis`, { x: 4, y: 1.45, w: 8.5, h: .8, fontSize: 32, bold: true, color: "075D2B" }); s.addText(`Sales, GST, top items and stock health\nAnalysis period: ${periodLabel}\nGenerated ${new Date().toLocaleDateString("en-IN")}`, { x: 4, y: 2.45, w: 8, h: 1.3, fontSize: 17, color: "555555", breakLine: false });
  s = pptx.addSlide(); addTitle(s, "Executive snapshot"); const cards = [["Gross sales (incl. GST)", `₹${grossSales.toFixed(2)}`], ["Net sales (excl. GST)", `₹${netSales.toFixed(2)}`], ["Finalized bills", String(bills.length)], ["GST collected", `₹${tax.toFixed(2)}`]]; cards.forEach(([label, value], i) => { const x = .6 + (i % 2) * 6.2, y = 1.2 + Math.floor(i / 2) * 2.6; s.addShape(pptx.ShapeType.roundRect, { x, y, w: 5.6, h: 1.9, rectRadius: .08, fill: { color: i % 2 ? "EAF4E3" : "F4F9F1" }, line: { color: "78B84A" } }); s.addText(label!, { x: x + .3, y: y + .25, w: 5, h: .35, fontSize: 16, color: "555555" }); s.addText(value!, { x: x + .3, y: y + .8, w: 5, h: .55, fontSize: 27, bold: true, color: "075D2B" }); });
  s = pptx.addSlide(); addTitle(s, "Sales trend");
  if (bills.length) s.addChart(pptx.ChartType.bar, [{ name: "Gross sales (₹)", labels: daysData.map(([day]) => day.slice(5)), values: daysData.map(([, value]) => value) }], { x: .7, y: 1.1, w: 12, h: 5.6, catAxisLabelFontSize: 12, valAxisLabelFontSize: 11, showLegend: false, chartColors: ["2E8B2D"], showTitle: true, title: `Daily gross sales · ${periodLabel}` });
  else s.addText("No finalized sales were recorded in this period.", { x: 1.2, y: 2.8, w: 11, h: .6, align: "center", fontSize: 22, color: "666666" });
  s = pptx.addSlide(); addTitle(s, "Top products by revenue");
  if (top.length) s.addChart(pptx.ChartType.bar, [{ name: "Revenue (₹)", labels: top.map(([n]) => n), values: top.map(([, v]) => v) }], { x: .7, y: 1.1, w: 12, h: 5.7, catAxisLabelFontSize: 11, valAxisLabelFontSize: 11, showLegend: false, chartColors: ["78B84A"], showTitle: true, title: "Revenue leaders", catAxisLabelRotate: 25 });
  else s.addText("No product revenue is available for this period.", { x: 1.2, y: 2.8, w: 11, h: .6, align: "center", fontSize: 22, color: "666666" });
  s = pptx.addSlide(); addTitle(s, "GST & payment analysis");
  if (bills.length) {
    s.addChart(pptx.ChartType.bar, [{ name: "GST (₹)", labels: ["CGST", "SGST"], values: [cgst, sgst] }], { x: .55, y: 1.15, w: 5.9, h: 5.25, showLegend: false, showTitle: true, title: `GST split · ₹${tax.toFixed(2)} total`, chartColors: ["2E8B2D"], catAxisLabelFontSize: 12, valAxisLabelFontSize: 11 });
    s.addChart(pptx.ChartType.bar, [{ name: "Sales (₹)", labels: paymentData.map(([mode]) => mode), values: paymentData.map(([, value]) => value) }], { x: 6.85, y: 1.15, w: 5.9, h: 5.25, showLegend: false, showTitle: true, title: "Gross sales by payment mode", chartColors: ["78B84A"], catAxisLabelFontSize: 12, valAxisLabelFontSize: 11 });
  } else s.addText("No GST or payment data is available for this period.", { x: 1.2, y: 2.8, w: 11, h: .6, align: "center", fontSize: 22, color: "666666" });
  s = pptx.addSlide(); addTitle(s, "Stock health & velocity actions");
  const stockCards = [["Active SKUs", products.length], ["In stock", inStock], ["Out of stock", outOfStock], ["Expiring ≤30 days", expiringBatches]];
  stockCards.forEach(([label, value], index) => { const x = .45 + index * 3.15; s.addShape(pptx.ShapeType.roundRect, { x, y: .95, w: 2.85, h: 1.05, fill: { color: index === 2 && Number(value) > 0 ? "FDECEC" : "F4F9F1" }, line: { color: index === 2 && Number(value) > 0 ? "C84A4A" : "78B84A" } }); s.addText(String(label), { x: x + .15, y: 1.08, w: 2.55, h: .25, fontSize: 12, color: "555555", align: "center" }); s.addText(String(value), { x: x + .15, y: 1.42, w: 2.55, h: .35, fontSize: 21, bold: true, color: "075D2B", align: "center" }); });
  if (low.length) {
    const rows: any[] = [[{ text: "Product", options: { bold: true } }, { text: "Available", options: { bold: true } }, { text: "Avg/day", options: { bold: true } }, { text: "Reorder at", options: { bold: true } }, { text: "Recommended", options: { bold: true } }], ...low.slice(0, 10).map(({ product, reorder }) => [product.name, `${fromMilli(product.stockMilli)} ${product.unit.toLowerCase()}`, `${fromMilli(reorder.dailySalesMilli)} ${product.unit.toLowerCase()}`, `${fromMilli(reorder.effectiveReorderMilli)} ${product.unit.toLowerCase()}`, `${fromMilli(reorder.suggestedOrderMilli)} ${product.unit.toLowerCase()}`])];
    s.addTable(rows, { x: .45, y: 2.3, w: 12.4, h: 4.5, border: { color: "C7DDBB", pt: 1 }, fill: "F7FAF5", color: "223322", fontSize: 11, rowH: .34, margin: .06, autoFit: false });
  } else {
    s.addShape(pptx.ShapeType.roundRect, { x: 1.1, y: 2.75, w: 11.1, h: 1.5, fill: { color: "EAF4E3" }, line: { color: "78B84A", pt: 1.5 } });
    s.addText("No products currently require reordering.", { x: 1.4, y: 3.18, w: 10.5, h: .45, align: "center", fontSize: 22, bold: true, color: "075D2B" });
  }
  s = pptx.addSlide(); addTitle(s, "Owner insights & next actions");
  const insights = bills.length ? [
    `Gross sales were ₹${grossSales.toFixed(2)}; net sales before GST were ₹${netSales.toFixed(2)}.`,
    `Average bill value was ₹${averageBill.toFixed(2)} across ${bills.length} finalized bills.`,
    top[0] ? `${top[0][0]} led product revenue at ₹${top[0][1].toFixed(2)}.` : "No product revenue leader was available.",
    `Peak sales day was ${peakDay[0].slice(5)} at ₹${peakDay[1].toFixed(2)}.`
  ] : ["No finalized sales were recorded in this period."];
  const actions = [
    low.length ? `Reorder ${low.length} flagged SKU${low.length === 1 ? "" : "s"} using the velocity recommendations.` : "No immediate reorder action is required.",
    outOfStock ? `Restock or review ${outOfStock} out-of-stock SKU${outOfStock === 1 ? "" : "s"}.` : "All active SKUs currently have stock.",
    expiringBatches ? `Prioritize ${expiringBatches} batch${expiringBatches === 1 ? "" : "es"} expiring within 30 days using FEFO.` : "No stocked batches expire within the next 30 days."
  ];
  s.addText("What happened", { x: .7, y: 1.1, w: 5.8, h: .45, fontSize: 21, bold: true, color: "075D2B" });
  s.addText(insights.map((text) => ({ text, options: { bullet: { indent: 18 }, breakLine: true } })), { x: .8, y: 1.75, w: 5.6, h: 4.7, fontSize: 16, color: "334433", breakLine: false, paraSpaceAfterPt: 13 });
  s.addText("Recommended actions", { x: 6.9, y: 1.1, w: 5.7, h: .45, fontSize: 21, bold: true, color: "075D2B" });
  s.addText(actions.map((text) => ({ text, options: { bullet: { indent: 18 }, breakLine: true } })), { x: 7, y: 1.75, w: 5.4, h: 4.7, fontSize: 16, color: "334433", breakLine: false, paraSpaceAfterPt: 13 });
  const dir = path.resolve("artifacts"); fs.mkdirSync(dir, { recursive: true });
  // Repeated Telegram requests and the weekly scheduler can run concurrently.
  // A date-only filename lets two pptxgenjs writers corrupt each other's work.
  const output = path.join(dir, `green-basket-analysis-${new Date().toISOString().slice(0, 10)}-${randomUUID().slice(0, 8)}.pptx`);
  await pptx.writeFile({ fileName: output }); return output;
}
