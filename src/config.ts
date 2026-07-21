import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  GOOGLE_GENERATIVE_AI_API_KEY: z.string().min(1),
  TELEGRAM_BOT_TOKEN: z.string().min(1),
  DATABASE_URL: z.string().min(1),
  AI_MODEL: z.string().default("gemini-3.1-flash-lite"),
  GROQ_API_KEY: z.string().optional(),
  OWNER_TELEGRAM_CHAT_ID: z.string().optional().transform((value) => value?.trim() || undefined),
  TZ: z.string().default("Asia/Kolkata"),
  ENABLE_SCHEDULER: z.string().default("true").transform((v) => v === "true")
});

export const config = schema.parse(process.env);

export const STORE = {
  name: "Green Basket Grocery",
  address: ["12, Shanti Arcade", "Satellite Road", "Ahmedabad, Gujarat - 380015"],
  phone: "+91 90000 00000",
  email: "hello@greenbasket.demo",
  gstin: "24ABCDE1234F1Z5",
  stateCode: "24",
  state: "Gujarat",
  invoicePrefix: "GBG",
  defaultPayment: "UPI",
  upiId: "greenbasket@demo"
} as const;
