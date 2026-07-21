import { Telegraf } from "telegraf";
import { Input } from "telegraf";
import fs from "node:fs";
import path from "node:path";
import { config, STORE } from "../config.js";
import { prisma, withDbRetry } from "../lib/db.js";
import { newSession, runAgent } from "../agent/run.js";
import { inspectProductPhoto, transcribeVoice } from "./media.js";

export const bot = new Telegraf(config.TELEGRAM_BOT_TOKEN);
const chatQueues = new Map<string, Promise<void>>();

bot.use(async (ctx, next) => {
  if (config.OWNER_TELEGRAM_CHAT_ID && String(ctx.chat?.id) !== config.OWNER_TELEGRAM_CHAT_ID) {
    if (ctx.chat) await ctx.reply("This bot is private and only available to the store owner.");
    return;
  }
  await next();
});

async function serialForChat<T>(chatId: string, operation: () => Promise<T>) {
  const previous = chatQueues.get(chatId) ?? Promise.resolve();
  const result = previous.catch(() => undefined).then(operation);
  const tracked = result.then(() => undefined, () => undefined);
  chatQueues.set(chatId, tracked);
  try { return await result; }
  finally { if (chatQueues.get(chatId) === tracked) chatQueues.delete(chatId); }
}

function publicError(error: unknown) {
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  if (/can't reach database server|server has closed the connection|connection.*timed out|p1001|p1002|p1017|p2024/i.test(message)) {
    return "The store database is temporarily unavailable after several retries. Please check the Railway database status and try again; no store data was changed.";
  }
  if (message.includes("quota") || message.includes("rate limit") || message.includes("resource_exhausted")) {
    return "The free Gemini quota is temporarily exhausted. Please wait and try again; no store data was changed.";
  }
  if (message.includes("model") && (message.includes("not found") || message.includes("invalid"))) {
    return "The configured Gemini model is unavailable. Please check AI_MODEL and restart the bot; no store data was changed.";
  }
  if (message.includes("authentication") || message.includes("api key")) {
    return "The Gemini API credentials were rejected. Please check GOOGLE_GENERATIVE_AI_API_KEY and restart the bot; no store data was changed.";
  }
  if (message.includes("409") && message.includes("conflict")) {
    return "Another copy of this bot is already running. Stop the other local Terminal or Railway bot service, then start only one instance.";
  }
  return "I couldn't safely complete that request. Nothing was changed. Please try again or clarify the item and quantity.";
}

bot.start((ctx) => ctx.reply(`Welcome to ${STORE.name} Ops. Tell me what happened in the shop—receive stock, make or edit a bill, check stock, manage khata, close the day, or request an invoice/deck.\n\nTry: “50 Maggi came in, cost ₹12, MRP ₹14”`));
bot.command("help", (ctx) => ctx.reply("Examples:\n• Make a bill: 2kg sugar, 4 Maggi, UPI\n• Drop butter, make it 6 Maggi\n• What's running out?\n• Ramesh paid ₹300\n• Close the day\n• Send GBG-2026-000001 as PDF\n• Make this week's analysis deck\n• Always assume UPI"));
bot.command("new", async (ctx) => serialForChat(String(ctx.chat.id), async () => { await newSession(String(ctx.chat.id)); await ctx.reply("New conversation started in English. Your store data and preferences are still remembered."); }));

async function claim(updateId: number) {
  return (await withDbRetry(() => prisma.processedUpdate.createMany({ data: [{ updateId: String(updateId) }], skipDuplicates: true }))).count === 1;
}

async function respond(ctx: any, text: string) {
  const result = await runAgent(String(ctx.chat.id), text);
  await ctx.reply(result.response, { parse_mode: "Markdown" }).catch(() => ctx.reply(result.response));
  for (const file of result.generatedFiles) {
    if (!fs.existsSync(file)) throw new Error(`Generated file is missing: ${path.basename(file)}`);
    await ctx.replyWithDocument(Input.fromLocalFile(file));
  }
}

async function withTyping<T>(ctx: any, operation: () => Promise<T>) {
  await ctx.sendChatAction("typing");
  const heartbeat = setInterval(() => { void ctx.sendChatAction("typing").catch(() => undefined); }, 4_000);
  try { return await operation(); }
  finally { clearInterval(heartbeat); }
}

bot.on("text", async (ctx) => {
  await serialForChat(String(ctx.chat.id), async () => {
    if (!(await claim(ctx.update.update_id))) return;
    try {
      await withTyping(ctx, () => respond(ctx, ctx.message.text));
    } catch (error) {
      console.error(error);
      await ctx.reply(publicError(error));
    }
  });
});

bot.on("voice", async (ctx) => {
  await serialForChat(String(ctx.chat.id), async () => {
    if (!(await claim(ctx.update.update_id))) return;
    try {
      await withTyping(ctx, async () => {
        const url = await ctx.telegram.getFileLink(ctx.message.voice.file_id);
        const text = await transcribeVoice(url);
        await ctx.reply(`I heard: “${text}”`);
        await respond(ctx, text);
      });
    } catch (error) { await ctx.reply(error instanceof Error ? error.message : "Voice note processing failed."); }
  });
});

bot.on("photo", async (ctx) => {
  await serialForChat(String(ctx.chat.id), async () => {
    if (!(await claim(ctx.update.update_id))) return;
    try {
      await withTyping(ctx, async () => {
        const url = await ctx.telegram.getFileLink(ctx.message.photo.at(-1)!.file_id);
        const description = await inspectProductPhoto(url);
        await respond(ctx, `The owner sent a product/barcode photo. Visible details: ${description}. ${ctx.message.caption ?? "Identify it in inventory and ask what action they want."}`);
      });
    } catch { await ctx.reply("I couldn't read that product photo. Try a clear front-label or barcode photo."); }
  });
});

bot.catch((error) => console.error("Telegram bot error", error));
