import "server-only";
import { z } from "zod";
import type { EvolutionEnv } from "@/env";
import type { MediaInput } from "@/lib/extraction/extract";
import { MediaBase64ResponseSchema } from "./schema";

const MEDIA_TIMEOUT_MS = 25_000;

/** Remove um eventual prefixo `data:<mime>;base64,`. */
function stripDataUrl(base64: string): string {
  const comma = base64.indexOf(",");
  return base64.startsWith("data:") && comma !== -1 ? base64.slice(comma + 1) : base64;
}

/** Mimetype usado só quando nem a mensagem nem a Evolution API informam um. */
export const DEFAULT_MIME_TYPES = {
  audio: "audio/ogg",
  imagem: "image/jpeg",
  documento: "application/pdf",
} as const;

/**
 * Baixa a mídia de uma mensagem em base64 pela Evolution API.
 * Mantém o mimetype original da mensagem; a resposta da API é usada apenas como fallback.
 * Somente leitura: nenhum endpoint de envio é usado (regra de silêncio).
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
    throw new Error(`Evolution API getBase64FromMediaMessage falhou (${response.status}): ${detail.slice(0, 300)}`);
  }

  const parsed = MediaBase64ResponseSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new Error(`Resposta inesperada da Evolution API: ${z.prettifyError(parsed.error)}`);
  }

  return {
    base64: stripDataUrl(parsed.data.base64),
    mimeType: originalMimeType ?? (parsed.data.mimetype?.trim() || defaultMimeType),
  };
}
