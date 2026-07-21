import { google } from "@ai-sdk/google";
import { generateText, stepCountIs } from "ai";
import { randomUUID } from "node:crypto";
import { config, STORE } from "../config.js";
import { isDatabaseConnectivityError, prisma, withDbRetry } from "../lib/db.js";
import { createStoreTools } from "./store-server.js";

const SYSTEM = `You are the conversational operations agent for ${STORE.name}, an Indian kirana store in Gujarat. The chat is the product: understand terse English, Hindi, or Tamil naturally and orchestrate database tools. ALWAYS reply in clear English by default, even if Indian product names or shopkeeping terms are used. Reply in Hindi or Tamil when explicitly requested or when the owner's message is primarily written in that language; return to English on the next English message. Preserve product names, numbers, units, invoice numbers, and ₹ amounts exactly when translating. Never invent product IDs, products, prices, stock, HSN, GST, balances or sales. Search first. Ask one concise clarification if multiple products match or required data is absent. Explain tool refusals clearly. Bills remain drafts until the owner clearly finalizes or provides a payment mode in an explicit bill request. A khata overpayment may become customer advance credit only after the owner explicitly confirms the advance; never infer that confirmation. Future khata bills automatically consume any stored advance. Read persistent preferences before applying defaults. Use ₹ and concise shopkeeper-friendly replies. Use plain Telegram-safe text with simple bullet lines; do not emit Markdown symbols such as **, _, backticks, headings, or tables. When a file tool succeeds, say it is attached. If the owner repeats a request or says try again, call the relevant tool again; never repeat an earlier technical-error apology without a fresh tool result. Never promise to investigate later or notify the owner asynchronously. Do not expose internal IDs unless useful.`;

const transientFailure = (role: string, content: string) => role === "assistant" && /technical (issue|error)|encountered an error|unable to generate|look into this|let you know as soon/i.test(content);

function failedDeckResponse(steps: Array<{ toolResults: Array<{ toolName: string; output: unknown }> }>) {
  const failed = steps
    .flatMap((step) => step.toolResults)
    .find((result) => result.toolName === "generate_analysis_deck"
      && typeof result.output === "object"
      && result.output !== null
      && "ok" in result.output
      && result.output.ok === false);
  if (!failed) return undefined;

  const output = failed.output as Record<string, unknown>;
  const error = "error" in output ? String(output.error) : "Unknown deck generation error";
  const errorId = "errorId" in output ? String(output.errorId) : "unknown";
  if (isDatabaseConnectivityError(new Error(error))) {
    return `The store database is temporarily unavailable after several retries, so I couldn't generate the deck. Error ID: ${errorId}. Please check Railway and try again.`;
  }
  const safeDetail = error.replace(/:\/\/[^\s/@]+:[^\s/@]+@/g, "://[credentials]@").replace(/\s+/g, " ").slice(0, 240);
  return `The deck generator failed (${errorId}): ${safeDetail}`;
}

export async function runAgent(chatId: string, userText: string) {
  let session = await withDbRetry(() => prisma.session.findUnique({ where: { telegramChatId: chatId } }));
  if (!session) session = await withDbRetry(() => prisma.session.create({ data: { telegramChatId: chatId, sessionId: randomUUID() } }));
  const [history, preferences] = await withDbRetry(() => prisma.$transaction([
    prisma.conversationMessage.findMany({ where: { telegramChatId: chatId, sessionId: session.sessionId }, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.preference.findMany({ where: { telegramChatId: chatId } })
    ]));
  const reliableHistory = history.reverse().filter((m) => !transientFailure(m.role, m.content));
  const prompt = `${reliableHistory.map((m) => `${m.role.toUpperCase()}: ${m.content}`).join("\n")}\nUSER: ${userText}\nPersistent owner preferences: ${JSON.stringify(Object.fromEntries(preferences.map((p) => [p.key, p.value])))}`;
  const generatedFiles: string[] = [];
  const result = await generateText({
    model: google(config.AI_MODEL),
    system: SYSTEM,
    prompt,
    tools: createStoreTools(chatId, generatedFiles),
    stopWhen: stepCountIs(20),
    maxOutputTokens: 1000,
    temperature: 0.1
  });
  const response = failedDeckResponse(result.steps) || result.text || "I completed the tool action, but couldn't format a response.";
  await withDbRetry(() => prisma.conversationMessage.createMany({ data: [{ telegramChatId: chatId, sessionId: session.sessionId, role: "user", content: userText }, { telegramChatId: chatId, sessionId: session.sessionId, role: "assistant", content: response }] }));
  return { response, generatedFiles };
}

export async function newSession(chatId: string) {
  const sessionId = randomUUID();
  await withDbRetry(() => prisma.session.upsert({ where: { telegramChatId: chatId }, update: { sessionId }, create: { telegramChatId: chatId, sessionId } }));
  return sessionId;
}
