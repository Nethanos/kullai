import { ThinkingLevel, type GoogleGenAI, type Part, type Schema } from "@google/genai";
import type { z } from "zod";
import { buildSystemInstruction } from "./prompt";
import { ExtractionSchema, geminiResponseSchema, type Extraction } from "./schema";

/** Gemini's inline payload limit is 20MB per request; we keep a margin for text/instruction. */
export const MAX_INLINE_MEDIA_BYTES = 18 * 1024 * 1024;

export interface MediaInput {
  /** Base64 content (no `data:` prefix). */
  base64: string;
  /** Original mimetype reported by the source (WhatsApp or upload). */
  mimeType: string;
}

export interface ExtractInput {
  ai: GoogleGenAI;
  model: string;
  /** Message text or media caption. */
  text: string | null;
  media: MediaInput | null;
  /** Reference instant for resolving relative dates. */
  now: Date;
}

/** Strips mimetype parameters (`audio/ogg; codecs=opus` → `audio/ogg`), keeping the original type. */
export function normalizeMimeType(mimeType: string): string {
  const base = mimeType.split(";")[0];
  return (base ?? mimeType).trim().toLowerCase();
}

/** Approximate decoded size of a base64 string. */
export function base64ByteLength(base64: string): number {
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

export class ExtractionError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "ExtractionError";
  }
}

function buildParts(text: string | null, media: MediaInput | null): Part[] {
  const parts: Part[] = [];
  if (media) {
    if (base64ByteLength(media.base64) > MAX_INLINE_MEDIA_BYTES) {
      throw new ExtractionError(
        `Media exceeds the ${MAX_INLINE_MEDIA_BYTES / (1024 * 1024)}MB limit for inline upload to Gemini`,
      );
    }
    parts.push({ inlineData: { data: media.base64, mimeType: normalizeMimeType(media.mimeType) } });
  }
  const trimmed = text?.trim() ?? "";
  if (trimmed !== "") {
    parts.push({ text: media ? `Legenda/texto que acompanha a mídia:\n${trimmed}` : trimmed });
  }
  if (parts.length === 0) {
    throw new ExtractionError("Message has no text and no media");
  }
  return parts;
}

export interface GenerateJsonInput<T> {
  ai: GoogleGenAI;
  model: string;
  parts: Part[];
  systemInstruction: string;
  responseSchema: Schema;
  zodSchema: z.ZodType<T>;
  maxOutputTokens?: number;
  /** Call name in the usage log (e.g. "classification", "list"). */
  label: string;
}

interface GeminiUsage {
  promptTokenCount?: number;
  cachedContentTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
}

/**
 * Tokens of each call in the server log: input (and how much came from the cache), output and
 * thinking. It's the basis for tracking cost; the values come from the API itself.
 */
function logUsage(label: string, model: string, usage: GeminiUsage | undefined): void {
  if (usage === undefined) return;
  const input = usage.promptTokenCount ?? 0;
  const cache = usage.cachedContentTokenCount ?? 0;
  console.info(
    `[gemini] ${label} (${model}): input ${input}${cache > 0 ? ` (${cache} cached)` : ""}, output ${usage.candidatesTokenCount ?? 0}, thinking ${usage.thoughtsTokenCount ?? 0}`,
  );
}

/** Gemini call with structured output, always validated with Zod before being returned. */
export async function generateJson<T>({
  ai,
  model,
  parts,
  systemInstruction,
  responseSchema,
  zodSchema,
  maxOutputTokens,
  label,
}: GenerateJsonInput<T>): Promise<T> {
  const response = await ai.models.generateContent({
    model,
    contents: [{ role: "user", parts }],
    config: {
      systemInstruction,
      // Gemini 3: keep the default temperature (low values degrade reasoning) and short thinking,
      // enough to classify and extract; the default (high) level makes the response slow.
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: "application/json",
      responseSchema,
      ...(maxOutputTokens === undefined ? {} : { maxOutputTokens }),
    },
  });

  logUsage(label, model, response.usageMetadata);

  const raw = response.text;
  if (raw === undefined || raw.trim() === "") {
    const reason = response.candidates?.[0]?.finishReason ?? "unknown";
    throw new ExtractionError(`Gemini returned an empty response (finishReason: ${reason})`);
  }

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (cause) {
    const reason = response.candidates?.[0]?.finishReason ?? "unknown";
    throw new ExtractionError(`Gemini returned invalid JSON (finishReason: ${reason})`, { cause });
  }

  const parsed = zodSchema.safeParse(json);
  if (!parsed.success) {
    throw new ExtractionError(`Gemini response does not match the schema: ${parsed.error.message}`, {
      cause: parsed.error,
    });
  }
  return parsed.data;
}

/**
 * Classifies and extracts structured data from a message (text and/or media) via Gemini.
 * The response is always validated with Zod before being returned.
 */
export async function extractEvent({ ai, model, text, media, now }: ExtractInput): Promise<Extraction> {
  return generateJson({
    ai,
    model,
    parts: buildParts(text, media),
    systemInstruction: buildSystemInstruction(now),
    responseSchema: geminiResponseSchema,
    zodSchema: ExtractionSchema,
    maxOutputTokens: 32768,
    label: "classification",
  });
}
