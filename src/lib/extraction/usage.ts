import { AsyncLocalStorage } from "node:async_hooks";
import type { TokenUsage } from "@/lib/ai/types";

/** Tokens and timing of one model call (or transcription), as reported by the API. */
export interface UsageRecord extends TokenUsage {
  operation: string;
  provider: string;
  model: string;
  /** Audio length sent to a transcriber (billed per minute); null for model calls. */
  audioSeconds: number | null;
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

/** Builds the record of a call (pure). */
export function usageRecord(
  operation: string,
  { provider, model }: { provider: string; model: string },
  usage: TokenUsage,
  latencyMs: number,
  ok: boolean,
  audioSeconds: number | null = null,
): UsageRecord {
  return { operation, provider, model, ...usage, audioSeconds, latencyMs: Math.max(0, Math.round(latencyMs)), ok };
}

/**
 * Logs the call and hands it to the current sink. A failure to store usage never breaks the
 * message processing: it is only logged.
 */
export async function reportUsage(record: UsageRecord): Promise<void> {
  const cached = record.cachedTokens > 0 ? ` (${record.cachedTokens} cached)` : "";
  const audio = record.audioTokens > 0 ? `, audio ${record.audioTokens}` : "";
  const seconds = record.audioSeconds === null ? "" : `, ${record.audioSeconds.toFixed(1)}s of audio`;
  console.info(
    `[ai] ${record.operation} (${record.provider}:${record.model}): input ${record.inputTokens}${cached}${audio}, output ${record.outputTokens}, thinking ${record.thinkingTokens}${seconds}, ${record.latencyMs}ms${record.ok ? "" : ", rejected"}`,
  );
  const sink = sinks.getStore();
  if (sink === undefined) return;
  try {
    await sink(record);
  } catch (error) {
    console.warn("[ai] usage not stored", error);
  }
}
