import "server-only";
import { GoogleGenAI } from "@google/genai";
import { getGeminiEnv } from "@/env";

export interface GeminiClient {
  ai: GoogleGenAI;
  model: string;
}

let client: GeminiClient | null = null;

export function getGemini(): GeminiClient {
  if (client === null) {
    const env = getGeminiEnv();
    client = { ai: new GoogleGenAI({ apiKey: env.GEMINI_API_KEY }), model: env.GEMINI_MODEL };
  }
  return client;
}
