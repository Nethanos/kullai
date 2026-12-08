import { NextResponse, type NextRequest } from "next/server";
import { getEvolutionEnv } from "@/env";
import { safeEqual } from "@/lib/crypto";
import { DEFAULT_MIME_TYPES, fetchMediaBase64 } from "@/lib/evolution/client";
import { parseMessagesUpsert } from "@/lib/evolution/schema";
import { processIncomingMessage } from "@/lib/ingestion/process";
import { resolveProject } from "@/lib/ingestion/route-project";

/** Media download + Gemini can take tens of seconds. */
export const maxDuration = 60;

/**
 * Evolution API v2 webhook (`messages.upsert`). Strictly passive: never
 * replies on WhatsApp. Irrelevant events get an immediate 200; processing
 * failures get 500 so the Evolution API retries (idempotency by
 * `whatsapp_message_id` prevents duplicates).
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
    acceptOwn: process.env.NODE_ENV === "development" && env.WHATSAPP_ACCEPT_OWN,
  });
  if (parsed.kind === "skip") {
    return NextResponse.json({ status: "ignored", reason: parsed.reason });
  }

  try {
    const project = await resolveProject(parsed.groupJid, parsed.text);
    if (project.kind === "skip") {
      return NextResponse.json({ status: "ignored", reason: project.reason });
    }
    if (project.kind === "linked") {
      return NextResponse.json({ status: "linked", projectId: project.projectId });
    }

    const { media, mediaType } = parsed;
    const loadMedia =
      media === null || mediaType === "text"
        ? null
        : async () => {
            if (media.inlineBase64) {
              return { base64: media.inlineBase64, mimeType: media.mimeType ?? DEFAULT_MIME_TYPES[mediaType] };
            }
            return fetchMediaBase64(env, parsed.messageId, media.mimeType, DEFAULT_MIME_TYPES[mediaType]);
          };

    const result = await processIncomingMessage({
      projectId: project.projectId,
      messageId: parsed.messageId,
      sender: parsed.sender,
      mediaType,
      text: parsed.text,
      fileName: parsed.fileName,
      loadMedia,
    });
    return NextResponse.json(result);
  } catch (error) {
    console.error("[webhook/whatsapp] failed to process message", parsed.messageId, error);
    return NextResponse.json({ status: "error" }, { status: 500 });
  }
}
