import { PrismaClient } from "@prisma/client";

export const prisma = new PrismaClient({
  transactionOptions: { maxWait: 5_000, timeout: 15_000 }
});

export const isDatabaseConnectivityError = (error: unknown) => {
  const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
  const message = error instanceof Error ? error.message : String(error);
  return ["P1001", "P1002", "P1017", "P2024"].includes(code) || /can't reach database server|server has closed the connection|connection.*timed out/i.test(message);
};

export async function withDbRetry<T>(operation: () => Promise<T>, options: { attempts?: number; baseDelayMs?: number } = {}) {
  const attempts = options.attempts ?? 4;
  const baseDelayMs = options.baseDelayMs ?? 500;
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try { return await operation(); }
    catch (error) {
      lastError = error;
      if (!isDatabaseConnectivityError(error) || attempt === attempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, baseDelayMs * attempt));
    }
  }
  throw lastError;
}
