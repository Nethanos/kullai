import type { z } from "zod";
import type { OutputSchema } from "@/lib/ai/output-schema";
import {
  EMPTY_USAGE,
  mediaKind,
  normalizeMimeType,
  type ContentPart,
  type GenerateResult,
  type ModelClient,
  type Transcriber,
} from "@/lib/ai/types";
import { buildSystemInstruction } from "./prompt";
import { ExtractionSchema, extractionOutputSchema, type Extraction } from "./schema";
import { reportUsage, usageRecord } from "./usage";

export { normalizeMimeType };

/** Inline payload limit (Gemini: 20 MB per request; others are similar or larger); margin for the text. */
export const MAX_INLINE_MEDIA_BYTES = 18 * 1024 * 1024;

export interface MediaInput {
  /** Base64 content (no `data:` prefix). */
  base64: string;
  /** Original mimetype reported by the source (WhatsApp or upload). */
  mimeType: string;
}

/** Models of one flow: the extractor and, for extractors that don't read audio, a transcriber. */
export interface AiModels {
  model: ModelClient;
  transcriber: Transcriber | null;
}

export interface ExtractInput {
  ai: AiModels;
  /** Message text or media caption. */
  text: string | null;
  media: MediaInput | null;
  /** Reference instant for resolving relative dates. */
  now: Date;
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

/**
 * The configured model can't read this media (and there is no conversion for it). Permanent:
 * retrying gives the same result, so ingestion filters the message instead of failing.
 */
export class UnsupportedMediaError extends ExtractionError {
  constructor(message: string) {
    super(message);
    this.name = "UnsupportedMediaError";
  }
}

/** Throws `UnsupportedMediaError` when the model doesn't read the (normalized) mimetype. */
export function assertReadable(model: ModelClient, mimeType: string): void {
  if (!model.canRead(mimeType)) throw new UnsupportedMediaError(`${model.provider}:${model.model} does not read ${mimeType}`);
}

/**
 * Message → model content. Media goes inline when the model reads it; audio otherwise goes
 * through the transcriber and becomes text. Throws when the model can't read the media.
 */
export async function messageContent(ai: AiModels, text: string | null, media: MediaInput | null): Promise<ContentPart[]> {
  const parts: ContentPart[] = [];
  if (media) {
    if (base64ByteLength(media.base64) > MAX_INLINE_MEDIA_BYTES) {
      throw new ExtractionError(`Media exceeds the ${MAX_INLINE_MEDIA_BYTES / (1024 * 1024)}MB limit for inline upload`);
    }
    const mimeType = normalizeMimeType(media.mimeType);
    if (ai.model.canRead(mimeType)) {
      parts.push({ kind: "media", base64: media.base64, mimeType });
    } else if (mediaKind(mimeType) === "audio" && ai.transcriber !== null) {
      const transcript = await transcribe(ai.transcriber, { base64: media.base64, mimeType });
      // Silence or noise: the classifier sees that there is nothing said and returns no event.
      parts.push({
        kind: "text",
        text: transcript === ""
          ? "Áudio sem fala reconhecível."
          : `Transcrição automática do áudio (pode conter erros de reconhecimento):\n${transcript}`,
      });
    } else {
      const hint = mediaKind(mimeType) === "audio" ? " (set AI_TRANSCRIBER)" : "";
      throw new UnsupportedMediaError(`${ai.model.provider}:${ai.model.model} does not read ${mimeType}${hint}`);
    }
  }
  const trimmed = text?.trim() ?? "";
  if (trimmed !== "") {
    parts.push({ kind: "text", text: media ? `Legenda/texto que acompanha a mídia:\n${trimmed}` : trimmed });
  }
  if (parts.length === 0) {
    throw new ExtractionError("Message has no text and no media");
  }
  return parts;
}

async function transcribe(transcriber: Transcriber, audio: MediaInput): Promise<string> {
  const started = performance.now();
  const transcript = await transcriber.transcribe(audio);
  await reportUsage(usageRecord("transcription", transcriber, EMPTY_USAGE, performance.now() - started, true, transcript.audioSeconds));
  return transcript.text;
}

export interface GenerateJsonInput<T> {
  model: ModelClient;
  content: readonly ContentPart[];
  system: string;
  /** Response format name (letters, digits, `_`, `-`). */
  schemaName: string;
  schema: OutputSchema;
  zodSchema: z.ZodType<T>;
  maxOutputTokens: number;
  /** Call name in the usage record (e.g. "classification", "list"). */
  label: string;
}

/** Model call with structured output, always validated with Zod before being returned. */
export async function generateJson<T>({ model, label, zodSchema, ...request }: GenerateJsonInput<T>): Promise<T> {
  const started = performance.now();
  const result = await model.generate(request);
  const latencyMs = performance.now() - started;

  // Tokens are billed even when the answer is rejected: usage is reported in both cases.
  let parsed: T;
  try {
    parsed = parseResult(result, zodSchema, model);
  } catch (error) {
    await reportUsage(usageRecord(label, model, result.usage, latencyMs, false));
    throw error;
  }
  await reportUsage(usageRecord(label, model, result.usage, latencyMs, true));
  return parsed;
}

function parseResult<T>(result: GenerateResult, zodSchema: z.ZodType<T>, model: ModelClient): T {
  const name = `${model.provider}:${model.model}`;
  if (result.text === null || result.text.trim() === "") {
    throw new ExtractionError(`${name} returned an empty response (finish: ${result.finishReason})`);
  }

  let json: unknown;
  try {
    json = JSON.parse(result.text);
  } catch (cause) {
    throw new ExtractionError(`${name} returned invalid JSON (finish: ${result.finishReason})`, { cause });
  }

  const parsed = zodSchema.safeParse(json);
  if (!parsed.success) {
    throw new ExtractionError(`${name} response does not match the schema: ${parsed.error.message}`, {
      cause: parsed.error,
    });
  }
  return parsed.data;
}

/**
 * Classifies and extracts structured data from a message (text and/or media).
 * The response is always validated with Zod before being returned.
 */
export async function extractEvent({ ai, text, media, now }: ExtractInput): Promise<Extraction> {
  return generateJson({
    model: ai.model,
    content: await messageContent(ai, text, media),
    system: buildSystemInstruction(now),
    schemaName: "message_extraction",
    schema: extractionOutputSchema,
    zodSchema: ExtractionSchema,
    maxOutputTokens: 32768,
    label: "classification",
  });
}
