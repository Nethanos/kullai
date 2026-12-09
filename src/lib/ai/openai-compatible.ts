import OpenAI from "openai";
import type { ChatCompletionContentPart, ChatCompletionCreateParamsNonStreaming } from "openai/resources/chat/completions";
import type { CompletionUsage } from "openai/resources/completions";
import { toStrictJsonSchema } from "./output-schema";
import {
  COMMON_IMAGE_TYPES,
  count,
  mediaKind,
  type ContentPart,
  type EffortSetting,
  type GenerateRequest,
  type ModelClient,
  type ProviderId,
  type TokenUsage,
} from "./types";

/**
 * Chat Completions adapter: OpenAI itself and the providers that expose the same API
 * (DeepInfra, Groq, Mistral). Structured output via strict `json_schema`.
 */
export type OpenAICompatibleProvider = Extract<ProviderId, "openai" | "deepinfra" | "groq" | "mistral">;

interface Preset {
  baseURL: string | undefined;
  /** Whether the provider's models read PDF files (image formats: `COMMON_IMAGE_TYPES`). */
  readsPdf: boolean;
  /** OpenAI reasoning models take `max_completion_tokens`; the others, `max_tokens`. */
  maxTokensParam: "max_completion_tokens" | "max_tokens";
  /**
   * Output ceiling sent to the API: the extraction asks for up to 65k tokens (long lists), more
   * than many hosted open models allow, which reject the request.
   */
  maxOutputTokens: number;
  /** Whether to send `reasoning_effort` when the spec sets one (OpenAI reasoning models). */
  reasoningEffort: boolean;
}

export const OPENAI_COMPATIBLE: Record<OpenAICompatibleProvider, Preset> = {
  openai: { baseURL: undefined, readsPdf: true, maxTokensParam: "max_completion_tokens", maxOutputTokens: 65_536, reasoningEffort: true },
  deepinfra: { baseURL: "https://api.deepinfra.com/v1/openai", readsPdf: false, maxTokensParam: "max_tokens", maxOutputTokens: 16_384, reasoningEffort: false },
  groq: { baseURL: "https://api.groq.com/openai/v1", readsPdf: false, maxTokensParam: "max_tokens", maxOutputTokens: 16_384, reasoningEffort: false },
  mistral: { baseURL: "https://api.mistral.ai/v1", readsPdf: false, maxTokensParam: "max_tokens", maxOutputTokens: 16_384, reasoningEffort: false },
};

export function openAICompatibleClient({
  provider,
  apiKey,
  model,
  effort,
}: {
  provider: OpenAICompatibleProvider;
  apiKey: string;
  model: string;
  effort: EffortSetting;
}): ModelClient {
  const preset = OPENAI_COMPATIBLE[provider];
  const api = new OpenAI({ apiKey, baseURL: preset.baseURL });
  return {
    provider,
    model,
    canRead: (mimeType) => COMMON_IMAGE_TYPES.has(mimeType) || (preset.readsPdf && mediaKind(mimeType) === "pdf"),
    async generate(request) {
      const completion = await api.chat.completions.create(chatRequest(request, { provider, model, effort }));
      const choice = completion.choices[0];
      const refusal = choice?.message.refusal ?? null;
      return {
        text: refusal === null ? (choice?.message.content ?? null) : null,
        finishReason: refusal === null ? (choice?.finish_reason ?? "unknown") : `refusal: ${refusal}`,
        usage: openAIUsage(completion.usage),
      };
    },
  };
}

/** Request body (pure, tested offline). */
export function chatRequest(
  { system, content, schemaName, schema, maxOutputTokens }: GenerateRequest,
  { provider, model, effort }: { provider: OpenAICompatibleProvider; model: string; effort: EffortSetting },
): ChatCompletionCreateParamsNonStreaming {
  const preset = OPENAI_COMPATIBLE[provider];
  const maxTokens = Math.min(maxOutputTokens, preset.maxOutputTokens);
  return {
    model,
    messages: [
      { role: "system", content: system },
      { role: "user", content: content.map(toPart) },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name: schemaName, strict: true, schema: toStrictJsonSchema(schema) },
    },
    ...(preset.maxTokensParam === "max_completion_tokens" ? { max_completion_tokens: maxTokens } : { max_tokens: maxTokens }),
    // Only when asked for: models without reasoning reject the parameter.
    ...(preset.reasoningEffort && effort !== null ? { reasoning_effort: effort } : {}),
  };
}

function toPart(part: ContentPart): ChatCompletionContentPart {
  if (part.kind === "text") return { type: "text", text: part.text };
  const dataUrl = `data:${part.mimeType};base64,${part.base64}`;
  switch (mediaKind(part.mimeType)) {
    case "image":
      return { type: "image_url", image_url: { url: dataUrl, detail: "high" } };
    case "pdf":
      return { type: "file", file: { filename: part.fileName ?? "documento.pdf", file_data: dataUrl } };
    default:
      throw new Error(`Chat Completions adapter cannot send ${part.mimeType}`);
  }
}

/** `prompt_tokens` includes cached and audio tokens; `completion_tokens` includes reasoning. */
export function openAIUsage(usage: CompletionUsage | undefined): TokenUsage {
  const thinking = count(usage?.completion_tokens_details?.reasoning_tokens);
  return {
    inputTokens: count(usage?.prompt_tokens),
    cachedTokens: count(usage?.prompt_tokens_details?.cached_tokens),
    cacheWriteTokens: 0,
    audioTokens: count(usage?.prompt_tokens_details?.audio_tokens),
    outputTokens: Math.max(count(usage?.completion_tokens) - thinking, 0),
    thinkingTokens: thinking,
    inputByModality: {},
  };
}
