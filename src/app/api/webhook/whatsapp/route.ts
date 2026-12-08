import { NextResponse, type NextRequest } from "next/server";
import { getEvolutionEnv } from "@/env";
import { safeEqual } from "@/lib/crypto";
import { DEFAULT_MIME_TYPES, fetchMediaBase64 } from "@/lib/evolution/client";
import { parseMessagesUpsert } from "@/lib/evolution/schema";
import { processIncomingMessage } from "@/lib/ingestion/process";
import { resolveObra } from "@/lib/ingestion/route-obra";

/** Download de mídia + Gemini podem levar dezenas de segundos. */
export const maxDuration = 60;

/**
 * Webhook da Evolution API v2 (`messages.upsert`). Estritamente passivo: nunca
 * responde no WhatsApp. Eventos irrelevantes recebem 200 imediato; falhas de
 * processamento recebem 500 para que a Evolution API re-tente (a idempotência
 * por `whatsapp_message_id` impede duplicidade).
 */
export async function POST(request: NextRequest) {
  const env = getEvolutionEnv();

  const token = request.nextUrl.searchParams.get("token") ?? "";
  if (!safeEqual(token, env.WEBHOOK_SECRET)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ status: "ignored", reason: "invalid_json" });
  }

  const parsed = parseMessagesUpsert(payload, {
    aceitarProprias: process.env.NODE_ENV === "development" && env.WHATSAPP_ACEITAR_PROPRIAS,
  });
  if (parsed.kind === "skip") {
    return NextResponse.json({ status: "ignored", reason: parsed.reason });
  }

  try {
    const obra = await resolveObra(parsed.groupJid, parsed.text);
    if (obra.kind === "skip") {
      return NextResponse.json({ status: "ignored", reason: obra.reason });
    }
    if (obra.kind === "linked") {
      return NextResponse.json({ status: "linked", obraId: obra.obraId });
    }

    const { media, tipoMidia } = parsed;
    const loadMedia =
      media === null || tipoMidia === "texto"
        ? null
        : async () => {
            if (media.inlineBase64) {
              return { base64: media.inlineBase64, mimeType: media.mimeType ?? DEFAULT_MIME_TYPES[tipoMidia] };
            }
            return fetchMediaBase64(env, parsed.messageId, media.mimeType, DEFAULT_MIME_TYPES[tipoMidia]);
          };

    const result = await processIncomingMessage({
      obraId: obra.obraId,
      messageId: parsed.messageId,
      remetente: parsed.remetente,
      tipoMidia,
      text: parsed.text,
      fileName: parsed.fileName,
      loadMedia,
    });
    return NextResponse.json(result);
  } catch (error) {
    console.error("[webhook/whatsapp] falha ao processar mensagem", parsed.messageId, error);
    return NextResponse.json({ status: "error" }, { status: 500 });
  }
}
