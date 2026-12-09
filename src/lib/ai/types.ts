import type { OutputSchema } from "./output-schema";

/**
 * Provider-neutral model interface used by the extraction code.
 *
 * Each provider adapter (`gemini.ts`, `openai-compatible.ts`, `anthropic.ts`) only translates a
 * `GenerateRequest` to its API and the response back. Prompts, JSON parsing, Zod validation and
 * usage reporting stay in `src/lib/extraction`, the same for every model.
 */

/** Media kinds a model may or may not read directly (`other`: any other file). Text is always accepted. */
export type MediaKind = "image" | "pdf" | "audio" | "video" | "other";

export type ContentPart =
  | { kind: "text"; text: string }
  | {
      kind: "media";
      /** Base64 content (no `data:` prefix). */
      base64: string;
      /** Normalized mimetype (no parameters, lower case). */
      mimeType: string;
      /** File name, when the source has one (some APIs require it for documents). */
      fileName?: string;
    };

export interface GenerateRequest {
  /** System instruction. Keep the fixed part first: providers cache the longest common prefix. */
  system: string;
  content: readonly ContentPart[];
  /** Name of the response format (some APIs require one; letters, digits, `_` and `-`). */
  schemaName: string;
  schema: OutputSchema;
  maxOutputTokens: number;
}

/**
 * Token counts as reported by the provider, in one convention:
 * `inputTokens` includes cached and audio tokens; `outputTokens` excludes reasoning
 * (`thinkingTokens`), which is billed at the output price.
 */
export interface TokenUsage {
  inputTokens: number;
  cachedTokens: number;
  /** Tokens written to the provider's cache (Claude bills them above the input price). */
  cacheWriteTokens: number;
  audioTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  /** Input tokens per modality, when the provider reports them (`TEXT`, `IMAGE`, `AUDIO`…). */
  inputByModality: Record<string, number>;
}

export interface GenerateResult {
  /** Raw response text (expected to be JSON); `null` when the model returned nothing. */
  text: string | null;
  /** Provider's stop reason, for error messages (`STOP`, `MAX_TOKENS`, `end_turn`, `length`…). */
  finishReason: string;
  usage: TokenUsage;
}

export interface ModelClient {
  readonly provider: ProviderId;
  /** Model id as the provider names it (also the key of `ai_model_prices`). */
  readonly model: string;
  /**
   * Whether the model reads this (normalized) mimetype inline. Anything else must be converted
   * first (audio → transcription) or is refused before the call.
   */
  canRead(mimeType: string): boolean;
  generate(request: GenerateRequest): Promise<GenerateResult>;
}

export interface Transcript {
  text: string;
  /** Audio length when known (transcription is billed per minute). */
  audioSeconds: number | null;
}

export interface Transcriber {
  readonly provider: ProviderId;
  readonly model: string;
  transcribe(audio: { base64: string; mimeType: string }): Promise<Transcript>;
}

export const PROVIDERS = ["gemini", "openai", "anthropic", "deepinfra", "groq", "mistral"] as const;
export type ProviderId = (typeof PROVIDERS)[number];

/** Reasoning budget, mapped by each adapter to its own setting. */
export const EFFORTS = ["none", "low", "medium", "high"] as const;
export type Effort = (typeof EFFORTS)[number];
/** `null`: send nothing and let the model use its own default (some models reject the setting). */
export type EffortSetting = Effort | null;

/** Image formats the OpenAI-compatible APIs and Claude accept. */
export const COMMON_IMAGE_TYPES: ReadonlySet<string> = new Set(["image/jpeg", "image/jpg", "image/png", "image/gif", "image/webp"]);

export const EMPTY_USAGE: TokenUsage = {
  inputTokens: 0,
  cachedTokens: 0,
  cacheWriteTokens: 0,
  audioTokens: 0,
  outputTokens: 0,
  thinkingTokens: 0,
  inputByModality: {},
};

/** Media kind of a normalized mimetype. */
export function mediaKind(mimeType: string): MediaKind {
  if (mimeType === "application/pdf") return "pdf";
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("audio/")) return "audio";
  if (mimeType.startsWith("video/")) return "video";
  return "other";
}

/** `audio/ogg; codecs=opus` → `audio/ogg`. */
export function normalizeMimeType(mimeType: string): string {
  const base = mimeType.split(";")[0];
  return (base ?? mimeType).trim().toLowerCase();
}

/** Non-negative integer from an optional provider count. */
export function count(value: number | null | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
}
