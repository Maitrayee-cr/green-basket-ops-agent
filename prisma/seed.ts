import "dotenv/config";
import { PrismaClient, Unit } from "@prisma/client";
import { normalizeProductName } from "../src/lib/product-name.js";

const prisma = new PrismaClient();

const products: Array<[string, string, string[], Unit, boolean, string, number, number, number, number | null, number, number, string?]> = [
  ["AATTA5", "Aashirvaad Atta 5kg", ["atta", "aashirvaad"], "PACKET", false, "1101", 500, 24500, 27900, 29900, 20000, 5000, "8901725121222"],
  ["ATTA-L", "Loose Wheat Atta", ["loose atta", "wheat flour"], "KG", true, "1101", 0, 3400, 4200, null, 30000, 10000],
  ["RICE-S", "Loose Sona Masoori Rice", ["rice", "loose rice", "sona masoori"], "KG", true, "1006", 0, 4800, 6000, null, 40000, 12000],
  ["SUGAR-L", "Loose Sugar", ["sugar", "cheeni"], "KG", true, "1701", 0, 4000, 4800, null, 30000, 8000],
  ["TOOR-L", "Loose Toor Dal", ["toor dal", "arhar dal", "dal"], "KG", true, "0713", 0, 11800, 14500, null, 20000, 5000],
  ["TATASALT1", "Tata Salt 1kg", ["salt", "tata salt"], "PACKET", false, "2501", 500, 2400, 2800, 2800, 30000, 8000, "8904043901019"],
  ["FORTOIL1", "Fortune Sunflower Oil 1L", ["oil", "sunflower oil", "fortune oil"], "LITRE", false, "1512", 500, 12800, 14500, 15500, 24000, 6000, "8906007280018"],
  ["AMULBUT100", "Amul Butter 100g", ["butter", "amul butter"], "PACKET", false, "0405", 1200, 5200, 6200, 6200, 18000, 5000, "8901262010010"],
  ["MAGGI70", "Maggi 2-Minute Noodles 70g", ["maggi", "noodles"], "PACKET", false, "1902", 1200, 1200, 1400, 1400, 50000, 12000, "8901058001185"],
  ["PARLEG79", "Parle-G Biscuits 79g", ["parle g", "biscuits"], "PACKET", false, "1905", 1800, 800, 1000, 1000, 60000, 15000, "8901719101018"],
  ["SURF1", "Surf Excel Easy Wash 1kg", ["surf", "detergent", "surf excel"], "PACKET", false, "3402", 1800, 11800, 14500, 15000, 15000, 4000, "8901030700921"],
  ["LUX100", "Lux Rose Soap 100g", ["lux", "soap"], "PIECE", false, "3401", 1800, 3200, 4000, 4000, 24000, 6000, "8901030858905"],
  ["DAIRYMILK", "Cadbury Dairy Milk 50g", ["dairy milk", "chocolate"], "PIECE", false, "1806", 1800, 4200, 5000, 5000, 20000, 5000, "7622201807580"],
  ["AMULMILK1", "Amul Taaza Milk 1L", ["milk", "amul milk"], "LITRE", false, "0401", 500, 6200, 6700, 6700, 20000, 8000, "8901262150013"],
  ["BRITBREAD", "Britannia Brown Bread 400g", ["bread", "brown bread"], "PACKET", false, "1905", 500, 4200, 5000, 5000, 12000, 4000, "8901063017249"],
  ["TEA250", "Tata Tea Premium 250g", ["tea", "tata tea"], "PACKET", false, "0902", 500, 12000, 14500, 15000, 15000, 4000, "8901052000245"],
  ["NESCAFE50", "Nescafe Classic 50g", ["coffee", "nescafe"], "PIECE", false, "2101", 1800, 15500, 18000, 18500, 10000, 3000, "8901058845062"],
  ["COLGATE200", "Colgate Strong Teeth 200g", ["toothpaste", "colgate"], "PIECE", false, "3306", 1800, 10500, 12500, 13000, 14000, 4000, "8901314306146"],
  ["ONION-L", "Fresh Onion", ["onion", "pyaz"], "KG", true, "0703", 0, 2400, 3200, null, 30000, 8000],
  ["POTATO-L", "Fresh Potato", ["potato", "aloo"], "KG", true, "0701", 0, 2200, 3000, null, 35000, 10000]
];

async function main() {
  for (const [sku, name, aliases, unit, loose, hsnCode, gstRateBps, costPaise, sellPaise, mrpPaise, stockMilli, reorderMilli, barcode] of products) {
    await prisma.product.upsert({
      where: { sku },
      update: {},
      create: { sku, name, normalizedName: normalizeProductName(name), aliases, unit, loose, hsnCode, gstRateBps, costPaise, sellPaise, mrpPaise, stockMilli, reorderMilli, barcode }
    });
  }
  console.log(`Seeded ${products.length} products`);
}

main().finally(() => prisma.$disconnect());
