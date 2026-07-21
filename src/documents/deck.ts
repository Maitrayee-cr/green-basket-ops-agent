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
  const start = new Date(); start.setDate(start.getDate() - days); start.setHours(0, 0, 0, 0);
  // Railway's public proxy can briefly be unavailable while an instance wakes or
  // reconnects. Reports are read-only and relatively infrequent, so give this
  // path a longer recovery window than latency-sensitive chat operations.
  const [bills, products] = await withDbRetry(() => prisma.$transaction([
    prisma.bill.findMany({ where: { status: BillStatus.FINALIZED, finalizedAt: { gte: start } }, include: { items: { include: { product: true } } }, orderBy: { finalizedAt: "asc" } }),
    prisma.product.findMany({ where: { active: true } })
    ]), { attempts: 8, baseDelayMs: 750 });
  const salesByDay = new Map<string, number>(); const itemRevenue = new Map<string, number>(); const soldByProduct = new Map<string, number>();
  for (const bill of bills) {
    const day = bill.finalizedAt!.toISOString().slice(0, 10);
    salesByDay.set(day, (salesByDay.get(day) ?? 0) + bill.totalPaise / 100);
    for (const item of bill.items) {
      itemRevenue.set(item.product.name, (itemRevenue.get(item.product.name) ?? 0) + item.totalPaise / 100);
      soldByProduct.set(item.productId, (soldByProduct.get(item.productId) ?? 0) + item.quantityMilli);
    }
  }
  const total = bills.reduce((s, b) => s + b.totalPaise, 0) / 100;
  const tax = bills.reduce((s, b) => s + b.cgstPaise + b.sgstPaise, 0) / 100;
  const low = products.map((product) => ({ product, reorder: calculateReorder({ stockMilli: product.stockMilli, configuredReorderMilli: product.reorderMilli, soldMilli: soldByProduct.get(product.id) ?? 0, windowDays: days }) }))
    .filter(({ reorder }) => reorder.needsReorder);
  // tsx exposes this CommonJS package as { default: Constructor }, while the
  // compiled Node runtime exposes the constructor directly.
  const PptxGenJS = resolvePptxConstructor(PptxGenJSModule);
  const pptx = new PptxGenJS(); pptx.layout = "LAYOUT_WIDE"; pptx.author = "Maitrayee Purohit"; pptx.subject = "Green Basket Grocery sales analysis"; pptx.title = `${days}-Day Store Analysis`;
  pptx.theme = { headFontFace: "Aptos Display", bodyFontFace: "Aptos", lang: "en-IN" };
  const addTitle = (slide: any, title: string) => { slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: .7, fill: { color: "075D2B" }, line: { color: "075D2B" } }); slide.addText(title, { x: .5, y: .13, w: 12.3, h: .4, color: "FFFFFF", fontSize: 24, bold: true }); };
  let s = pptx.addSlide(); s.background = { color: "F3F8F1" }; const logo = path.resolve("assets/green-basket-logo.png"); if (fs.existsSync(logo)) s.addImage({ path: logo, x: .6, y: .7, w: 3.1, h: 2.5 }); s.addText(`${days}-Day Store Analysis`, { x: 4, y: 1.6, w: 8.5, h: .8, fontSize: 32, bold: true, color: "075D2B" }); s.addText(`Sales, GST, top items and stock health\nGenerated ${new Date().toLocaleDateString("en-IN")}`, { x: 4, y: 2.6, w: 7, h: 1, fontSize: 18, color: "555555" });
  s = pptx.addSlide(); addTitle(s, "Executive snapshot"); const cards = [["Net sales", `₹${total.toFixed(2)}`], ["Bills", String(bills.length)], ["GST collected", `₹${tax.toFixed(2)}`], ["Low-stock SKUs", String(low.length)]]; cards.forEach(([label, value], i) => { const x = .6 + (i % 2) * 6.2, y = 1.2 + Math.floor(i / 2) * 2.6; s.addShape(pptx.ShapeType.roundRect, { x, y, w: 5.6, h: 1.9, rectRadius: .08, fill: { color: i % 2 ? "EAF4E3" : "F4F9F1" }, line: { color: "78B84A" } }); s.addText(label!, { x: x + .3, y: y + .25, w: 5, h: .35, fontSize: 16, color: "555555" }); s.addText(value!, { x: x + .3, y: y + .8, w: 5, h: .55, fontSize: 27, bold: true, color: "075D2B" }); });
  s = pptx.addSlide(); addTitle(s, "Sales trend"); const daysData = [...salesByDay.entries()];
  if (daysData.length) s.addChart(pptx.ChartType.bar, [{ name: "Sales (₹)", labels: daysData.map(([d]) => d.slice(5)), values: daysData.map(([, v]) => v) }], { x: .7, y: 1.1, w: 12, h: 5.6, catAxisLabelFontSize: 12, valAxisLabelFontSize: 11, showLegend: false, chartColors: ["2E8B2D"], showTitle: true, title: "Daily sales" });
  else s.addText("No finalized sales were recorded in this period.", { x: 1.2, y: 2.8, w: 11, h: .6, align: "center", fontSize: 22, color: "666666" });
  s = pptx.addSlide(); addTitle(s, "Top products by revenue"); const top = [...itemRevenue.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  if (top.length) s.addChart(pptx.ChartType.bar, [{ name: "Revenue (₹)", labels: top.map(([n]) => n), values: top.map(([, v]) => v) }], { x: .7, y: 1.1, w: 12, h: 5.7, catAxisLabelFontSize: 11, valAxisLabelFontSize: 11, showLegend: false, chartColors: ["78B84A"], showTitle: true, title: "Revenue leaders", catAxisLabelRotate: 25 });
  else s.addText("No product revenue is available for this period.", { x: 1.2, y: 2.8, w: 11, h: .6, align: "center", fontSize: 22, color: "666666" });
  s = pptx.addSlide(); addTitle(s, "Stock health & velocity actions"); const rows: any[] = [[{ text: "Product", options: { bold: true } }, { text: "Available", options: { bold: true } }, { text: "Avg/day", options: { bold: true } }, { text: "Reorder at", options: { bold: true } }, { text: "Recommended", options: { bold: true } }], ...low.slice(0, 12).map(({ product, reorder }) => [product.name, `${fromMilli(product.stockMilli)} ${product.unit.toLowerCase()}`, `${fromMilli(reorder.dailySalesMilli)} ${product.unit.toLowerCase()}`, `${fromMilli(reorder.effectiveReorderMilli)} ${product.unit.toLowerCase()}`, `${fromMilli(reorder.suggestedOrderMilli)} ${product.unit.toLowerCase()}`])]; s.addTable(rows, { x: .45, y: 1.1, w: 12.4, h: 5.5, border: { color: "C7DDBB", pt: 1 }, fill: "F7FAF5", color: "223322", fontSize: 12, rowH: .38, margin: .07, autoFit: false });
  const dir = path.resolve("artifacts"); fs.mkdirSync(dir, { recursive: true });
  // Repeated Telegram requests and the weekly scheduler can run concurrently.
  // A date-only filename lets two pptxgenjs writers corrupt each other's work.
  const output = path.join(dir, `green-basket-analysis-${new Date().toISOString().slice(0, 10)}-${randomUUID().slice(0, 8)}.pptx`);
  await pptx.writeFile({ fileName: output }); return output;
}
