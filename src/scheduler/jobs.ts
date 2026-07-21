import cron from "node-cron";
import { config } from "../config.js";
import { bot } from "../bot/telegram.js";
import { generateAnalysisDeck } from "../documents/deck.js";
import { Input } from "telegraf";
import { prisma, withDbRetry } from "../lib/db.js";
import { rupees } from "../lib/money.js";

export function startScheduler() {
  if (!config.ENABLE_SCHEDULER || !config.OWNER_TELEGRAM_CHAT_ID) return [];
  const safely = (name: string, operation: () => Promise<void>) => async () => {
    try { await operation(); }
    catch (error) { console.error(`Scheduled job failed (${name}):`, error); }
  };
  const weeklyDeck = cron.schedule("0 9 * * 1", safely("weekly-deck", async () => {
    const file = await generateAnalysisDeck(7);
    await bot.telegram.sendDocument(config.OWNER_TELEGRAM_CHAT_ID!, Input.fromLocalFile(file), { caption: "Your scheduled weekly Green Basket analysis deck." });
  }), { timezone: config.TZ });
  const khataReminder = cron.schedule("0 10 * * *", safely("khata-reminder", async () => {
    const customers = await withDbRetry(() => prisma.customer.findMany({ where: { balancePaise: { gt: 0 } }, orderBy: { balancePaise: "desc" }, take: 20 }));
    if (customers.length) await bot.telegram.sendMessage(config.OWNER_TELEGRAM_CHAT_ID!, `Khata reminder list:\n${customers.map((c) => `• ${c.name}: ${rupees(c.balancePaise)}`).join("\n")}`);
  }), { timezone: config.TZ });
  return [weeklyDeck, khataReminder];
}
