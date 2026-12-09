import Anthropic from "@anthropic-ai/sdk";
import type { ContentBlockParam, JSONOutputFormat, MessageCreateParamsBase, Usage } from "@anthropic-ai/sdk/resources/messages";
import { toStrictJsonSchema } from "./output-schema";
import {
  COMMON_IMAGE_TYPES,
  count,
  mediaKind,
  type ContentPart,
  type EffortSetting,
  type GenerateRequest,
  type ModelClient,
  type TokenUsage,
} from "./types";


export function anthropicClient({ apiKey, model, effort }: { apiKey: string; model: string; effort: EffortSetting }): ModelClient {
  const api = new Anthropic({ apiKey });
  return {
    provider: "anthropic",
    model,
    // JPEG, PNG, GIF, WebP and PDF (text + page image); no audio input.
    canRead: (mimeType) => COMMON_IMAGE_TYPES.has(mimeType) || mediaKind(mimeType) === "pdf",
    async generate(request) {
      // Streaming: list extraction allows long outputs, beyond the non-streaming request timeout.
      const message = await api.messages.stream(messageRequest(request, { model, effort })).finalMessage();
      const text = message.content
        .map((block) => (block.type === "text" ? block.text : ""))
        .join("");
      return {
        text: text === "" ? null : text,
        finishReason: message.stop_reason ?? "unknown",
        usage: anthropicUsage(message.usage),
      };
    },
  };
}

/** Request body (pure, tested offline). */
export function messageRequest(
  { system, content, schema, maxOutputTokens }: GenerateRequest,
  { model, effort }: { model: string; effort: EffortSetting },
): MessageCreateParamsBase {
  const format: JSONOutputFormat = { type: "json_schema", schema: toStrictJsonSchema(schema) };
  return {
    model,
    max_tokens: maxOutputTokens,
    // The instruction is the stable prefix of every call: cached (read at 10% of the input price).
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: content.map(toBlock) }],
    // `none` turns thinking off (Haiku; Sonnet 5.5 rejects it), another level sets adaptive
    // thinking with that effort, `null` leaves the model's defaults.
    ...(effort === null
      ? { output_config: { format } }
      : effort === "none"
        ? { thinking: { type: "disabled" }, output_config: { format } }
        : { thinking: { type: "adaptive" }, output_config: { effort, format } }),
  };
}

type ImageMediaType = "image/jpeg" | "image/png" | "image/gif" | "image/webp";

function imageMediaType(mimeType: string): ImageMediaType {
  switch (mimeType) {
    case "image/jpeg":
    case "image/jpg":
      return "image/jpeg";
    case "image/png":
      return "image/png";
    case "image/gif":
      return "image/gif";
    case "image/webp":
      return "image/webp";
    default:
      throw new Error(`Claude does not read ${mimeType} images (only JPEG, PNG, GIF and WebP)`);
  }
}

function toBlock(part: ContentPart): ContentBlockParam {
  if (part.kind === "text") return { type: "text", text: part.text };
  switch (mediaKind(part.mimeType)) {
    case "image":
      return { type: "image", source: { type: "base64", media_type: imageMediaType(part.mimeType), data: part.base64 } };
    case "pdf":
      return { type: "document", source: { type: "base64", media_type: "application/pdf", data: part.base64 } };
    default:
      throw new Error(`Claude adapter cannot send ${part.mimeType}`);
  }
}

/** `input_tokens` excludes cache reads and writes; `output_tokens` includes thinking. */
export function anthropicUsage(
  usage: Pick<Usage, "input_tokens" | "cache_read_input_tokens" | "cache_creation_input_tokens" | "output_tokens" | "output_tokens_details">,
): TokenUsage {
  const cached = count(usage.cache_read_input_tokens);
  const written = count(usage.cache_creation_input_tokens);
  const thinking = count(usage.output_tokens_details?.thinking_tokens);
  return {
    inputTokens: count(usage.input_tokens) + cached + written,
    cachedTokens: cached,
    cacheWriteTokens: written,
    audioTokens: 0,
    outputTokens: Math.max(count(usage.output_tokens) - thinking, 0),
    thinkingTokens: thinking,
    inputByModality: {},
  };
}
