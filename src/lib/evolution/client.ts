import "server-only";
import { z } from "zod";
import type { EvolutionEnv } from "@/env";
import type { MediaInput } from "@/lib/extraction/extract";
import { MediaBase64ResponseSchema } from "./schema";

const MEDIA_TIMEOUT_MS = 25_000;

/** Strips a possible `data:<mime>;base64,` prefix. */
function stripDataUrl(base64: string): string {
  const comma = base64.indexOf(",");
  return base64.startsWith("data:") && comma !== -1 ? base64.slice(comma + 1) : base64;
}

/** Mimetype used only when neither the message nor the Evolution API provides one. */
export const DEFAULT_MIME_TYPES = {
  audio: "audio/ogg",
  image: "image/jpeg",
  document: "application/pdf",
} as const;

/**
 * Downloads a message's media as base64 through the Evolution API.
 * Keeps the message's original mimetype; the API response is used only as a fallback.
 * Read-only: no send endpoint is used (silence rule).
 */
export async function fetchMediaBase64(
  env: EvolutionEnv,
  messageId: string,
  originalMimeType: string | null,
  defaultMimeType: string,
): Promise<MediaInput> {
  const url = `${env.EVOLUTION_API_URL}/chat/getBase64FromMediaMessage/${encodeURIComponent(env.EVOLUTION_INSTANCE)}`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: env.EVOLUTION_API_KEY },
    body: JSON.stringify({ message: { key: { id: messageId } }, convertToMp4: false }),
    signal: AbortSignal.timeout(MEDIA_TIMEOUT_MS),
    cache: "no-store",
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Evolution API getBase64FromMediaMessage failed (${response.status}): ${detail.slice(0, 300)}`);
  }

  const parsed = MediaBase64ResponseSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new Error(`Unexpected Evolution API response: ${z.prettifyError(parsed.error)}`);
  }

  return {
    base64: stripDataUrl(parsed.data.base64),
    mimeType: originalMimeType ?? (parsed.data.mimetype?.trim() || defaultMimeType),
  };
}
