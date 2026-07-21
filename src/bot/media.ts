import { google } from "@ai-sdk/google";
import { generateText } from "ai";
import { config } from "../config.js";

export async function transcribeVoice(url: URL) {
  if (!config.GROQ_API_KEY) throw new Error("Voice transcription is not configured. Add GROQ_API_KEY.");
  const audio = await fetch(url).then((r) => { if (!r.ok) throw new Error("Could not download voice note."); return r.blob(); });
  const form = new FormData();
  form.append("file", audio, "telegram-voice.ogg");
  form.append("model", "whisper-large-v3-turbo");
  const response = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${config.GROQ_API_KEY}` }, body: form });
  if (!response.ok) throw new Error(`Voice transcription failed (${response.status}).`);
  const data = await response.json() as { text: string };
  return data.text;
}

export async function inspectProductPhoto(url: URL) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Could not download image.");
  const buffer = Buffer.from(await response.arrayBuffer());
  const mediaType = response.headers.get("content-type") ?? "image/jpeg";
  const result = await generateText({
    model: google(config.AI_MODEL),
    maxOutputTokens: 300,
    messages: [{ role: "user", content: [
      { type: "file", data: buffer, mediaType },
      { type: "text", text: "Identify this Indian grocery product for inventory lookup. Read visible brand, product, pack size and barcode digits. Never guess hidden details. Return a concise description only." }
    ] }]
  });
  return result.text;
}
