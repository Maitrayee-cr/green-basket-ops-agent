import { bot } from "./bot/telegram.js";
import { prisma } from "./lib/db.js";
import { startScheduler } from "./scheduler/jobs.js";
import { config } from "./config.js";
import { acquireBotLock } from "./lib/single-instance.js";
import dns from "node:dns";

// Some macOS networks advertise an IPv6 route that cannot actually reach
// Telegram. node-fetch can wait for that route to time out, while curl falls
// back to IPv4. Prefer IPv4 so bot.launch() behaves consistently.
dns.setDefaultResultOrder("ipv4first");

const transientNetworkError = (error: unknown) => {
  const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
  const message = error instanceof Error ? error.message : String(error);
  return ["ETIMEDOUT", "ECONNRESET", "ECONNREFUSED", "ENETUNREACH", "EAI_AGAIN", "ENOTFOUND"].includes(code)
    || /timed out|socket hang up|network.*unreachable|temporary failure/i.test(message);
};

const telegramErrorCode = (error: unknown) => {
  if (typeof error !== "object" || error === null || !("response" in error)) return undefined;
  const response = error.response;
  return typeof response === "object" && response !== null && "error_code" in response ? Number(response.error_code) : undefined;
};

async function launchBot(attempts = 5) {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      await bot.launch();
      return;
    } catch (error) {
      if (telegramErrorCode(error) === 409) {
        throw new Error("Telegram polling conflict: this token is already used by another bot process. Stop the other local Terminal or Railway service and run exactly one instance.");
      }
      if (!transientNetworkError(error) || attempt === attempts) throw error;
      const delayMs = Math.min(attempt * 2_000, 8_000);
      console.warn(`Telegram connection timed out (attempt ${attempt}/${attempts}); retrying in ${delayMs / 1_000}s...`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

let releaseLock: (() => void) | undefined;
let scheduledJobs: ReturnType<typeof startScheduler> = [];
let shuttingDown = false;

async function shutdown(signal: "SIGINT" | "SIGTERM") {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Stopping Green Basket Ops Agent (${signal})...`);
  for (const job of scheduledJobs) job.stop();
  try { bot.stop(signal); } catch { /* launch may not have completed */ }
  await prisma.$disconnect();
  releaseLock?.();
  process.exit(0);
}

async function main() {
  releaseLock = acquireBotLock(config.TELEGRAM_BOT_TOKEN);
  process.once("exit", () => releaseLock?.());
  console.log("Connecting to Telegram...");
  try {
    await launchBot();
    scheduledJobs = startScheduler();
    console.log("Green Basket Ops Agent is running");
  } catch (error) {
    releaseLock?.();
    throw error;
  }
}

process.once("SIGINT", () => { void shutdown("SIGINT"); });
process.once("SIGTERM", () => { void shutdown("SIGTERM"); });

main().catch(async (error) => {
  console.error("Startup failed:", error instanceof Error ? error.message : error);
  await prisma.$disconnect();
  process.exit(1);
});
