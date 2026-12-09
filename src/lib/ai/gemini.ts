import {
  GoogleGenAI,
  ThinkingLevel,
  type GenerateContentResponseUsageMetadata,
  type Part,
} from "@google/genai";
import { toGeminiSchema } from "./output-schema";
import { count, type ContentPart, type Effort, type EffortSetting, type ModelClient, type TokenUsage } from "./types";


// Gemini 3 has no "off": `none` uses the lowest level. Keep the default temperature
// (low values degrade reasoning in Gemini 3).
const THINKING: Record<Effort, ThinkingLevel> = {
  none: ThinkingLevel.LOW,
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
  high: ThinkingLevel.HIGH,
};

export function geminiClient({ apiKey, model, effort }: { apiKey: string; model: string; effort: EffortSetting }): ModelClient {
  const ai = new GoogleGenAI({ apiKey });
  return {
    provider: "gemini",
    model,
    // Audio, video, images (HEIC included), PDF and other documents inline (20 MB per request).
    canRead: () => true,
    async generate({ system, content, schema, maxOutputTokens }) {
      const response = await ai.models.generateContent({
        model,
        contents: [{ role: "user", parts: content.map(toPart) }],
        config: {
          systemInstruction: system,
          ...(effort === null ? {} : { thinkingConfig: { thinkingLevel: THINKING[effort] } }),
          responseMimeType: "application/json",
          responseSchema: toGeminiSchema(schema),
          maxOutputTokens,
        },
      });
      return {
        text: response.text ?? null,
        finishReason: response.candidates?.[0]?.finishReason ?? "unknown",
        usage: geminiUsage(response.usageMetadata),
      };
    },
  };
}

function toPart(part: ContentPart): Part {
  return part.kind === "text" ? { text: part.text } : { inlineData: { data: part.base64, mimeType: part.mimeType } };
}

/** `promptTokenCount` already includes cached tokens; `candidatesTokenCount` excludes thinking. */
export function geminiUsage(usage: GenerateContentResponseUsageMetadata | undefined): TokenUsage {
  const inputByModality: Record<string, number> = {};
  for (const detail of usage?.promptTokensDetails ?? []) {
    const modality = detail.modality ?? "UNKNOWN";
    inputByModality[modality] = (inputByModality[modality] ?? 0) + count(detail.tokenCount);
  }
  return {
    inputTokens: count(usage?.promptTokenCount),
    cachedTokens: count(usage?.cachedContentTokenCount),
    cacheWriteTokens: 0,
    audioTokens: inputByModality.AUDIO ?? 0,
    outputTokens: count(usage?.candidatesTokenCount),
    thinkingTokens: count(usage?.thoughtsTokenCount),
    inputByModality,
  };
}
