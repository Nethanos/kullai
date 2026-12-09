import "server-only";
import type { MediaType } from "@/lib/extraction/schema";
import type { UsageSink } from "@/lib/extraction/usage";
import type { Db } from "./client";
import { dbFail } from "./events";

export interface UsageScope {
  projectId: string;
  /** WhatsApp message id, or `app:<uuid>` for imports through the app. */
  messageId: string;
  source: "whatsapp" | "app";
  mediaType: MediaType;
}

/**
 * Sink that stores each model call in `ai_usage` (service role: the table is server-only).
 * Not stored yet: provider, cache writes and audio seconds. Only Claude writes to the cache and
 * only transcribers bill per minute; add columns (and prices) before using them in production.
 */
export function aiUsageSink(serviceDb: Db, scope: UsageScope): UsageSink {
  return async (record) => {
    const { error } = await serviceDb.from("ai_usage").insert({
      project_id: scope.projectId,
      message_id: scope.messageId,
      source: scope.source,
      media_type: scope.mediaType,
      operation: record.operation,
      model: record.model,
      input_tokens: record.inputTokens,
      cached_tokens: record.cachedTokens,
      audio_tokens: record.audioTokens,
      output_tokens: record.outputTokens,
      thinking_tokens: record.thinkingTokens,
      input_by_modality: record.inputByModality,
      latency_ms: record.latencyMs,
      ok: record.ok,
    });
    if (error) dbFail("aiUsageSink", error);
  };
}
