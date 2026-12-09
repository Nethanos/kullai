import { AsyncLocalStorage } from "node:async_hooks";
import type { GenerateContentResponseUsageMetadata } from "@google/genai";

/** Tokens and timing of one model call, as reported by the API. */
export interface UsageRecord {
  operation: string;
  model: string;
  inputTokens: number;
  cachedTokens: number;
  audioTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  /** Prompt tokens per modality (`TEXT`, `IMAGE`, `AUDIO`, `VIDEO`, `DOCUMENT`). */
  inputByModality: Record<string, number>;
  latencyMs: number;
  /** false when the call was billed but its answer was rejected. */
  ok: boolean;
}

/** Where the records of the current flow go (the ingestion writes them to `ai_usage`). */
export type UsageSink = (record: UsageRecord) => Promise<void>;

const sinks = new AsyncLocalStorage<UsageSink>();

/**
 * Runs `fn` with every model call inside it reported to `sink`. Calls outside such a scope (local
 * scripts, tests) only go to the log.
 */
export function withUsageSink<T>(sink: UsageSink, fn: () => Promise<T>): Promise<T> {
  return sinks.run(sink, fn);
}

/** Usage metadata → record (pure). */
export function usageRecord(
  operation: string,
  model: string,
  usage: GenerateContentResponseUsageMetadata | undefined,
  latencyMs: number,
  ok: boolean,
): UsageRecord {
  const inputByModality: Record<string, number> = {};
  for (const detail of usage?.promptTokensDetails ?? []) {
    if (detail.modality === undefined || detail.tokenCount === undefined) continue;
    inputByModality[detail.modality] = (inputByModality[detail.modality] ?? 0) + detail.tokenCount;
  }
  return {
    operation,
    model,
    inputTokens: usage?.promptTokenCount ?? 0,
    cachedTokens: usage?.cachedContentTokenCount ?? 0,
    audioTokens: inputByModality.AUDIO ?? 0,
    outputTokens: usage?.candidatesTokenCount ?? 0,
    thinkingTokens: usage?.thoughtsTokenCount ?? 0,
    inputByModality,
    latencyMs: Math.max(0, Math.round(latencyMs)),
    ok,
  };
}

/**
 * Logs the call and hands it to the current sink. A failure to store usage never breaks the
 * message processing: it is only logged.
 */
export async function reportUsage(record: UsageRecord): Promise<void> {
  const cached = record.cachedTokens > 0 ? ` (${record.cachedTokens} cached)` : "";
  const audio = record.audioTokens > 0 ? `, audio ${record.audioTokens}` : "";
  console.info(
    `[gemini] ${record.operation} (${record.model}): input ${record.inputTokens}${cached}${audio}, output ${record.outputTokens}, thinking ${record.thinkingTokens}, ${record.latencyMs}ms${record.ok ? "" : ", rejected"}`,
  );
  const sink = sinks.getStore();
  if (sink === undefined) return;
  try {
    await sink(record);
  } catch (error) {
    console.warn("[gemini] usage not stored", error);
  }
}
